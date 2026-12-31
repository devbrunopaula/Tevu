import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { COST_PROFILE_DEFAULTS } from '../lib/cost-profile/defaults';
import { calculateCostProfileMetrics } from '../lib/cost-profile/calculations';
import type { DispatchLoad } from '../lib/loads/dispatch';
import { canSeeLoadsReports, reportsExportDeniedMessage, visibleLoadsSectionTabs } from '../lib/loads/navigation';
import { canSeeCompanyReports as canAccessReports } from '../lib/reports/access';
import {
    buildReportsSnapshot,
    deadheadMilesFromPayload,
    DEFAULT_REPORTS_DATE_PRESET,
    formatReportDollars,
    formatReportNetPerMile,
    formatReportRate,
    isReportableLoad,
    reportsCsv,
    reportsPresetRange,
    reportsRangeForSelection,
    truckOperatingCostPerMile,
} from '../lib/loads/reports';
import type { FuelPurchaseRecord } from '../lib/fuel/types';

const root = process.cwd();
const NOW = new Date(2026, 11, 21, 12, 0, 0);

function read(relativePath: string) {
    return readFileSync(path.join(root, relativePath), 'utf8');
}

function load(patch: Partial<DispatchLoad> & Pick<DispatchLoad, 'id'>): DispatchLoad {
    return {
        loadNumber: patch.id,
        status: 'delivered',
        agentCode: 'HEM',
        driverName: 'Alex',
        dispatchStatus: 'confirmed',
        originCity: 'Austin',
        originState: 'TX',
        destinationCity: 'Dallas',
        destinationState: 'TX',
        pickupDate: '2026-12-10',
        deliveryDate: '2026-12-12',
        pickupAt: null,
        deliveryAt: '2026-12-12T15:00:00',
        loadedMiles: 1000,
        deadheadMiles: 100,
        linehaulCents: 200000,
        fscCents: 0,
        accessorialsCents: 0,
        bcoSharePercent: 100,
        bcoGrossCents: 200000,
        rpm: 2,
        brokerOrAgent: null,
        referenceNumber: null,
        poNumber: null,
        truckNumber: 'TRK-104',
        trailerNumber: null,
        customerName: null,
        stopCount: null,
        stops: [],
        hasPod: true,
        rateConfirmationId: null,
        documents: [],
        createdAt: '2026-12-10T10:00:00Z',
        updatedAt: '2026-12-12T15:00:00Z',
        ...patch,
    };
}

test('last 30 days is today minus 30 through today, matching the approved frame', () => {
    const range = reportsPresetRange('last_30', NOW);
    assert.equal(range.startIso, '2026-11-21');
    assert.equal(range.endIso, '2026-12-21');
    assert.equal(DEFAULT_REPORTS_DATE_PRESET, 'last_30');
    const seven = reportsPresetRange('last_7', NOW);
    assert.equal(seven.startIso, '2026-12-14');
    const ytd = reportsPresetRange('ytd', NOW);
    assert.equal(ytd.startIso, '2026-01-01');
    const custom = reportsRangeForSelection('custom', '2026-12-01', '2026-12-10', NOW);
    assert.equal(custom.startIso, '2026-12-01');
    assert.equal(custom.endIso, '2026-12-10');
});

test('draft and canceled loads stay off reports', () => {
    assert.equal(isReportableLoad(load({ id: 'ok' })), true);
    assert.equal(isReportableLoad(load({ id: 'd', status: 'draft' })), false);
    assert.equal(isReportableLoad(load({ id: 'c', status: 'canceled' })), false);
    assert.equal(isReportableLoad(load({ id: 'c2', status: 'cancelled' })), false);
    const snapshot = buildReportsSnapshot({
        loads: [
            load({ id: 'keep', bcoGrossCents: 100000, deliveryAt: '2026-12-12T12:00:00' }),
            load({ id: 'skip', status: 'draft', bcoGrossCents: 9_000_000, deliveryAt: '2026-12-12T12:00:00' }),
            load({ id: 'skip2', status: 'canceled', bcoGrossCents: 9_000_000, deliveryAt: '2026-12-12T12:00:00' }),
        ],
        range: reportsPresetRange('last_30', NOW),
        rangeLabel: 'Last 30 Days',
        costProfile: COST_PROFILE_DEFAULTS,
    });
    assert.equal(snapshot.kpis.loadCount, 1);
    assert.equal(snapshot.kpis.grossCents, 100000);
});

test('deadhead miles read from the saved payload or total minus loaded', () => {
    assert.equal(deadheadMilesFromPayload({ fields: { deadheadMiles: 1840 } }, 14920), 1840);
    assert.equal(deadheadMilesFromPayload({ submitted: { emptyMiles: { value: 200 } } }, 800), 200);
    assert.equal(deadheadMilesFromPayload({ fields: { totalMiles: 1100 } }, 1000), 100);
    assert.equal(deadheadMilesFromPayload({}, 1000), null);
});

