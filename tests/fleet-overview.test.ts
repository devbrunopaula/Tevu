import assert from 'node:assert/strict';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Provider } from 'react-redux';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime.js';
import ComponentsDashboardFleetOverview from '../components/dashboard/components-dashboard-fleet-overview';
import {
    buildComplianceAlerts,
    buildFleetOverviewMetrics,
    buildLatestLoadRows,
    buildRecentDocuments,
    fleetKpiSnapshot,
    formatCompactMoney,
    sumNetProfitCents,
} from '../lib/fleet-overview/metrics';
import { compareNumericPeriods, type DispatchLoad } from '../lib/loads/dispatch';
import store from '../store';

const root = process.cwd();
const router = {
    back() {},
    forward() {},
    refresh() {},
    push() {},
    replace() {},
    prefetch() {},
};

function read(relativePath: string) {
    return readFileSync(path.join(root, relativePath), 'utf8');
}

function reduxStore() {
    return 'getState' in store ? store : (store as { default: typeof store }).default;
}

function sampleLoad(patch: Partial<DispatchLoad> & Pick<DispatchLoad, 'id'>): DispatchLoad {
    return {
        loadNumber: '7155562',
        status: 'in_route',
        agentCode: 'KCH',
        driverName: 'Demo Driver',
        dispatchStatus: 'confirmed',
        originCity: 'Fort Smith',
        originState: 'AR',
        destinationCity: 'Sunrise',
        destinationState: 'FL',
        pickupDate: '2026-12-18',
        deliveryDate: '2026-12-22',
        pickupAt: null,
        deliveryAt: '2026-12-22T15:30:00',
        loadedMiles: 1100,
        linehaulCents: 220000,
        fscCents: 35000,
        accessorialsCents: 0,
        bcoSharePercent: 65,
        bcoGrossCents: 178000,
        rpm: 1.62,
        brokerOrAgent: 'Agency',
        stopCount: 2,
        stops: [],
        hasPod: false,
        rateConfirmationId: 'doc-rc',
        documents: [{ id: 'doc-rc', docType: 'rate_confirmation', fileName: 'RC-7155562.pdf' }],
        createdAt: '2026-12-18T10:00:00Z',
        updatedAt: '2026-12-18T10:00:00Z',
        ...patch,
    };
}

test('fleet metrics derive tenant-scoped profitability and documents', () => {
    const now = new Date(2026, 11, 20, 12, 0, 0);
    const loads = [
        sampleLoad({ id: 'a', status: 'in_route', deliveryAt: '2026-12-22T10:00:00' }),
        sampleLoad({ id: 'b', status: 'delivered', loadNumber: '7602152', deliveryAt: '2026-12-15T08:00:00', documents: [{ id: 'doc-pod', docType: 'pod', fileName: 'POD-7602152.pdf' }] }),
    ];
    const members = new Map([
        [
            'user-1',
            {
                userId: 'user-1',
                name: 'Demo Driver',
                avatarUrl: null,
            },
        ],
    ]);
    const metrics = buildFleetOverviewMetrics({
        loads,
        fleetTruckCount: 1,
        truckUnitLabel: '104',
        members,
        compliance: { truckUnitLabel: '104', dotInspectionDueOn: null, pmServiceDueOn: null, pmServiceLabel: null, operators: [] },
        now,
    });

    assert.equal(metrics.trucksInRoute.active, 1);
    assert.equal(metrics.trucksInRoute.fleetSize, 1);
    assert.equal(metrics.latestLoads.length, 2);
    assert.equal(metrics.latestLoads[0]?.loadNumber, '7155562');
    assert.equal(metrics.recentDocuments.length, 2);
    assert.equal(sumNetProfitCents(loads), 178000 + 178000);
    assert.equal(formatCompactMoney(metrics.profitability.netProfitCents), '$3.6K');
    assert.equal(metrics.stateProfits.find((state) => state.code === 'AR')?.loadCount, 2);
    assert.equal(metrics.pulse.fuelSparkline.length, 7);
    assert.ok(metrics.pulse.rpmSparkline.length >= 2);
});

