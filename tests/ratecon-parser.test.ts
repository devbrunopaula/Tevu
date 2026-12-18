import assert from 'node:assert/strict';
import { test } from 'node:test';
import { computeBcoPay, parseRateConfirmation } from '../lib/ratecon-parser';
import { SAMPLE_RATE_CONFIRMATION_TEXT } from '../lib/ratecon-sample';

test('parses the synthetic sample and computes BCO gross and RPM', () => {
    const parsed = parseRateConfirmation(SAMPLE_RATE_CONFIRMATION_TEXT);
    assert.equal(parsed.loadNumber.value, 'FB-440218');
    assert.equal(parsed.loadNumber.source, 'extracted');
    assert.equal(parsed.originCity.value, 'Jacksonville');
    assert.equal(parsed.originState.value, 'FL');
    assert.equal(parsed.destinationCity.value, 'Dallas');
    assert.equal(parsed.destinationState.value, 'TX');
    assert.equal(parsed.pickupDate.value, '2026-03-02');
    assert.equal(parsed.deliveryDate.value, '2026-03-04');
    assert.equal(parsed.loadedMiles.value, 918);
    assert.equal(parsed.linehaulCents.value, 228600);
    assert.equal(parsed.fscCents.value, 24786);
    assert.equal(parsed.accessorialsCents.value, 7500);
    assert.equal(parsed.bcoSharePercent.value, 65);
    assert.equal(parsed.bcoSharePercent.source, 'extracted');
    assert.equal(parsed.brokerOrAgent.value, 'Northwind Logistics');
    assert.equal(parsed.bcoGrossCents, 180876);
    assert.equal(parsed.rpm, 1.9703);
    assert.match(parsed.rawText, /FB-440218/);
});

test('reads alternate labels, a missing fuel surcharge, and a stated carrier percent', () => {
    const parsed = parseRateConfirmation(`
Load #: LS-10042
Shipper: Chicago, IL
Consignee: Denver, CO
Pick Up Date: 2026-01-15
Del Date: January 17, 2026
Total Miles: 1,004
Line Haul: $3,400
Carrier Percentage: 70
Agent: Sample Brokerage
`);

    assert.equal(parsed.loadNumber.value, 'LS-10042');
    assert.equal(parsed.originCity.value, 'Chicago');
    assert.equal(parsed.originState.value, 'IL');
    assert.equal(parsed.destinationCity.value, 'Denver');
    assert.equal(parsed.destinationState.value, 'CO');
    assert.equal(parsed.pickupDate.value, '2026-01-15');
    assert.equal(parsed.deliveryDate.value, '2026-01-17');
    assert.equal(parsed.loadedMiles.value, 1004);
    assert.equal(parsed.linehaulCents.value, 340000);
    assert.equal(parsed.fscCents.value, null);
    assert.equal(parsed.fscCents.source, 'missing');
    assert.equal(parsed.accessorialsCents.value, null);
    assert.equal(parsed.accessorialsCents.source, 'missing');
    assert.equal(parsed.bcoSharePercent.value, 70);
    assert.equal(parsed.bcoSharePercent.source, 'extracted');
    assert.equal(parsed.bcoGrossCents, 238000);
    assert.equal(parsed.rpm, 2.3705);
    assert.equal(parsed.brokerOrAgent.value, 'Sample Brokerage');
});

