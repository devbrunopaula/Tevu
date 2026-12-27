import assert from 'node:assert/strict';
import { test } from 'node:test';
import { filterDispatchTableWithFilters, type DispatchLoad } from '../lib/loads/dispatch';
import { DEFAULT_LOADS_APPLIED_FILTERS } from '../lib/loads/filters';
import { loadMatchesExpandedSearch, searchExtrasFromPayload } from '../lib/loads/search';

const NOW = new Date(2026, 11, 18, 9, 0, 0);

function load(patch: Partial<DispatchLoad> & Pick<DispatchLoad, 'id'>): DispatchLoad {
    return {
        loadNumber: 'FB-100',
        status: 'booked',
        agentCode: 'KCH',
        driverName: 'Alex Driver',
        dispatchStatus: 'not_sent',
        originCity: 'Austin',
        originState: 'TX',
        destinationCity: 'Denver',
        destinationState: 'CO',
        pickupDate: null,
        deliveryDate: '2026-12-16',
        pickupAt: null,
        deliveryAt: null,
        loadedMiles: null,
        linehaulCents: null,
        fscCents: null,
        accessorialsCents: null,
        bcoSharePercent: null,
        bcoGrossCents: null,
        rpm: null,
        brokerOrAgent: 'Summit Logistics',
        referenceNumber: 'REF-9',
        poNumber: 'PO-44',
        truckNumber: 'T-104',
        trailerNumber: 'TR-22',
        customerName: 'Northline Foods',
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

test('expanded search matches reference, PO, cities, agency, driver, and equipment fields', () => {
    const row = load({ id: 'x' });
    assert.equal(loadMatchesExpandedSearch(row, 'REF-9'), true);
    assert.equal(loadMatchesExpandedSearch(row, 'po-44'), true);
    assert.equal(loadMatchesExpandedSearch(row, 'denver'), true);
    assert.equal(loadMatchesExpandedSearch(row, 'kch'), true);
    assert.equal(loadMatchesExpandedSearch(row, 'alex'), true);
    assert.equal(loadMatchesExpandedSearch(row, 'tr-22'), true);
    assert.equal(loadMatchesExpandedSearch(row, 'nomatch'), false);
});

test('filterDispatchTableWithFilters keeps status and search together', () => {
    const rows = [
        load({ id: 'a', status: 'booked', loadNumber: 'FB-AAA' }),
        load({ id: 'b', status: 'delivered', loadNumber: 'FB-BBB', driverName: 'Unique Name' }),
    ];
    const filtered = filterDispatchTableWithFilters(rows, {
        filters: { ...DEFAULT_LOADS_APPLIED_FILTERS, datePreset: 'all', status: 'delivered' },
        now: NOW,
        query: 'unique',
    });
    assert.deepEqual(
        filtered.map((row) => row.id),
        ['b'],
    );
});

test('searchExtrasFromPayload reads nested parser values', () => {
    const extras = searchExtrasFromPayload({
        fields: {
            referenceNumber: { value: 'REF-1', source: 'parsed' },
            poNumber: { value: 'PO-2', source: 'parsed' },
        },
        submitted: {
            truckUnitNumber: '104',
            trailerNumber: 'T-9',
        },
    });
    assert.equal(extras.referenceNumber, 'REF-1');
    assert.equal(extras.poNumber, 'PO-2');
    assert.equal(extras.truckNumber, '104');
    assert.equal(extras.trailerNumber, 'T-9');
});