test('compliance alerts surface medical expiration without fabricated inspection dates', () => {
    const now = new Date(2026, 11, 20, 12, 0, 0);
    const alerts = buildComplianceAlerts(
        {
            truckUnitLabel: '104',
            dotInspectionDueOn: null,
            operators: [
                {
                    id: 'op-1',
                    userId: 'user-1',
                    displayName: 'Nielson Paula',
                    medicalExpiresOn: '2027-01-03',
                    avatarUrl: null,
                },
            ],
        },
        now,
    );
    assert.equal(alerts.length, 1);
    assert.equal(alerts[0]?.kind, 'dot_medical');
    assert.match(alerts[0]?.dueLabel ?? '', /Jan 3, 2027/);
});

test('home page loads fleet overview from Supabase helpers', () => {
    const home = read('app/(defaults)/page.tsx');
    assert.match(home, /ComponentsDashboardFleetOverview/);
    assert.match(home, /loadFleetOverview/);
    assert.match(home, /requireAccess\('\/'\)/);
    assert.doesNotMatch(home, /ComponentsDashboardAnalytics/);
    const queries = read('lib/fleet-overview/queries.ts');
    assert.match(queries, /listTenantLoads/);
    assert.match(queries, /list_tenant_members/);
    assert.match(queries, /from\('operators'\)/);
    assert.doesNotMatch(queries, /service_role/);
});

