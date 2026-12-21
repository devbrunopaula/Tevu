import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
    DEFAULT_LOADS_APPLIED_FILTERS,
    LOADS_FILTER_MODAL_DATE_PRESETS,
    activeLoadsFilterCount,
    validateCustomDateRange,
} from '../lib/loads/filters';
import { loadsInDatePreset, type DispatchLoad } from '../lib/loads/dispatch';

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
        deliveryDate: '2026-12-10',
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

test('filter modal date presets match Figma (no This Quarter pill)', () => {
    assert.equal(LOADS_FILTER_MODAL_DATE_PRESETS.includes('this_quarter'), false);
    assert.deepEqual(LOADS_FILTER_MODAL_DATE_PRESETS, ['all', 'week', 'last_week', 'month', 'last_month', 'ytd', 'custom']);
});

test('validateCustomDateRange rejects From after To', () => {
    assert.equal(validateCustomDateRange('2026-12-18', '2026-12-07'), 'From date cannot be after To date.');
    assert.equal(validateCustomDateRange('2026-12-07', '2026-12-18'), null);
});

test('loadsInDatePreset supports this quarter and custom ranges', () => {
    const rows = [
        load({ id: 'a', deliveryDate: '2026-12-16' }),
        load({ id: 'b', deliveryDate: '2026-09-15' }),
        load({ id: 'c', deliveryDate: '2026-12-05' }),
    ];
    const quarter = loadsInDatePreset(rows, 'this_quarter', NOW);
    assert.deepEqual(
        quarter.map((row) => row.id),
        ['a', 'c'],
    );
    const custom = loadsInDatePreset(rows, 'custom', NOW, undefined, { from: '2026-12-01', to: '2026-12-10' });
    assert.deepEqual(
        custom.map((row) => row.id),
        ['c'],
    );
});

test('activeLoadsFilterCount tracks non-default filters', () => {
    assert.equal(activeLoadsFilterCount(DEFAULT_LOADS_APPLIED_FILTERS), 0);
    assert.equal(
        activeLoadsFilterCount({
            ...DEFAULT_LOADS_APPLIED_FILTERS,
            status: 'booked',
            sortOrder: 'oldest',
        }),
        2,
    );
});