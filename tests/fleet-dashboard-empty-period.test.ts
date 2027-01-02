import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { formatKpiMoney } from '../lib/fleet-overview/empty-period';
import {
    buildBcoNetProfitYoy,
    buildFleetOverviewMetrics,
    buildStateProfits,
    fleetKpiSnapshot,
    FUEL_COST_KPI_LABEL,
    routeStateCodesForLoad,
    sparseRevenueChartPoints,
    type FleetOverviewMetrics,
} from '../lib/fleet-overview/metrics';
import { referenceSnapshotBenchmark } from '../lib/fuel/national-diesel-snapshot';
import { buildFuelMpgSnapshot } from '../lib/fuel/snapshot';
import { sumDieselAndDefSpendCents } from '../lib/fuel/calculations';
import type { FuelPurchaseRecord } from '../lib/fuel/types';
import type { DispatchLoad } from '../lib/loads/dispatch';
import { fleetDashboardPeriodBounds, instantInBounds } from '../lib/time/tenant-timezone';

const root = process.cwd();

function serializeMetrics(metrics: FleetOverviewMetrics): string {
    return JSON.stringify(metrics, (_key, value) => (value instanceof Date ? value.toISOString() : value));
}

function ensureDashboardMountBundle(): string {
    const outFile = path.join(root, '.tmp/dashboard-mount.js');
    mkdirSync(path.dirname(outFile), { recursive: true });
    execSync(
        `npx esbuild tests/dashboard-screenshot-mount.tsx --bundle --outfile=${outFile} --platform=browser --format=iife --loader:.tsx=tsx --loader:.ts=tsx --jsx=automatic --alias:@=${root} --banner:js="globalThis.process=globalThis.process||{env:{NODE_ENV:'production',NEXT_RUNTIME:'nodejs'}};" --log-level=warning`,
        { cwd: root },
    );
    return outFile;
}

function writeHydratedDashboardHtml(metrics: FleetOverviewMetrics, htmlPath: string, cssInline: string, mountBundlePath: string) {
    const mountName = 'dashboard-mount.js';
    writeFileSync(path.join(path.dirname(htmlPath), mountName), readFileSync(mountBundlePath));
    const metricsJson = serializeMetrics(metrics).replace(/</g, '\\u003c');
    writeFileSync(
        htmlPath,
        `<!DOCTYPE html><html class="dark"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><style>${cssInline}</style></head><body class="dark"><div id="root"></div><script>globalThis.process=globalThis.process||{env:{NODE_ENV:"production",NEXT_RUNTIME:"nodejs"}};</script><script id="fleet-metrics" type="application/json">${metricsJson}</script><script>window.__FLEET_DASHBOARD_METRICS__=JSON.parse(document.getElementById('fleet-metrics').textContent)</script><script src="${mountName}"></script></body></html>`,
    );
}

function purchase(totalCents: number, gallons: number, fuelType: FuelPurchaseRecord['fuelType'], purchasedAt: string): FuelPurchaseRecord {
    return {
        id: `p-${purchasedAt}-${fuelType}`,
        purchasedAt: new Date(purchasedAt),
        gallons,
        totalCents,
        fuelType,
    };
}

function load(patch: Partial<DispatchLoad> & Pick<DispatchLoad, 'id'>): DispatchLoad {
    return {
        loadNumber: '1',
        status: 'delivered',
        agentCode: 'TST',
        driverName: 'Driver',
        dispatchStatus: 'confirmed',
        originCity: 'Orlando',
        originState: 'FL',
        destinationCity: 'Jacksonville',
        destinationState: 'FL',
        pickupDate: '2027-01-01',
        deliveryDate: '2027-01-01',
        pickupAt: null,
        deliveryAt: '2027-01-01T10:00:00',
        loadedMiles: 500,
        linehaulCents: 229_000,
        fscCents: 0,
        accessorialsCents: 0,
        bcoSharePercent: 65,
        bcoGrossCents: 179_600,
        rpm: 4.58,
        brokerOrAgent: 'Broker',
        stopCount: 2,
        stops: [],
        hasPod: false,
        rateConfirmationId: null,
        documents: [],
        createdAt: '2027-01-01T10:00:00Z',
        updatedAt: '2027-01-01T10:00:00Z',
        ...patch,
    };
}

function reduxStore() {
    return 'getState' in store ? store : (store as { default: typeof store }).default;
}

test('formatKpiMoney shows $0 instead of an em dash when empty', () => {
    assert.equal(formatKpiMoney(null), '$0');
    assert.equal(formatKpiMoney(0), '$0');
    assert.equal(formatKpiMoney(85897), '$859');
});

