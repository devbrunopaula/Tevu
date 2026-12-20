import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
    compareAvgRpmPeriod,
    compareBcoGrossPeriod,
    kpiPeriodFromTable,
    loadStatusCounts,
    loadsInPriorKpiPeriod,
    priorKpiPeriodBounds,
    type DispatchLoad,
} from '../lib/loads/dispatch';

const NOW = new Date(2026, 11, 18, 9, 0, 0);

function load(patch: Partial<DispatchLoad> & Pick<DispatchLoad, 'id'>): DispatchLoad {
    return {
        loadNumber: patch.id,
        status: 'booked',
        agentCode: null,
        driverName: null,
        dispatchStatus: 'not_sent',
        originCity: null,
        originState: null,
        destinationCity: null,
        destinationState: null,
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

test('kpiPeriodFromTable maps All Time and YTD to This Week', () => {
    assert.equal(kpiPeriodFromTable('all'), 'week');
    assert.equal(kpiPeriodFromTable('ytd'), 'week');
    assert.equal(kpiPeriodFromTable('month'), 'month');
});

test('loadStatusCounts tallies every load status', () => {
    const rows = [
        load({ id: 'a', status: 'booked' }),
        load({ id: 'b', status: 'booked' }),
        load({ id: 'c', status: 'delivered' }),
        load({ id: 'd', status: 'settled' }),
        load({ id: 'e', status: 'unknown' }),
    ];
    assert.deepEqual(loadStatusCounts(rows), {
        booked: 2,
        picked_up: 0,
        in_route: 0,
        delivered: 1,
        settled: 1,
    });
});

test('prior KPI week bounds line up with last week filters', () => {
    const prior = priorKpiPeriodBounds('week', NOW);
    assert.equal(prior.start.toISOString().slice(0, 10), '2026-12-07');
    assert.equal(prior.end.getDate(), 13);
});

test('BCO gross comparison uses the prior KPI window', () => {
    const rows = [
        load({ id: 'this', deliveryDate: '2026-12-16', bcoGrossCents: 100000 }),
        load({ id: 'last', deliveryDate: '2026-12-10', bcoGrossCents: 50000 }),
        load({ id: 'older', deliveryDate: '2026-11-20', bcoGrossCents: 90000 }),
    ];
    const compare = compareBcoGrossPeriod(rows, 'week', NOW);
    assert.equal(compare.current, 100000);
    assert.equal(compare.prior, 50000);
    assert.equal(compare.changePercent, 100);
    assert.equal(compare.trend, 'up');
    assert.equal(compare.progressPercent, 100);

    const priorWeekLoads = loadsInPriorKpiPeriod(rows, 'week', NOW);
    assert.deepEqual(
        priorWeekLoads.map((item) => item.id),
        ['last'],
    );
});

test('avg RPM comparison follows weighted miles in each window', () => {
    const rows = [
        load({ id: 'this', deliveryDate: '2026-12-16', bcoGrossCents: 30000, loadedMiles: 100, rpm: 3 }),
        load({ id: 'last', deliveryDate: '2026-12-09', bcoGrossCents: 10000, loadedMiles: 100, rpm: 1 }),
    ];
    const compare = compareAvgRpmPeriod(rows, 'week', NOW);
    assert.equal(compare.currentRpm, 3);
    assert.equal(compare.priorRpm, 1);
    assert.equal(compare.trend, 'up');
    assert.ok(compare.changePercent != null && compare.changePercent > 0);
});