import assert from 'node:assert/strict';
import { test } from 'node:test';
import { computeBcoPay, extractAgencyCode, formatRpm, parseRateConfirmation } from '../lib/ratecon-parser';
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

const BCO_MULTI_NEWLINE = `BCO Load Detail
Freight Bill # 8800123
Agency Name: Redwood Synthetic Agency Contact Name: Desk One
Stop # 1 Pickup
City ST Zip Frost Harbor, MN 55311
Appointment Time 04/10/2026 08:00
Stop # 2 Pickup
City ST Zip Willow Bend, IA 52401
Appointment Time 04/11/2026 06:30
Stop # 3 Drop
City ST Zip Lakeview Vale, NV 89010
Appointment 04/13/2026 14:00
Total Distance: 1,118 Miles
Capacity Line Haul
Description Charge
Total Line Haul $4,250.00
Capacity Accessorials
Description Charge
Fuel Surcharge (Miles) $610.00
Stop Of $50.00
Stop Of $75.00
Stop Of $100.00
Vendor Charges
Total Price $4,985.00
`;

const BCO_MULTI_FLAT = BCO_MULTI_NEWLINE.replace(/\n/g, ' ');

const BCO_SINGLE_NEWLINE = `BCO Load Detail
Freight Bill # 7700456
Load # EL10023456
Agency Name: Horizon Test Logistics
Stop # 1 Pickup
City ST Zip Ironwood Falls, MT 59101
Appointment Time - Appointment #
Target Time 05/02/2026 09:00
Stop # 1 Drop
City ST Zip Sandstone Bluff, AZ 85201
Appointment -
Target 05/04/2026 16:00
Total Distance: 812 Miles
Capacity Line Haul
Description Charge
Line Haul $4.00 Per Mile 812.0 $3,248.00
Capacity Accessorials
Description Charge
Fuel Surcharge $275.25
Loading $100.00
`;

const BCO_SINGLE_FLAT = BCO_SINGLE_NEWLINE.replace(/\n/g, ' ');

const CUSTOMER_AGREEMENT_NEWLINE = `Customer Rate Confirmation Agreement
Load Number: 99001122
Agency Information
Name: Pinnacle Demo Brokerage Address: 100 Sample Way
Load Origin Load Destination
City, State ZIP: NORTHGATE COMMONS, KS 66001 City, State ZIP: MARIGOLD SPRINGS, OR 97001
Pickup Date/Time: 06/01/2026 07:00 Dropoff Date/Time 06/03/2026 15:00
Total Miles: 1,556
Accessorials
Description Quantity Revenue
FUEL SURCHARGE 1556.0 $388.90
Rate Summary
Invoice Line Haul Invoice Accessorial Total Revenue
$5,120.00 $388.90 $5,508.90
FREIGHT BILL NUMBER: 88007766
`;

const CUSTOMER_AGREEMENT_FLAT = CUSTOMER_AGREEMENT_NEWLINE.replace(/\n/g, ' ');

function assertBcoMulti(parsed: ReturnType<typeof parseRateConfirmation>) {
    assert.equal(parsed.loadNumber.value, '8800123');
    assert.equal(parsed.originCity.value, 'Frost Harbor');
    assert.equal(parsed.originState.value, 'MN');
    assert.equal(parsed.destinationCity.value, 'Lakeview Vale');
    assert.equal(parsed.destinationState.value, 'NV');
    assert.equal(parsed.pickupDate.value, '2026-04-10');
    assert.equal(parsed.deliveryDate.value, '2026-04-13');
    assert.equal(parsed.loadedMiles.value, 1118);
    assert.equal(parsed.linehaulCents.value, 425000);
    assert.equal(parsed.fscCents.value, 61000);
    assert.equal(parsed.accessorialsCents.value, 22500);
    assert.equal(parsed.accessorialsCents.source, 'extracted');
    assert.equal(parsed.bcoSharePercent.value, 65);
    assert.equal(parsed.bcoSharePercent.source, 'defaulted');
    assert.equal(parsed.brokerOrAgent.value, 'Redwood Synthetic Agency');
    assert.equal(parsed.agentCode.value, null);
    assert.equal(parsed.stopCount, 3);
    assert.equal(parsed.pickupAt.value, '2026-04-10T08:00:00');
    assert.equal(parsed.deliveryAt.value, '2026-04-13T14:00:00');
}

function assertBcoSingle(parsed: ReturnType<typeof parseRateConfirmation>) {
    assert.equal(parsed.loadNumber.value, '7700456');
    assert.equal(parsed.originCity.value, 'Ironwood Falls');
    assert.equal(parsed.originState.value, 'MT');
    assert.equal(parsed.destinationCity.value, 'Sandstone Bluff');
    assert.equal(parsed.destinationState.value, 'AZ');
    assert.equal(parsed.pickupDate.value, '2026-05-02');
    assert.equal(parsed.deliveryDate.value, '2026-05-04');
    assert.equal(parsed.loadedMiles.value, 812);
    assert.equal(parsed.linehaulCents.value, 324800);
    assert.equal(parsed.fscCents.value, 27525);
    assert.equal(parsed.accessorialsCents.value, 10000);
    assert.equal(parsed.brokerOrAgent.value, 'Horizon Test Logistics');
    assert.equal(parsed.stopCount, 2);
    assert.equal(parsed.pickupAt.value, '2026-05-02T09:00:00');
    assert.equal(parsed.deliveryAt.value, '2026-05-04T16:00:00');
}

