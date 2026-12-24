import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
    billingStatus,
    filterBillingLoads,
    isOnBillingBoard,
    openBalanceCents,
    parseCurrencyInput,
    receivedCents,
    validateIsoDate,
    validateLoadNumber,
} from '../lib/loads/billing';
import type { DispatchLoad } from '../lib/loads/dispatch';

function load(patch: Partial<DispatchLoad> & Pick<DispatchLoad, 'id'>): DispatchLoad {
    return {
        loadNumber: patch.id,
        status: 'delivered',
        agentCode: 'HEM',
        driverName: null,
        dispatchStatus: 'confirmed',
        originCity: null,
        originState: null,
        destinationCity: null,
        destinationState: null,
        pickupDate: null,
        deliveryDate: '2026-12-10',
        pickupAt: null,
        deliveryAt: null,
        loadedMiles: null,
        linehaulCents: null,
        fscCents: null,
        accessorialsCents: null,
        bcoSharePercent: null,
        bcoGrossCents: 412000,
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

test('billing status separates paid, review, overdue, and outstanding', () => {
    const today = '2026-12-21';
    assert.equal(billingStatus(load({ id: 'paid', status: 'settled', amountReceivedCents: 412000 }), today), 'paid');
    assert.equal(billingStatus(load({ id: 'review', amountReceivedCents: 62000, paymentDue: '2026-12-24' }), today), 'review');
    assert.equal(billingStatus(load({ id: 'overdue', paymentDue: '2026-12-01' }), today), 'overdue');
    assert.equal(billingStatus(load({ id: 'open', paymentDue: '2026-12-31' }), today), 'outstanding');
    assert.equal(openBalanceCents(load({ id: 'review', amountReceivedCents: 62000 })), 350000);
    assert.equal(receivedCents(load({ id: 'legacy', status: 'settled' })), 412000);
});

test('booked loads stay off the billing board until an invoice exists', () => {
    assert.equal(isOnBillingBoard(load({ id: 'booked', status: 'booked', bcoGrossCents: 100 })), false);
    assert.equal(isOnBillingBoard(load({ id: 'draft', status: 'draft', paymentDue: '2026-12-31' })), false);
    assert.equal(isOnBillingBoard(load({ id: 'invoiced', status: 'booked', paymentDue: '2026-12-31' })), true);
    const rows = filterBillingLoads(
        [load({ id: 'a', paymentDue: '2026-12-31' }), load({ id: 'b', status: 'booked', bcoGrossCents: 10, paymentDue: null })],
        'outstanding',
        'a',
        '2026-12-21',
    );
    assert.deepEqual(rows.map((row) => row.id), ['a']);
});

test('currency and date validators reject bad billing input', () => {
    assert.equal(parseCurrencyInput('').ok, false);
    assert.equal(parseCurrencyInput('12.345').ok, false);
    assert.equal(parseCurrencyInput('-1').ok, false);
    const ok = parseCurrencyInput('$1,850.00');
    assert.equal(ok.ok && ok.cents, 185000);
    assert.equal(validateIsoDate('', 'payment due'), 'Choose a payment due date.');
    assert.equal(validateIsoDate('2026-02-31', 'payment due'), 'Enter a valid payment due date.');
    assert.equal(validateIsoDate('2026-12-24', 'payment due'), null);
    assert.equal(validateLoadNumber(''), 'Enter a load number.');
    assert.equal(validateLoadNumber('7602152'), null);
});