test('fleet overview dashboard renders core sections and TevuLoader usage', () => {
    const component = read('components/dashboard/components-dashboard-fleet-overview.tsx');
    assert.match(component, /FleetKpiRow/);
    assert.match(component, /FleetMiniProfitMap/);
    assert.match(component, /FleetStatistics/);
    assert.match(component, /FleetLatestLoads/);
    assert.match(component, /FleetProfitability/);
    assert.match(component, /fleet-upper/);
    assert.match(component, /fleet-span-main[\s\S]*FleetKpiRow[\s\S]*fleet-split[\s\S]*fleet-docs-compliance-row/);
    assert.match(component, /fleet-span-side/);
    assert.match(component, /FleetPendingSettlement/);
    assert.match(component, /FleetComplianceMaintenance/);
    assert.match(component, /fleet-docs-compliance-row/);
    assert.match(component, /fleet-span-full[\s\S]*FleetLatestLoads/);
    assert.doesNotMatch(component, /fleet-docs-stack/);
    const kpi = read('components/dashboard/fleet-overview/fleet-kpi-row.tsx');
    assert.match(kpi, /rounded-xl/);
    assert.match(kpi, /whitespace-nowrap/);
    assert.match(kpi, /FLEET_KPI_PERIODS/);
    assert.match(kpi, /data-kpi-figure/);
    assert.doesNotMatch(kpi, /lg:gap-3/);
    assert.match(read('styles/tailwind.css'), /\.fleet-kpi-value,\s*\n\s*\.fleet-kpi-delivered \.fleet-kpi-value \{[^}]*top: 67px/);
    const loads = read('components/dashboard/fleet-overview/fleet-latest-loads.tsx');
    assert.match(loads, /table-hover/);
    assert.match(loads, /table-hover w-full/);
    assert.match(loads, /fleet-loads-table/);
    assert.match(loads, /fleet-loads-route/);
    assert.doesNotMatch(loads, /lg:block/);
    assert.match(read('styles/tailwind.css'), /@container loads \(min-width: 380px\)/);
    assert.match(loads, /latestLoadsResponsiveColumnIds/);
    assert.match(loads, /allocateLatestLoadsColumnWidths/);
    assert.doesNotMatch(read('styles/tailwind.css'), /@container loads \(max-width: 500px\)[\s\S]*\.fleet-loads-route \{\s*display:\s*none/);
    assert.match(loads, /useFillTableColumnWidths/);
    assert.match(loads, /ResizeObserver/);
    assert.match(loads, /fleet-loads-optional/);
    assert.match(read('components/dashboard/fleet-overview/fleet-shared.tsx'), /ResizeObserver/);
    assert.match(read('components/dashboard/fleet-overview/fleet-shared.tsx'), /width=\{slotWidth\}/);
    assert.match(loads, /cursor-pointer/);
    assert.match(loads, /router\.push\(`\/loads\/\$\{id\}`\)/);
    assert.match(read('components/dashboard/fleet-overview/fleet-shared.tsx'), /TevuLoader/);
});

test('fleet overview component renders tenant metrics snapshot', () => {
    const now = new Date(2026, 11, 20, 12, 0, 0);
    const metrics = buildFleetOverviewMetrics({
        loads: [sampleLoad({ id: 'only' })],
        fleetTruckCount: 1,
        truckUnitLabel: '104',
        members: new Map(),
        compliance: { truckUnitLabel: '104', dotInspectionDueOn: null, pmServiceDueOn: null, pmServiceLabel: null, operators: [] },
        now,
    });
    const html = renderToStaticMarkup(
        createElement(
            AppRouterContext.Provider,
            { value: router as never },
            createElement(Provider, { store: reduxStore() } as never, createElement(ComponentsDashboardFleetOverview, { metrics, showBreadcrumb: true })),
        ),
    );
    // Solo owner-operator (fleet size 1) sees Rate per Mile instead of Trucks in Route.
    assert.match(html, /Rate per Mile/);
    assert.match(html, /data-kpi-card="rate-per-mile"/);
    assert.match(html, /Profit Map/);
    assert.match(html, /\/profit-map\?state=FL/);
    assert.match(html, /Cost per Mile/);
    assert.match(html, /Fuel Cost/);
    assert.match(html, /Latest Loads/);
    assert.match(html, /Profitability/);
    assert.match(html, /Fuel &amp; MPG/);
    assert.match(html, /Pending Settlement/);
    assert.match(html, /Compliance &amp; Maintenance/);
    assert.match(html, /Recent Documents/);
    assert.match(html, /BCO Net Profit/);
    assert.match(html, /7155562/);
    assert.doesNotMatch(html, /Live Tracking/);
    assert.doesNotMatch(html, /DOT Annual Inspection/);
    assert.doesNotMatch(html, /Landstar/);
    assert.doesNotMatch(html, /tenant_id/);
});

test('fleet kpi periods count this week, 30 days, and this year separately', () => {
    const now = new Date(2026, 11, 20, 12, 0, 0);
    const loads = [
        sampleLoad({ id: 'week-route', status: 'in_route', deliveryAt: '2026-12-22T10:00:00' }),
        sampleLoad({ id: 'recent-delivered', status: 'delivered', deliveryAt: '2026-12-18T10:00:00' }),
        sampleLoad({ id: 'recent-booked', status: 'booked', deliveryAt: '2026-12-10T10:00:00' }),
        sampleLoad({ id: 'older-route', status: 'in_route', deliveryAt: '2026-11-05T10:00:00' }),
        sampleLoad({ id: 'older-delivered', status: 'delivered', deliveryAt: '2026-11-05T12:00:00' }),
        sampleLoad({ id: 'last-year', status: 'delivered', deliveryAt: '2025-12-10T10:00:00' }),
    ];

    const week = fleetKpiSnapshot(loads, 'week', now, 1);
    const days = fleetKpiSnapshot(loads, '30_days', now, 1);
    const year = fleetKpiSnapshot(loads, 'ytd', now, 1);

    assert.equal(week.trucksInRoute.active, 1);
    assert.equal(week.trucksInRoute.fleetSize, 1);
    assert.equal(week.totalLoads.count, 1);
    assert.equal(week.deliveredLoads.count, 0);

    assert.equal(days.trucksInRoute.active, 0);
    assert.equal(days.totalLoads.count, 2);
    assert.equal(days.deliveredLoads.count, 1);
    assert.equal(days.totalLoads.sparkline.length, 4);
    assert.ok(days.totalLoads.sparkline[3] > 0);

    assert.equal(year.trucksInRoute.active, 1);
    assert.equal(year.totalLoads.count, 4);
    assert.equal(year.deliveredLoads.count, 2);
    assert.equal(year.deliveredLoads.comparison.prior, 1);
    assert.equal(year.deliveredLoads.comparison.current, 2);

    const metrics = buildFleetOverviewMetrics({
        loads,
        fleetTruckCount: 1,
        truckUnitLabel: '104',
        members: new Map(),
        compliance: { truckUnitLabel: '104', dotInspectionDueOn: null, pmServiceDueOn: null, pmServiceLabel: null, operators: [] },
        now,
    });
    assert.equal(metrics.trucksInRoute.active, week.trucksInRoute.active);
    assert.equal(metrics.totalLoads.count, days.totalLoads.count);
    assert.equal(metrics.deliveredLoads.count, year.deliveredLoads.count);
    assert.deepEqual(metrics.kpiByPeriod.week.totalLoads.sparkline, week.totalLoads.sparkline);
    assert.deepEqual(metrics.kpiByPeriod['30_days'].deliveredLoads, days.deliveredLoads);
    assert.equal(metrics.kpiByPeriod.ytd.trucksInRoute.active, 1);
});

test('latest load rows stay stable for empty tenant data', () => {
    const rows = buildLatestLoadRows([], new Map(), null);
    assert.deepEqual(rows, []);
    const docs = buildRecentDocuments([]);
    assert.deepEqual(docs, []);
    assert.deepEqual(compareNumericPeriods(0, 0).trend, 'flat');
});

test('fleet overview container queries keep two-column desktop layout with sidebar open on laptops', () => {
    const css = read('styles/tailwind.css');
    assert.match(css, /@container fleet \(min-width: 920px\)/);
    assert.doesNotMatch(css, /@container fleet \(min-width: 1100px\)/);
    const wideBlock = css.slice(css.indexOf('@container fleet (min-width: 920px)'));
    assert.match(wideBlock, /\.fleet-upper \{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)\s*minmax\(340px,\s*380px\)/);
    assert.match(wideBlock, /\.fleet-span-side \{[^}]*grid-column: 2/);
    assert.doesNotMatch(wideBlock, /\.fleet-span-side \{[^}]*grid-row:\s*1\s*\/\s*span\s*2/);
    assert.match(wideBlock, /\.fleet-span-main \{[^}]*grid-column: 1/);
    assert.match(css, /@container fleet \(min-width: 1240px\)/);
    const ipadBlock = css.slice(css.indexOf('@container fleet (min-width: 920px)'), css.indexOf('@container fleet (min-width: 1240px)'));
    assert.match(ipadBlock, /\.fleet-span-revenue \{[^}]*grid-column: span 12/);
    const desktopBlock = css.slice(css.indexOf('@container fleet (min-width: 1240px)'));
    assert.match(desktopBlock, /\.fleet-span-revenue \{[^}]*grid-column: span 4/);
    assert.match(css, /@container kpi \(min-width: 620px\)/);
    const kpi = read('components/dashboard/fleet-overview/fleet-kpi-row.tsx');
    assert.match(kpi, /const WIDE_KPI_QUERY = 620;/);
});

test('fleet overview tablet tier keeps profitability beside main content between 680px and 919px', () => {
    const css = read('styles/tailwind.css');
    assert.match(css, /@container fleet \(min-width: 680px\) and \(max-width: 919px\)/);
    assert.match(css, /grid-template-columns:\s*minmax\(0,\s*1fr\)\s*minmax\(250px,\s*280px\)/);
    const tabletBlock = css.slice(css.indexOf('@container fleet (min-width: 680px)'), css.indexOf('@container fleet (min-width: 920px)'));
    assert.match(tabletBlock, /\.fleet-upper \{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)\s*minmax\(250px,\s*280px\)/);
    assert.match(tabletBlock, /\.fleet-span-side \{[^}]*grid-column:\s*2;/);
    assert.doesNotMatch(tabletBlock, /\.fleet-span-side \{[^}]*grid-row:\s*1\s*\/\s*span\s*2;/);
    assert.match(tabletBlock, /\.fleet-span-main \{[^}]*grid-column:\s*1;/);
    assert.match(tabletBlock, /\.fleet-docs-compliance-row/);
    assert.match(tabletBlock, /\.fleet-span-side \.fleet-profit-figure/);
    assert.match(tabletBlock, /\.fleet-loads-optional/);
});

test('playwright: built Next CSS keeps KPI-to-split gap tight and Latest Loads full width at 1180×820', async () => {
    const cssDir = path.join(root, '.next/static/css');
    const cssInline = readdirSync(cssDir)
        .filter((name) => name.endsWith('.css'))
        .map((name) => readFileSync(path.join(cssDir, name), 'utf8'))
        .join('\n');
    assert.ok(cssInline.length > 0, 'missing .next/static/css — run npm run build first');

    const now = new Date(2026, 11, 20, 12, 0, 0);
    const metrics = buildFleetOverviewMetrics({
        loads: [sampleLoad({ id: 'only' })],
        fleetTruckCount: 1,
        truckUnitLabel: '104',
        members: new Map(),
        compliance: { truckUnitLabel: '104', dotInspectionDueOn: null, pmServiceDueOn: null, pmServiceLabel: null, operators: [] },
        now,
    });
    const body = renderToStaticMarkup(
        createElement(
            AppRouterContext.Provider,
            { value: router as never },
            createElement(Provider, { store: reduxStore() } as never, createElement(ComponentsDashboardFleetOverview, { metrics, showBreadcrumb: false })),
        ),
    );

    const shellCss = `
body { margin: 0; background: #0e1726; color: #e0e6ed; }
.main-content { margin-left: 260px; width: calc(100% - 260px); padding: 1.5rem; box-sizing: border-box; }
`;
    const htmlPath = path.join(root, '.tmp/dashboard-spacing-1180.html');
    mkdirSync(path.dirname(htmlPath), { recursive: true });
    writeFileSync(
        htmlPath,
        `<!DOCTYPE html>
<html lang="en" class="dark"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/>
<style>${cssInline}\n${shellCss}</style></head>
<body class="dark">${body}</body></html>`,
    );

    const { chromium } = await import('playwright');
    const artifactDir = '/opt/cursor/artifacts';
    mkdirSync(artifactDir, { recursive: true });
    const browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 1180, height: 820 }, colorScheme: 'dark' });
    try {
        await page.goto(`file://${htmlPath}`);
        const layout = await page.evaluate(() => {
            const kpi = document.querySelector('.fleet-kpi');
            const split = document.querySelector('.fleet-split');
            const grid = document.querySelector('.fleet-overview-grid');
            const loads = document.querySelector('.fleet-span-full');
            if (!kpi || !split || !grid || !loads) {
                return { ok: false as const, reason: 'missing fleet nodes' };
            }
            const gap = split.getBoundingClientRect().top - kpi.getBoundingClientRect().bottom;
            const gridWidth = grid.getBoundingClientRect().width;
            const loadsWidth = loads.getBoundingClientRect().width;
            return { ok: true as const, gap, gridWidth, loadsWidth };
        });
        assert.equal(layout.ok, true, !layout.ok ? layout.reason : '');
        if (layout.ok) {
            assert.ok(layout.gap <= 28, `KPI to Profit Map gap ${layout.gap}px`);
            assert.ok(Math.abs(layout.loadsWidth - layout.gridWidth) <= 2, `Latest Loads width ${layout.loadsWidth} vs grid ${layout.gridWidth}`);
        }
        await page.screenshot({ path: path.join(artifactDir, 'dashboard-spacing-1180.png'), fullPage: false });
    } finally {
        await browser.close();
    }
});