function assertCustomerAgreement(parsed: ReturnType<typeof parseRateConfirmation>) {
    assert.equal(parsed.loadNumber.value, '88007766');
    assert.equal(parsed.originCity.value, 'Northgate Commons');
    assert.equal(parsed.originState.value, 'KS');
    assert.equal(parsed.destinationCity.value, 'Marigold Springs');
    assert.equal(parsed.destinationState.value, 'OR');
    assert.equal(parsed.pickupDate.value, '2026-06-01');
    assert.equal(parsed.deliveryDate.value, '2026-06-03');
    assert.equal(parsed.loadedMiles.value, 1556);
    assert.equal(parsed.linehaulCents.value, 512000);
    assert.equal(parsed.fscCents.value, 38890);
    assert.equal(parsed.accessorialsCents.value, 0);
    assert.equal(parsed.accessorialsCents.source, 'extracted');
    assert.equal(parsed.brokerOrAgent.value, 'Pinnacle Demo Brokerage');
    assert.equal(parsed.stopCount, 2);
    assert.equal(parsed.pickupAt.value, '2026-06-01T07:00:00');
    assert.equal(parsed.deliveryAt.value, '2026-06-03T15:00:00');
}

test('parses Landstar BCO Load Detail multi-stop with newline-separated text', () => {
    assertBcoMulti(parseRateConfirmation(BCO_MULTI_NEWLINE));
});

test('parses Landstar BCO Load Detail multi-stop with space-flattened text', () => {
    assertBcoMulti(parseRateConfirmation(BCO_MULTI_FLAT));
});

test('parses Landstar BCO Load Detail single-stop with target date fallback in both text shapes', () => {
    assertBcoSingle(parseRateConfirmation(BCO_SINGLE_NEWLINE));
    assertBcoSingle(parseRateConfirmation(BCO_SINGLE_FLAT));
});

test('shows RPM at two decimals with a spaced unit and keeps the dollar-per-mile math', () => {
    assert.equal(formatRpm(null), '—');
    assert.equal(formatRpm(3.0649), '$3.06 / mi');
    assert.equal(formatRpm(1.9703), '$1.97 / mi');
    assert.equal(formatRpm(2.75), '$2.75 / mi');

    const pay = computeBcoPay({
        linehaulCents: 282335,
        fscCents: null,
        accessorialsCents: null,
        bcoSharePercent: 100,
        loadedMiles: 100,
    });
    assert.equal(pay.bcoGrossCents, 282335);
    assert.equal(pay.rpm, 28.2335);
    assert.equal(formatRpm(pay.rpm), '$28.23 / mi');
});

test('reads a 3-letter Landstar agency code without treating an agency name as a code', () => {
    assert.equal(extractAgencyCode('Agency Code: kch\nAgency Name: Redwood Synthetic Agency', 'Redwood Synthetic Agency'), 'KCH');
    assert.equal(extractAgencyCode('Agent: SBL', 'SBL'), 'SBL');
    assert.equal(extractAgencyCode('Broker / Agent: BDR - Harbor Test Agency', 'BDR - Harbor Test Agency'), 'BDR');
    assert.equal(extractAgencyCode('Broker / Agent: Northwind Logistics', 'Northwind Logistics'), null);
    assert.equal(extractAgencyCode(null, 'B-Line Logistics LLC - LTL'), 'LTL');
    assert.equal(extractAgencyCode(null, 'Taylor Shipping Solutions LLC - ALA'), 'ALA');
    assert.equal(
        extractAgencyCode(
            'Posting Code: AUH\nAgency Name: Taylor Shipping Solutions LLC - ALA',
            'Taylor Shipping Solutions LLC - ALA',
        ),
        'AUH',
    );

    const parsed = parseRateConfirmation(`
Freight Bill: FB-900100
Agency Code: SBL
Broker / Agent: SBL - Harbor Test Agency
Origin: Jacksonville, FL
Destination: Dallas, TX
Pickup Date: 03/02/2026 08:15
Delivery Date: 03/04/2026 15:45
Loaded Miles: 400
Linehaul: $1,000.00
BCO Share: 65%
`);
    assert.equal(parsed.agentCode.value, 'SBL');
    assert.equal(parsed.agentCode.source, 'extracted');
    assert.equal(parsed.brokerOrAgent.value, 'SBL - Harbor Test Agency');
    assert.equal(parsed.pickupAt.value, '2026-03-02T08:15:00');
    assert.equal(parsed.deliveryAt.value, '2026-03-04T15:45:00');
    assert.equal(parsed.stopCount, 2);

    const bcoTrailingAgency = parseRateConfirmation(`
BCO Load Detail
Freight Bill # 8800999
Posting Code: AUH
Agency Name: Taylor Shipping Solutions LLC - ALA
Stop # 1 Pickup
City ST Zip Austin, TX 78701
Appointment Time 06/10/2026 08:00
Stop # 1 Drop
City ST Zip Dallas, TX 75201
Appointment Time 06/11/2026 17:00
Total Distance: 200 Miles
Capacity Line Haul
Description Charge
Total Line Haul $1,000.00
`);
    assert.equal(bcoTrailingAgency.brokerOrAgent.value, 'Taylor Shipping Solutions LLC - ALA');
    assert.equal(bcoTrailingAgency.agentCode.value, 'AUH');
    assert.equal(bcoTrailingAgency.agentCode.source, 'extracted');
});