test('fuel cost KPI uses diesel+DEF purchases, not gross minus BCO net', () => {
    const now = new Date('2027-01-01T18:00:00-05:00');
    const purchases = [
        purchase(85897, 235, 'diesel', '2027-01-01T15:00:00-05:00'),
        purchase(3499, 5, 'def', '2027-01-01T15:05:00-05:00'),
    ];
    const kpi = fleetKpiSnapshot([], 'ytd', now, 1, { fuelPurchases: purchases, timeZone: 'America/New_York' });
    assert.equal(kpi.fuelCost.totalCostCents, 89396);
    assert.equal(kpi.fuelCost.dieselCostCents, 85897);
    assert.equal(kpi.fuelCost.defCostCents, 3499);
    assert.notEqual(kpi.fuelCost.totalCostCents, 229_000 - 179_600);
});

test('Jan 1 late-evening ET diesel purchase lands in the correct tenant year boundary', () => {
    const timeZone = 'America/New_York';
    const bounds2027 = fleetDashboardPeriodBounds('ytd', new Date('2027-01-01T05:30:00Z'), timeZone);
    const lateEtPurchase = new Date('2027-01-01T04:30:00Z');
    const early2027 = new Date('2027-01-01T05:30:00Z');
    assert.equal(instantInBounds(lateEtPurchase, bounds2027), false);
    assert.equal(instantInBounds(early2027, bounds2027), true);
    const prior2026 = fleetDashboardPeriodBounds('last_year', new Date('2027-01-01T12:00:00Z'), timeZone);
    assert.equal(instantInBounds(lateEtPurchase, prior2026), true);
});

test('profit map attributes origin and destination states in the selected period', () => {
    const timeZone = 'America/New_York';
    const now = new Date('2027-01-01T18:00:00-05:00');
    const loads = [
        load({ id: 'fl-fl', linehaulCents: 120_000 }),
        load({
            id: 'fl-sc',
            originCity: 'Jacksonville',
            originState: 'FL',
            destinationCity: 'Columbia',
            destinationState: 'SC',
            linehaulCents: 109_000,
            loadedMiles: 400,
        }),
    ];
    const bounds = fleetDashboardPeriodBounds('ytd', now, timeZone);
    const states = buildStateProfits(loads, bounds);
    assert.deepEqual(routeStateCodesForLoad(loads[0]!), ['FL']);
    assert.ok(states.find((row) => row.code === 'FL'));
    assert.ok(states.find((row) => row.code === 'SC'));
    assert.equal(states.find((row) => row.code === 'TX'), undefined);
});

test('seed-shaped Jan 1 totals sum diesel and DEF for populated dashboard state', () => {
    const purchases = [
        purchase(85897, 235, 'diesel', '2027-01-01T10:00:00-05:00'),
        purchase(3499, 5, 'def', '2027-01-01T10:05:00-05:00'),
    ];
    assert.equal(sumDieselAndDefSpendCents(purchases), 89396);
});

test('BCO net YoY badge requires prior-year month MTD with positive BCO net', () => {
    const timeZone = 'America/New_York';
    const now = new Date('2027-01-15T12:00:00-05:00');
    const currentLoads = [load({ id: 'now', linehaulCents: 100_000, bcoGrossCents: 70_000, deliveryAt: '2027-01-10T10:00:00' })];
    const withPrior = [
        ...currentLoads,
        load({ id: 'prior', linehaulCents: 80_000, bcoGrossCents: 50_000, deliveryAt: '2026-01-10T10:00:00' }),
    ];
    const currentMonthNet = 70_000;
    assert.equal(buildBcoNetProfitYoy(currentLoads, now, timeZone, currentMonthNet).bcoNetProfitYoyPct, null);
    const yoy = buildBcoNetProfitYoy(withPrior, now, timeZone, currentMonthNet);
    assert.equal(yoy.bcoNetProfitYoyPct, 40);
});

test('sparse revenue chart drops zero-only buckets', () => {
    const sparse = sparseRevenueChartPoints({
        categories: ['W1', 'W2', 'W3'],
        incomeDollars: [0, 2290, 0],
        expenseDollars: [0, 894, 0],
        totalProfitCents: 139_600,
    });
    assert.deepEqual(sparse.categories, ['W2']);
    assert.deepEqual(sparse.incomeDollars, [2290]);
});

test('fuel cost KPI label documents diesel + DEF scope', () => {
    assert.match(FUEL_COST_KPI_LABEL, /diesel \+ DEF/i);
    const kpiRow = readFileSync(path.join(root, 'components/dashboard/fleet-overview/fleet-kpi-row.tsx'), 'utf8');
    assert.match(kpiRow, /FUEL_COST_KPI_LABEL/);
    assert.doesNotMatch(kpiRow, /deriveFuelAndCostCents/);
});

