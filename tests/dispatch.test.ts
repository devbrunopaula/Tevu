import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULT_TARGET_RPM, dispatchKpis, filterDispatchTable, formatAppointment, loadsInPeriod, nextSort, periodRange, rpmTone, sortDispatchLoads, type DispatchLoad } from '../lib/loads/dispatch';
import { formatRpm } from '../lib/ratecon-parser';

const NOW = new Date(2026, 11, 18, 9, 0, 0);

function load(patch: Partial<DispatchLoad> & Pick<DispatchLoad, 'id'>): DispatchLoad {
    return {
        loadNumber: patch.id,
        status: 'booked',
        agentCode: null,
        driverName: null,
        dispatchStatus: 'not_sent',
        originCity: 'Frost Harbor',
        originState: 'MN',
        destinationCity: 'Lakeview Vale',
        destinationState: 'NV',
        pickupDate: null,
        deliveryDate: null,
        pickupAt: null,
        deliveryAt: null,
        loadedMiles: null,
        linehaulCents: null,
        fscCents: null,
        accessorialsCents: null,
        bcoSharePercent: null,
        bcoGrossCents: null,
        rpm: null,
        brokerOrAgent: null,
        referenceNumber: null,
        poNumber: null,
        truckNumber: null,
        trailerNumber: null,
        customerName: null,
        stopCount: null,
        stops: [],
        hasPod: false,
        rateConfirmationId: null,
        documents: [],
        createdAt: null,
        updatedAt: null,
        ...patch,
    };
}

test('period ranges use the local calendar and YTD stops today', () => {
    assert.deepEqual(periodRange('all', NOW), { start: null, end: null });
    assert.deepEqual(periodRange('week', NOW), { start: '2026-12-14', end: '2026-12-20' });
    assert.deepEqual(periodRange('last_week', NOW), { start: '2026-12-07', end: '2026-12-13' });
    assert.deepEqual(periodRange('month', NOW), { start: '2026-12-01', end: '2026-12-31' });
    assert.deepEqual(periodRange('last_month', NOW), { start: '2026-11-01', end: '2026-11-30' });
    assert.deepEqual(periodRange('ytd', NOW), { start: '2026-01-01', end: '2026-12-18' });
});

test('KPIs follow the period and the table search matches expanded fields', () => {
    const rows = [
        load({
            id: 'a',
            loadNumber: 'FB-100',
            status: 'delivered',
            deliveryDate: '2026-12-16',
            bcoGrossCents: 150000,
            loadedMiles: 500,
            rpm: 3,
            hasPod: false,
            agentCode: 'KCH',
            originCity: 'Austin',
        }),
        load({
            id: 'b',
            loadNumber: 'FB-200',
            status: 'settled',
            deliveryDate: '2026-12-10',
            bcoGrossCents: 80000,
            loadedMiles: 400,
            rpm: 2,
            hasPod: true,
        }),
        load({
            id: 'c',
            loadNumber: 'FB-300',
            status: 'booked',
            deliveryDate: '2026-11-02',
            bcoGrossCents: 50000,
            loadedMiles: 100,
            rpm: 5,
        }),
        load({
            id: 'd',
            loadNumber: 'FB-400',
            status: 'delivered',
            deliveryDate: '2026-12-18',
            bcoGrossCents: 10000,
            loadedMiles: 100,
            rpm: 1,
            hasPod: true,
        }),
    ];

    const week = loadsInPeriod(rows, 'week', NOW);
    assert.deepEqual(
        week.map((item) => item.id),
        ['a', 'd'],
    );
    const weekKpis = dispatchKpis(week);
    assert.equal(weekKpis.activeLoads, 2);
    assert.equal(weekKpis.bcoGrossCents, 160000);
    assert.equal(weekKpis.avgRpm, 1600 / 600);
    assert.equal(formatRpm(weekKpis.avgRpm), '$2.67 / mi');
    assert.equal(weekKpis.missingPods, 1);

    const monthKpis = dispatchKpis(loadsInPeriod(rows, 'month', NOW));
    assert.equal(monthKpis.activeLoads, 2);
    assert.equal(monthKpis.bcoGrossCents, 240000);

    const searched = filterDispatchTable(rows, { period: 'all', now: NOW, query: 'fb-100', status: 'all' });
    assert.deepEqual(
        searched.map((item) => item.id),
        ['a'],
    );
    const cityHit = filterDispatchTable(rows, { period: 'all', now: NOW, query: 'Austin', status: 'all' });
    assert.deepEqual(cityHit.map((item) => item.id), ['a']);
    const delivered = filterDispatchTable(rows, { period: 'month', now: NOW, query: '', status: 'delivered' });
    assert.deepEqual(delivered.map((item) => item.id).sort(), ['a', 'd']);
});

test('default delivery sort is newest first and every column can flip', () => {
    const rows = [
        load({ id: 'old', loadNumber: 'FB-1', deliveryDate: '2026-12-01', deliveryAt: '2026-12-01T08:00:00', rpm: 2, agentCode: 'BDR', driverName: 'Casey Sample', status: 'booked' }),
        load({ id: 'new', loadNumber: 'FB-9', deliveryDate: '2026-12-18', deliveryAt: '2026-12-18T15:00:00', rpm: 4, agentCode: 'KCH', driverName: null, status: 'delivered', hasPod: false }),
        load({ id: 'blank', loadNumber: null, deliveryDate: null, rpm: null, agentCode: null }),
    ];
    const newest = sortDispatchLoads(rows, 'delivery', 'desc');
    assert.deepEqual(
        newest.map((item) => item.id),
        ['new', 'old', 'blank'],
    );
    const bills = sortDispatchLoads(rows, 'freightBill', 'asc');
    assert.equal(bills.at(-1)?.id, 'blank');
    assert.equal(nextSort({ column: 'delivery', direction: 'desc' }, 'delivery').direction, 'asc');
    assert.deepEqual(nextSort({ column: 'delivery', direction: 'desc' }, 'agent'), { column: 'agent', direction: 'asc' });
    assert.deepEqual(nextSort({ column: 'agent', direction: 'asc' }, 'pickup'), { column: 'pickup', direction: 'desc' });
});

test('RPM tone uses the two-decimal display against the default target', () => {
    assert.equal(DEFAULT_TARGET_RPM, 2.75);
    assert.equal(rpmTone(2.754), 'meet');
    assert.equal(rpmTone(2.744), 'short');
    assert.equal(rpmTone(null), 'none');
    assert.equal(formatAppointment('2026-12-18', '2026-12-18T08:15:00'), '12/18/2026 08:15');
    assert.equal(formatAppointment('2026-12-18', null), '12/18/2026');
    assert.equal(formatRpm(3.06), '$3.06 / mi');
});