test('parses Landstar Customer Rate Confirmation Agreement without double-counting fuel in accessorials', () => {
    assertCustomerAgreement(parseRateConfirmation(CUSTOMER_AGREEMENT_NEWLINE));
    assertCustomerAgreement(parseRateConfirmation(CUSTOMER_AGREEMENT_FLAT));
});

/** JQL load 6617891 — flat Total Miles without thousands comma must not truncate to three digits. */
const JQL_6617891_SNIPPET = `Customer Rate Confirmation Agreement
Load Number: 6617891
Agency Information
Name: Demo Agency
Load Origin Load Destination
City, State ZIP: Columbus, OH 43215 City, State ZIP: Los Angeles, CA 90001
Pickup Date/Time: 01/10/2026 08:00 Dropoff Date/Time 01/12/2026 18:00
Commodities
Pcs Description Dimensions Cargo Value HighRisk Rate Line Haul Miles Weight Rate Type
85 ELECTRONICS $100,000.00 No $6,318.00 $6,318.00 1942 187 Flat
JIT: COD on Commodity: Total Miles: 1942
Accessorials
Rate Summary
Invoice Line Haul Invoice Accessorial Total Revenue
$6,318.00 $0.00 $6,318.00
FREIGHT BILL NUMBER: 6617891
`;

test('JQL 6617891 pattern: four-digit Total Miles without comma (newline and flat text)', () => {
    const parsedNewline = parseRateConfirmation(JQL_6617891_SNIPPET);
    assert.equal(parsedNewline.loadNumber.value, '6617891');
    assert.equal(parsedNewline.loadedMiles.value, 1942);
    assert.equal(parsedNewline.loadedMiles.source, 'extracted');
    assert.equal(parsedNewline.linehaulCents.value, 631800);

    const parsedFlat = parseRateConfirmation(JQL_6617891_SNIPPET.replace(/\n/g, ' '));
    assert.equal(parsedFlat.loadedMiles.value, 1942);
});

test('Landstar BCO Total Distance accepts four-plus digit miles without comma', () => {
    const bco1942 = parseRateConfirmation(`
BCO Load Detail
Freight Bill # 6617891
Agency Name: Demo Agency
Stop # 1 Pickup
City ST Zip Columbus, OH 43215
Appointment Time 01/10/2026 08:00
Stop # 1 Drop
City ST Zip Los Angeles, CA 90001
Appointment Time 01/12/2026 18:00
Total Distance: 1942 Miles
Capacity Line Haul
Description Charge
Total Line Haul $6,318.00
`);
    assert.equal(bco1942.loadedMiles.value, 1942);

    const bcoFlat = parseRateConfirmation(bco1942.rawText.replace(/\n/g, ' '));
    assert.equal(bcoFlat.loadedMiles.value, 1942);
});

test('comma-formatted and decimal loaded miles parse without truncation', () => {
    const commaCustomer = parseRateConfirmation(CUSTOMER_AGREEMENT_NEWLINE.replace('Total Miles: 1,556', 'Total Miles: 1,942'));
    assert.equal(commaCustomer.loadedMiles.value, 1942);

    const commaFlat = parseRateConfirmation(
        CUSTOMER_AGREEMENT_FLAT.replace('Total Miles: 1,556', 'Total Miles: 1,942'),
    );
    assert.equal(commaFlat.loadedMiles.value, 1942);

    const genericLoaded = parseRateConfirmation(`
Freight Bill: FB-MILES
Origin: Dallas, TX
Destination: Phoenix, AZ
Loaded Miles: 2,345
Linehaul: $1,000.00
BCO Share: 65%
`);
    assert.equal(genericLoaded.loadedMiles.value, 2345);

    const decimalMiles = parseRateConfirmation(`
Freight Bill: FB-DEC
Origin: Austin, TX
Destination: Denver, CO
Total Miles: 2,450.5
Linehaul: $1,000.00
`);
    assert.equal(decimalMiles.loadedMiles.value, 2450.5);
});
