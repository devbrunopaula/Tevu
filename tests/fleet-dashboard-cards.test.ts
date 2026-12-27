import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildComplianceMaintenanceSummary, iftaQuarterStatus } from '../lib/fleet-overview/compliance-maintenance';
import type { ComplianceSource } from '../lib/fleet-overview/metrics';
import {
    buildPendingSettlementSummary,
    isUnsettledSettlementLoad,
    nextSettlementFriday,
    unsettledLoadGrossCents,
} from '../lib/fleet-overview/pending-settlement';
import type { DispatchLoad } from '../lib/loads/dispatch';

function load(patch: Partial<DispatchLoad> & Pick<DispatchLoad, 'id' | 'status'>): DispatchLoad {
    return {
        loadNumber: '100',
        agentCode: 'TST',
        driverName: 'Driver',
        dispatchStatus: 'confirmed',
        originCity: 'A',
        originState: 'TX',
        destinationCity: 'B',
        destinationState: 'FL',
        pickupDate: '2026-12-01',
        deliveryDate: '2026-12-10',
        pickupAt: null,
        deliveryAt: '2026-12-10T12:00:00',
        loadedMiles: 500,
        linehaulCents: 100_000,
        fscCents: 10_000,
        accessorialsCents: 0,
        bcoSharePercent: 65,
        bcoGrossCents: 71_500,
        rpm: 2.2,
        brokerOrAgent: 'Broker',
        stopCount: 2,
        stops: [],
        hasPod: false,
        rateConfirmationId: null,
        documents: [],
        createdAt: '2026-12-01T10:00:00Z',
        updatedAt: '2026-12-01T10:00:00Z',
        ...patch,
    };
}

test('pending settlement totals delivered and in-route gross for the tenant', () => {
    const now = new Date(2026, 11, 24, 12, 0, 0);
    const summary = buildPendingSettlementSummary(
        [
            load({ id: 'd1', status: 'delivered', bcoGrossCents: 50_000 }),
            load({ id: 'r1', status: 'in_route', bcoGrossCents: 25_000 }),
            load({ id: 's1', status: 'settled', bcoGrossCents: 99_000 }),
        ],
        now,
    );
    assert.equal(summary.totalCents, 75_000);
    assert.equal(summary.deliveredCount, 1);
    assert.equal(summary.inRouteCount, 1);
    assert.equal(summary.deliveredCents, 50_000);
    assert.equal(summary.inRouteCents, 25_000);
    assert.ok(summary.deliveredShare > 0.6);
    assert.match(summary.nextSettlementFridayLabel, /Dec 25, 2026/);
});

test('pending settlement returns zero when no unsettled loads', () => {
    const now = new Date(2026, 11, 24, 12, 0, 0);
    const summary = buildPendingSettlementSummary([load({ id: 's1', status: 'settled' })], now);
    assert.equal(summary.totalCents, 0);
    assert.equal(summary.deliveredCount, 0);
    assert.equal(summary.deliveredShare, 0);
});

test('unsettled helpers use bco gross and skip settled rows', () => {
    const row = load({ id: 'd1', status: 'delivered' });
    assert.equal(unsettledLoadGrossCents(row), 71_500);
    assert.equal(isUnsettledSettlementLoad(row), true);
    assert.equal(isUnsettledSettlementLoad(load({ id: 's1', status: 'settled' })), false);
});

test('next settlement Friday lands on Friday of the same week', () => {
    const wednesday = new Date(2026, 11, 24, 9, 0, 0);
    const friday = nextSettlementFriday(wednesday);
    assert.equal(friday.getDay(), 5);
    assert.equal(friday.getDate(), 25);
    const fridayNow = new Date(2026, 11, 25, 9, 0, 0);
    assert.equal(nextSettlementFriday(fridayNow).getDate(), 25);
});

test('compliance maintenance summary always returns three actionable rows', () => {
    const now = new Date(2026, 11, 24, 12, 0, 0);
    const source: ComplianceSource = {
        truckUnitLabel: null,
        dotInspectionDueOn: null,
        pmServiceDueOn: null,
        pmServiceLabel: null,
        operators: [],
    };
    const rows = buildComplianceMaintenanceSummary(source, now);
    assert.equal(rows.length, 3);
    assert.equal(rows[0]?.badgeLabel, 'Not configured');
    assert.equal(rows[1]?.badgeLabel, 'Add truck');
    assert.match(rows[2]?.title ?? '', /IFTA/);
    assert.equal(rows[2]?.href, '/fuel/route-compare');
});

test('compliance maintenance surfaces PM and DOT expirations from tenant data', () => {
    const now = new Date(2026, 11, 24, 12, 0, 0);
    const source: ComplianceSource = {
        truckUnitLabel: '104',
        dotInspectionDueOn: '2027-01-15',
        pmServiceDueOn: '2026-12-30',
        pmServiceLabel: 'Oil Change Interval',
        operators: [],
    };
    const rows = buildComplianceMaintenanceSummary(source, now);
    assert.equal(rows[0]?.title, 'Oil Change Interval');
    assert.equal(rows[0]?.badgeTone, 'danger');
    assert.equal(rows[1]?.subtitle, 'Truck #104');
});

test('ifta quarter status uses month-end due dates', () => {
    const q4 = iftaQuarterStatus(new Date(2026, 10, 15));
    assert.equal(q4.quarterLabel, 'Q4 2026');
    assert.equal(q4.dueDateIso, '2027-01-31');
});