test('accepts FB# labels, a two-digit year, and defaults a missing BCO share to 65%', () => {
    const parsed = parseRateConfirmation(`
FB# 887766
From: Atlanta, GA
To: Miami, FL
PU Date: 12/01/26
Delivery Date: 12/02/26
Miles: 662
LH: $1,500.00
FSC: $180.00
Lumper: $50.00
`);

    assert.equal(parsed.loadNumber.value, '887766');
    assert.equal(parsed.originCity.value, 'Atlanta');
    assert.equal(parsed.destinationCity.value, 'Miami');
    assert.equal(parsed.pickupDate.value, '2026-12-01');
    assert.equal(parsed.deliveryDate.value, '2026-12-02');
    assert.equal(parsed.loadedMiles.value, 662);
    assert.equal(parsed.linehaulCents.value, 150000);
    assert.equal(parsed.fscCents.value, 18000);
    assert.equal(parsed.accessorialsCents.value, 5000);
    assert.equal(parsed.bcoSharePercent.value, 65);
    assert.equal(parsed.bcoSharePercent.source, 'defaulted');
    assert.equal(parsed.bcoGrossCents, 120500);
    assert.ok(parsed.warnings.some((warning) => warning.includes('65%')));
});

test('prefers Freight Bill over Load # and keeps separate city and state lines', () => {
    const parsed = parseRateConfirmation(`
Load #: IGNORE-1
Freight Bill Number: 100200300
Origin City: Salt Lake City
Origin State: UT
Destination City: St. Louis
Destination State: MO
Loaded Miles: 400
Linehaul Rate: $1,000.00
BCO %: 65
`);

    assert.equal(parsed.loadNumber.value, '100200300');
    assert.equal(parsed.originCity.value, 'Salt Lake City');
    assert.equal(parsed.originState.value, 'UT');
    assert.equal(parsed.destinationCity.value, 'St. Louis');
    assert.equal(parsed.destinationState.value, 'MO');
    assert.equal(parsed.bcoGrossCents, 65000);
    assert.equal(parsed.rpm, 1.625);
});

test('rounds half cents and RPM the same way as the database trigger', () => {
    const pay = computeBcoPay({
        linehaulCents: 1,
        fscCents: null,
        accessorialsCents: 64,
        bcoSharePercent: 50,
        loadedMiles: 3,
    });
    assert.equal(pay.bcoGrossCents, 65);
    assert.equal(pay.rpm, 0.2167);

    const parsed = parseRateConfirmation(`
Freight Bill: FB-ROUND
Origin: Austin, TX
Destination: Houston, TX
Loaded Miles: 3
Linehaul: $0.01
Accessorials: $0.64
BCO Share: 50%
`);
    assert.equal(parsed.bcoGrossCents, 65);
    assert.equal(parsed.rpm, 0.2167);
});

test('treats a fractional share without a percent sign as a fraction', () => {
    const parsed = parseRateConfirmation(`
FB# FB-FRAC
Origin: Boise, ID
Destination: Reno, NV
Loaded Miles: 100
Linehaul: $200.00
Carrier Share: 0.65
`);
    assert.equal(parsed.bcoSharePercent.value, 65);
    assert.equal(parsed.bcoGrossCents, 13000);
    assert.equal(parsed.rpm, 1.3);
});

test('empty, whitespace, and malformed text leave the money fields for review', () => {
    for (const input of ['', '   \n\t', 'this is not a rate confirmation', 'Linehaul: $abc\nPickup Date: 13/40/2026\nLoaded Miles: lots']) {
        const parsed = parseRateConfirmation(input);
        assert.equal(parsed.loadNumber.value, null);
        assert.equal(parsed.loadNumber.source, 'missing');
        assert.equal(parsed.linehaulCents.value, null);
        assert.equal(parsed.bcoSharePercent.value, 65);
        assert.equal(parsed.bcoSharePercent.source, 'defaulted');
        assert.equal(parsed.bcoGrossCents, null);
        assert.equal(parsed.rpm, null);
        assert.equal(parsed.rawText, input);
        assert.ok(parsed.warnings.length > 0);
    }
});

test('does not treat Loaded Miles as a load number', () => {
    const parsed = parseRateConfirmation('Loaded Miles: 918\nLinehaul: $100.00');
    assert.equal(parsed.loadNumber.value, null);
    assert.equal(parsed.loadedMiles.value, 918);
    assert.equal(parsed.linehaulCents.value, 10000);
});