test('playwright: dashboard empty and populated fuel KPI screenshots', async () => {
    const cssDir = path.join(root, '.next/static/css');
    const cssInline = readdirSync(cssDir)
        .filter((name) => name.endsWith('.css'))
        .map((name) => readFileSync(path.join(cssDir, name), 'utf8'))
        .join('\n');
    assert.ok(cssInline.length > 0, 'run next build before playwright screenshots');

    const nowEmpty = new Date('2027-01-01T12:00:00Z');
    const emptyMetrics = buildFleetOverviewMetrics({
        loads: [],
        fleetTruckCount: 1,
        truckUnitLabel: '104',
        members: new Map(),
        compliance: { truckUnitLabel: '104', dotInspectionDueOn: null, pmServiceDueOn: null, pmServiceLabel: null, operators: [] },
        now: nowEmpty,
        timeZone: 'America/New_York',
        fuelPurchases: [purchase(258_700, 700, 'diesel', '2026-08-01T12:00:00-04:00')],
    });
    const fuelNote = emptyMetrics.kpiByPeriod.ytd.fuelCost.emptyNote;
    assert.match(fuelNote ?? '', /2026: \$2,587/);
    emptyMetrics.fuelMpgSnapshot = buildFuelMpgSnapshot({
        loads: [],
        purchases: [],
        benchmark: referenceSnapshotBenchmark(),
        now: nowEmpty,
        timeZone: 'America/New_York',
    });

    const populatedNow = new Date('2027-01-01T18:00:00-05:00');
    const purchases = [
        purchase(85897, 235, 'diesel', '2027-01-01T10:00:00-05:00'),
        purchase(3499, 5, 'def', '2027-01-01T10:05:00-05:00'),
    ];
    const populatedLoads = [
        load({ id: 'fl-fl', linehaulCents: 120_000, bcoGrossCents: 90_000 }),
        load({
            id: 'fl-sc',
            originCity: 'Jacksonville',
            originState: 'FL',
            destinationCity: 'Columbia',
            destinationState: 'SC',
            linehaulCents: 109_000,
            bcoGrossCents: 89_600,
            loadedMiles: 400,
        }),
    ];
    const populatedMetrics = buildFleetOverviewMetrics({
        loads: populatedLoads,
        fleetTruckCount: 1,
        truckUnitLabel: '104',
        members: new Map(),
        compliance: { truckUnitLabel: '104', dotInspectionDueOn: null, pmServiceDueOn: null, pmServiceLabel: null, operators: [] },
        now: populatedNow,
        timeZone: 'America/New_York',
        fuelPurchases: purchases,
    });
    populatedMetrics.fuelMpgSnapshot = buildFuelMpgSnapshot({
        loads: populatedLoads,
        purchases,
        benchmark: referenceSnapshotBenchmark(),
        now: populatedNow,
        timeZone: 'America/New_York',
    });
    assert.equal(populatedMetrics.kpiByPeriod.ytd.fuelCost.totalCostCents, 89396);
    assert.ok(populatedMetrics.stateProfitsByPeriod.ytd.some((row) => row.code === 'FL'));
    assert.ok(populatedMetrics.stateProfitsByPeriod.ytd.some((row) => row.code === 'SC'));
    assert.ok(populatedMetrics.expenseByRange.ytd.fuelDollars >= 893);
    assert.ok(populatedMetrics.profitability.weeklyDays.some((day) => day.revenueCents > 0));
    assert.ok(populatedMetrics.profitability.weeklyDays.some((day) => day.fuelAndCostCents > 0));
    assert.equal(populatedMetrics.revenueByRange.month.totalProfitCents, 139_600);
    assert.ok(populatedMetrics.revenueByRange.month.incomeDollars.includes(2290));
    assert.equal(populatedMetrics.profitability.bcoNetProfitYoyPct, null);

    const artifactDir = '/opt/cursor/artifacts';
    mkdirSync(artifactDir, { recursive: true });
    const mountBundle = ensureDashboardMountBundle();
    const { chromium } = await import('playwright');

    const browser = await chromium.launch();
    try {
        for (const [name, metrics, width] of [
            ['dashboard-empty-ytd-1180', emptyMetrics, 1180],
            ['dashboard-empty-ytd-390', emptyMetrics, 390],
            ['dashboard-populated-ytd-1180', populatedMetrics, 1180],
            ['dashboard-populated-ytd-390', populatedMetrics, 390],
        ] as const) {
            const htmlPath = path.join(root, `.tmp/${name}.html`);
            mkdirSync(path.dirname(htmlPath), { recursive: true });
            writeHydratedDashboardHtml(metrics, htmlPath, cssInline, mountBundle);
            const page = await browser.newPage({ viewport: { width, height: width === 390 ? 844 : 820 }, colorScheme: 'dark' });
            await page.goto(`file://${htmlPath}`, { waitUntil: 'load', timeout: 60_000 });
            await page.waitForSelector('.fleet-overview', { timeout: 30_000 });
            const minCharts = name.includes('populated') ? 4 : 0;
            if (minCharts > 0) {
                await page.waitForFunction((min) => document.querySelectorAll('.apexcharts-svg').length >= min, minCharts, { timeout: 60_000 });
            } else {
                await page.waitForSelector('text=No revenue in this period', { timeout: 30_000 });
            }
            await page.waitForTimeout(600);
            await page.screenshot({ path: path.join(artifactDir, `${name}.png`), fullPage: false });
            await page.close();
        }
    } finally {
        await browser.close();
    }
});