test('truck profitability uses revenue minus driver, fuel, and truck cost', () => {
    const profile = { ...COST_PROFILE_DEFAULTS, mode: 'fleet' as const };
    const miles = 1000;
    const snapshot = buildReportsSnapshot({
        loads: [
            load({
                id: 'a',
                truckNumber: 'TRK-104',
                loadedMiles: 900,
                deadheadMiles: 100,
                bcoGrossCents: 300000,
                deliveryAt: '2026-12-15T12:00:00',
            }),
        ],
        range: reportsPresetRange('last_30', NOW),
        rangeLabel: 'Last 30 Days',
        costProfile: profile,
    });
    const row = snapshot.rows[0];
    assert.ok(row);
    assert.equal(row.miles, miles);
    assert.equal(row.revenueCents, 300000);
    const expectedDriver = Math.round(profile.driverPayPerMile * miles * 100);
    const expectedFuel = Math.round(calculateCostProfileMetrics(profile).fuelPerMile * miles * 100);
    const expectedTruck = Math.round(truckOperatingCostPerMile(profile) * miles * 100);
    assert.equal(row.driverCents, expectedDriver);
    assert.equal(row.fuelCents, expectedFuel);
    assert.equal(row.truckCostCents, expectedTruck);
    assert.equal(row.netEarningsCents, 300000 - expectedDriver - expectedFuel - expectedTruck);
    assert.equal(snapshot.kpis.ratePerMile, 3.33);
    assert.equal(snapshot.kpis.loadedPercent, 90);
    assert.equal(snapshot.kpis.deadheadPercent, 10);
    assert.equal(formatReportRate(2.87), '$2.87 / mi');
    assert.equal(formatReportNetPerMile(0.88), '$0.88/mi');
    assert.equal(formatReportDollars(4286000), '$42,860');
});

test('actual fuel purchases on a truck replace the estimated fuel cost', () => {
    const purchases: FuelPurchaseRecord[] = [
        {
            id: 'fuel-1',
            purchasedAt: new Date('2026-12-10T12:00:00'),
            gallons: 100,
            totalCents: 41000,
            fuelType: 'diesel',
            vehicleExternalId: '104',
        },
    ];
    const snapshot = buildReportsSnapshot({
        loads: [
            load({
                id: 'a',
                truckNumber: 'TRK-104',
                loadedMiles: 900,
                deadheadMiles: 100,
                bcoGrossCents: 1842000,
                deliveryAt: '2026-12-12T12:00:00',
            }),
        ],
        purchases,
        range: reportsPresetRange('last_30', NOW),
        rangeLabel: 'Last 30 Days',
        costProfile: COST_PROFILE_DEFAULTS,
    });
    assert.equal(snapshot.rows[0]?.fuelCents, 41000);
});

test('CSV export includes a totals row', () => {
    const snapshot = buildReportsSnapshot({
        loads: [
            load({ id: 'a', truckNumber: 'TRK-104', bcoGrossCents: 100000, deliveryAt: '2026-12-12T12:00:00' }),
            load({ id: 'b', truckNumber: 'TRK-208', bcoGrossCents: 50000, deliveryAt: '2026-12-13T12:00:00' }),
        ],
        range: reportsPresetRange('last_30', NOW),
        rangeLabel: 'Last 30 Days',
        costProfile: COST_PROFILE_DEFAULTS,
    });
    const csv = reportsCsv(snapshot.rows, snapshot.totals, ['truck', 'loads', 'revenue', 'netEarnings']);
    assert.match(csv, /^Truck,Loads,Revenue,Net Earnings\n/);
    assert.match(csv, /TRK-104/);
    assert.match(csv, /TRK-208/);
    assert.match(csv, /Total · 2 trucks/);
});

test('the old Loads Reports route redirects to the Profitability tab', () => {
    const page = read('app/(defaults)/loads/reports/page.tsx');
    const tabs = read('components/loads/loads-line-tabs.tsx');
    const board = read('components/reports/reports-board.tsx');
    assert.match(page, /requireAccess\('\/loads'\)/);
    assert.match(page, /redirect\('\/reports\?tab=profitability'\)/);
    assert.doesNotMatch(page, /ReportsBoard/);
    assert.match(tabs, /LOADS_SECTION_LABELS/);
    assert.match(read('lib/loads/navigation.ts'), /history: 'History'/);
    assert.doesNotMatch(tabs, /Reports/);
    assert.match(board, /Profitability by truck/);
    assert.match(board, /profit per load/);
    assert.match(read('lib/loads/navigation.ts'), /LOADS_SECTION_TABS = \['loads', 'billing', 'history'\]/);
});

test('drivers cannot open Reports or export the CSV', () => {
    assert.equal(canSeeLoadsReports('driver'), false);
    assert.equal(canSeeLoadsReports('tenant_owner'), true);
    assert.equal(canSeeLoadsReports('dispatcher'), true);
    assert.equal(canSeeLoadsReports('platform_super_admin'), true);
    assert.equal(canSeeLoadsReports(null), false);
    assert.equal(reportsExportDeniedMessage('driver'), 'Reports are not available for this account.');
    assert.equal(reportsExportDeniedMessage('tenant_owner'), null);
    assert.equal(reportsExportDeniedMessage('dispatcher'), null);
    assert.equal(reportsExportDeniedMessage('platform_super_admin'), null);
    assert.deepEqual(visibleLoadsSectionTabs('driver'), ['loads', 'history']);
    assert.deepEqual(visibleLoadsSectionTabs('tenant_owner'), ['loads', 'billing', 'history']);
    assert.deepEqual(visibleLoadsSectionTabs('dispatcher'), ['loads', 'billing', 'history']);
    const page = read('app/(defaults)/loads/reports/page.tsx');
    assert.match(page, /redirect\('\/reports\?tab=profitability'\)/);
    assert.equal(canAccessReports('driver'), false);
    assert.equal(canAccessReports('tenant_owner'), true);
});

test('help copy describes Reports instead of an empty shell', () => {
    const kb = read('lib/assistant/tevu-help-kb.ts');
    const doc = read('docs/help/bruno-knowledge-base.md');
    assert.match(kb, /truck profitability/);
    assert.match(doc, /Profitability tab/);
    assert.doesNotMatch(kb, /Load reports will appear here/);
    assert.doesNotMatch(kb, /Reports, History, Fuel/);
});
