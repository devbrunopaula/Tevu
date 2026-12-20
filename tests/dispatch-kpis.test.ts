import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
    compareAvgRpmPeriod,
    compareBcoGrossPeriod,
    compareFuelSurchargePeriod,
    dispatchKpis,
    kpiBcoLinehaulShareCents,
    kpiPeriodFromTable,
    sumKpiBcoLinehaulShareCents,
    loadStatusCounts,
    loadsInPriorKpiPeriod,
    priorKpiPeriodBounds,
    priorKpiPeriodLabel,
    rpmSparklineSeries,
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

test('BCO gross KPI sums linehaul share only and ignores fuel surcharge', () => {
    assert.equal(kpiBcoLinehaulShareCents({ linehaulCents: 100_000, bcoSharePercent: 65 }), 65_000);
    assert.equal(kpiBcoLinehaulShareCents({ linehaulCents: 100_000, bcoSharePercent: null }), 65_000);

    const withFsc = load({
        id: 'gross-db',
        deliveryDate: '2026-12-16',
        linehaulCents: 200_000,
        fscCents: 50_000,
        bcoGrossCents: 180_000,
    });
    assert.equal(sumKpiBcoLinehaulShareCents([withFsc]), 130_000);
    assert.equal(dispatchKpis([withFsc]).bcoGrossCents, 180_000);
});

test('BCO gross comparison uses the prior KPI window and linehaul share', () => {
    const rows = [
        load({ id: 'this', deliveryDate: '2026-12-16', linehaulCents: 200_000, fscCents: 10_000, bcoGrossCents: 140_000 }),
        load({ id: 'last', deliveryDate: '2026-12-10', linehaulCents: 100_000, bcoGrossCents: 80_000 }),
        load({ id: 'older', deliveryDate: '2026-11-20', linehaulCents: 180_000, bcoGrossCents: 130_000 }),
    ];
    const compare = compareBcoGrossPeriod(rows, 'week', NOW);
    assert.equal(compare.current, 130_000);
    assert.equal(compare.prior, 65_000);
    assert.equal(compare.changePercent, 100);
    assert.equal(compare.trend, 'up');
    assert.equal(compare.progressPercent, 100);

    const priorWeekLoads = loadsInPriorKpiPeriod(rows, 'week', NOW);
    assert.deepEqual(
        priorWeekLoads.map((item) => item.id),
        ['last'],
    );
});

test('fuel surcharge comparison sums fsc_cents in current and prior KPI windows', () => {
    const rows = [
        load({ id: 'this', deliveryDate: '2026-12-16', fscCents: 12_000 }),
        load({ id: 'last', deliveryDate: '2026-12-10', fscCents: 8_000 }),
        load({ id: 'older', deliveryDate: '2026-11-20', fscCents: 99_000 }),
    ];
    const compare = compareFuelSurchargePeriod(rows, 'week', NOW);
    assert.equal(compare.current, 12_000);
    assert.equal(compare.prior, 8_000);
    assert.equal(compare.changePercent, 50);
    assert.equal(compare.trend, 'up');
    assert.equal(dispatchKpis(loadsInPriorKpiPeriod(rows, 'week', NOW)).fuelSurchargeCents, 8_000);
});

test('priorKpiPeriodLabel names the comparison window for each KPI period', () => {
    assert.equal(priorKpiPeriodLabel('week'), 'Last Week');
    assert.equal(priorKpiPeriodLabel('last_week'), 'Prior Week');
    assert.equal(priorKpiPeriodLabel('month'), 'Last Month');
    assert.equal(priorKpiPeriodLabel('last_month'), 'Prior Month');
});

test('rpmSparklineSeries returns empty, flat duplicate, and chronological multi-load series', () => {
    assert.deepEqual(rpmSparklineSeries([]), []);

    const lone = load({ id: 'one', deliveryDate: '2026-12-10', bcoGrossCents: 10000, loadedMiles: 100 });
    assert.deepEqual(rpmSparklineSeries([lone]), [1, 1]);

    const noMiles = load({ id: 'skip', deliveryDate: '2026-12-11', rpm: 2.5, loadedMiles: null });
    const byGross = load({ id: 'a', deliveryDate: '2026-12-12', bcoGrossCents: 30000, loadedMiles: 100 });
    const byRpm = load({ id: 'b', pickupDate: '2026-12-10', loadedMiles: null, rpm: 3.25 });
    const nullRpm = load({ id: 'c', deliveryDate: '2026-12-13', loadedMiles: 0, bcoGrossCents: 5000, rpm: null });
    assert.deepEqual(rpmSparklineSeries([noMiles, byGross, byRpm, nullRpm]), [3.25, 1, 2.5]);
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