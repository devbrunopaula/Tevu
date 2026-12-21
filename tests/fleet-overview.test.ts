import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Provider } from 'react-redux';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime.js';
import ComponentsDashboardFleetOverview from '../components/dashboard/components-dashboard-fleet-overview';
import { buildComplianceAlerts, buildFleetOverviewMetrics, buildLatestLoadRows, buildRecentDocuments, formatCompactMoney, sumNetProfitCents } from '../lib/fleet-overview/metrics';
import { US_STATE_PATHS } from '../lib/fleet-overview/us-state-paths';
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
        sampleLoad({ id: 'a', status: 'in_route', deliveryAt: '2026-12-20T10:00:00' }),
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
        compliance: { truckUnitLabel: '104', dotInspectionDueOn: null, operators: [] },
        now,
    });

    assert.equal(metrics.trucksInRoute.active, 1);
    assert.equal(metrics.trucksInRoute.fleetSize, 1);
    assert.equal(metrics.latestLoads.length, 2);
    assert.equal(metrics.latestLoads[0]?.loadNumber, '7155562');
    assert.equal(metrics.recentDocuments.length, 2);
    assert.equal(sumNetProfitCents(loads), 178000 + 178000);
    assert.equal(formatCompactMoney(metrics.profitability.netProfitCents), '$3.6K');
    assert.equal(metrics.stateProfit.find((row) => row.state === 'FL')?.netProfitCents, 356000);
    assert.equal(metrics.statistics.fuelCostCents, 154000);
    assert.ok(metrics.statistics.rpmSparkline.length >= 2);
    assert.ok(metrics.statistics.avgRpm != null && metrics.statistics.avgRpm > 1);
});

test('state profit uses the destination state and falls back to origin', () => {
    const now = new Date(2026, 11, 20, 12, 0, 0);
    const metrics = buildFleetOverviewMetrics({
        loads: [
            sampleLoad({ id: 'loss', destinationState: 'NY', originState: 'TX', bcoGrossCents: -5000, linehaulCents: 10000, fscCents: 0, loadedMiles: 100, rpm: 1 }),
            sampleLoad({ id: 'origin-only', destinationState: null, originState: 'tx', bcoGrossCents: 80000, linehaulCents: 90000, fscCents: 0, loadedMiles: 400, rpm: 2 }),
        ],
        fleetTruckCount: 1,
        truckUnitLabel: '104',
        members: new Map(),
        compliance: { truckUnitLabel: '104', dotInspectionDueOn: null, operators: [] },
        now,
    });
    assert.equal(metrics.stateProfit.find((row) => row.state === 'NY')?.netProfitCents, -5000);
    assert.equal(metrics.stateProfit.find((row) => row.state === 'TX')?.netProfitCents, 80000);
    assert.equal(US_STATE_PATHS.length, 51);
    assert.ok(US_STATE_PATHS.some((shape) => shape.code === 'TX' && shape.d.startsWith('M')));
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
    assert.match(component, /FleetLiveTracking/);
    assert.match(component, /FleetStatistics/);
    assert.match(component, /FleetLatestLoads/);
    assert.match(component, /FleetProfitability/);
    assert.doesNotMatch(component, /FleetComplianceAlerts/);
    assert.match(component, /lg:col-span-8/);
    assert.match(component, /lg:col-span-4/);
    assert.match(component, /lg:col-span-7/);
    assert.match(component, /lg:col-span-5/);
    assert.match(read('components/dashboard/fleet-overview/fleet-kpi-row.tsx'), /grid-cols-2/);
    assert.match(read('components/dashboard/fleet-overview/fleet-kpi-row.tsx'), /whitespace-nowrap/);
    assert.match(read('components/dashboard/fleet-overview/fleet-profitability.tsx'), /Weekly Profit/);
    assert.match(read('components/dashboard/fleet-overview/fleet-profitability.tsx'), /#F4F5FF/);
    assert.match(read('components/dashboard/fleet-overview/fleet-profitability.tsx'), /stacked: true/);
    assert.match(read('components/dashboard/fleet-overview/fleet-statistics.tsx'), /Rate Per Mile/);
    assert.match(read('components/dashboard/fleet-overview/fleet-statistics.tsx'), /Fuel Cost/);
    assert.match(read('components/dashboard/fleet-overview/fleet-live-tracking.tsx'), /Profit Map/);
    assert.match(read('app/(defaults)/profit-map/page.tsx'), /requireAccess\('\/profit-map'\)/);
    assert.match(read('components/dashboard/fleet-overview/fleet-shared.tsx'), /TevuLoader/);
    assert.doesNotMatch(read('lib/auth/access.ts'), /profit-map/);
});

test('fleet overview component renders tenant metrics snapshot', () => {
    const now = new Date(2026, 11, 20, 12, 0, 0);
    const metrics = buildFleetOverviewMetrics({
        loads: [sampleLoad({ id: 'only' })],
        fleetTruckCount: 1,
        truckUnitLabel: '104',
        members: new Map(),
        compliance: { truckUnitLabel: '104', dotInspectionDueOn: null, operators: [] },
        now,
    });
    const html = renderToStaticMarkup(
        createElement(
            AppRouterContext.Provider,
            { value: router as never },
            createElement(Provider, { store: reduxStore() } as never, createElement(ComponentsDashboardFleetOverview, { metrics, showBreadcrumb: true })),
        ),
    );
    assert.match(html, /Trucks in Route/);
    assert.match(html, /Profit Map/);
    assert.match(html, /Rate Per Mile/);
    assert.match(html, /Fuel Cost/);
    assert.match(html, /Latest Loads/);
    assert.match(html, /Profitability/);
    assert.match(html, /7155562/);
    assert.doesNotMatch(html, /Live Tracking/);
    assert.doesNotMatch(html, /DOT Annual Inspection/);
    assert.doesNotMatch(html, /Landstar/);
    assert.doesNotMatch(html, /tenant_id/);
});

test('latest load rows stay stable for empty tenant data', () => {
    const rows = buildLatestLoadRows([], new Map(), null);
    assert.deepEqual(rows, []);
    const docs = buildRecentDocuments([]);
    assert.deepEqual(docs, []);
    assert.deepEqual(compareNumericPeriods(0, 0).trend, 'flat');
});
