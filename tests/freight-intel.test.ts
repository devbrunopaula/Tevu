import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { CalculatorScreen } from '../components/freight-intel/calculator-screen';
import { InOutScreen } from '../components/freight-intel/in-out-screen';
import { MarketScreen } from '../components/freight-intel/market-screen';
import { handleCalculateFreightIntel, handleGetFreightIntelInOut, handleGetFreightIntelMarket } from '../lib/api/v1/freight-intel-handlers';
import { generateApiKey, newId } from '../lib/api/v1/keys';
import { MemoryApiStore } from '../lib/api/v1/memory-store';
import { openApiDocument } from '../lib/api/v1/openapi';
import { buildApiStatusPayload } from '../lib/api/v1/status';
import type { ApiKeyRecord, ApiScope } from '../lib/api/v1/types';
import { canAccessPath } from '../lib/auth/access';
import { CALCULATOR_SAMPLE_GOOD, CALCULATOR_SAMPLE_PASS, calculateLoad, ratesFromCostProfile } from '../lib/freight-intel/calculator';
import { resolveUsZip } from '../lib/freight-intel/location-resolve';
import { buildFreightRoute } from '../lib/freight-intel/routing';
import { autoTripDays, calculateHos } from '../lib/freight-intel/hos';
import { lastDeliveredDropoff } from '../lib/freight-intel/deadhead-from';
import { filledScanFields, mergeScanResults, resolveScanTripDays } from '../lib/freight-intel/scan-merge';
import { parseLoadBoardText, scanLoadScreenshots } from '../lib/freight-intel/scan';
import { attributeExitDeadhead, buildInOutSnapshot } from '../lib/freight-intel/in-out';
import { buildMarketSnapshot } from '../lib/freight-intel/market';
import type { FreightIntelLoad } from '../lib/freight-intel/types';

const tenantA = '00000000-0000-4000-8000-0000000000c1';
const tenantB = '00000000-0000-4000-8000-0000000000c2';
const now = new Date('2026-12-24T15:00:00.000Z');

const FIGMA_RATES = ratesFromCostProfile({
    breakEvenPerMile: 1.85,
    fuelPricePerGallon: 3.926,
    fuelMpg: 6.5,
    targetRatePerMile: 2.4,
});

function intelLoad(partial: Partial<FreightIntelLoad> & Pick<FreightIntelLoad, 'id' | 'tenantId'>): FreightIntelLoad {
    return {
        status: 'delivered',
        originCity: 'Miami',
        originState: 'FL',
        destinationCity: 'Jacksonville',
        destinationState: 'FL',
        pickupDate: '2026-12-01',
        deliveryDate: '2026-12-02',
        loadedMiles: 340,
        deadheadMiles: 20,
        linehaulCents: 120000,
        fscCents: 0,
        accessorialsCents: 0,
        bcoGrossCents: 120000,
        rpm: 3.53,
        equipmentType: 'Dry Van',
        brokerOrAgent: 'UNR',
        agentCode: 'UNR',
        driverName: 'Solo',
        createdAt: '2026-12-01T12:00:00.000Z',
        ...partial,
    };
}

test('calculator math matches the approved Load Calculator samples and verdicts', () => {
    const pass = calculateLoad(CALCULATOR_SAMPLE_PASS, FIGMA_RATES, { bailOut: 38, exitDh: 110 });
    assert.equal(pass.boardRpm, 2.09);
    assert.equal(pass.trueRpm, 1.59);
    assert.equal(pass.totalCost, 2658);
    assert.equal(pass.netProfit, -368);
    assert.equal(pass.verdict, 'pass');
    assert.match(pass.badge, /PASS/);
    assert.match(pass.whyBody, /Kansas exit is a 38% bail-out/);

    const good = calculateLoad(CALCULATOR_SAMPLE_GOOD, FIGMA_RATES, { bailOut: 12, exitDh: 40 });
    assert.equal(good.trueRpm, 3.9);
    assert.equal(good.totalCost, 925);
    assert.equal(good.netProfit, 1025);
    assert.equal(good.verdict, 'good');
    assert.match(good.badge, /GOOD LOAD/);

    const borderline = calculateLoad(
        { pickup: 'Atlanta, GA', dropoff: 'Charlotte, NC', offer: 520, loadedMiles: 245, deadheadMiles: 20, tripDays: 1 },
        FIGMA_RATES,
        { bailOut: 21, exitDh: 60 },
    );
    assert.equal(borderline.verdict, 'borderline');
    assert.match(borderline.badge, /BORDERLINE/);
});

test('HOS trip duration uses 650 miles per 11-hour shift and solo minimum days', () => {
    const short = calculateHos(650, 1);
    assert.equal(short.milesPerShift, 650);
    assert.equal(short.shifts, 1);
    assert.equal(short.driveHours, 11);
    assert.equal(short.resets10h, 0);
    assert.equal(short.minDaysSolo, 0.5);
    assert.equal(short.feasibleSolo, true);

    const twoShifts = calculateHos(1300, 1.5);
    assert.equal(twoShifts.shifts, 2);
    assert.equal(twoShifts.driveHours, 22);
    assert.equal(twoShifts.resets10h, 1);
    assert.equal(twoShifts.minDaysSolo, 1.5);
    assert.equal(twoShifts.feasibleSolo, true);

    const withDeadhead = calculateHos(1098 + 339, 3.5);
    assert.equal(withDeadhead.shifts, 2.2);
    assert.equal(withDeadhead.driveHours, 24.3);
    assert.equal(withDeadhead.resets10h, 2);
    assert.equal(withDeadhead.minDaysSolo, 2);
    assert.equal(withDeadhead.feasibleSolo, true);

    const tight = calculateLoad(
        { pickup: 'Pooler, GA', dropoff: 'Topeka, KS', offer: 2290, loadedMiles: 1098, deadheadMiles: 339, tripDays: 1.5 },
        FIGMA_RATES,
        { bailOut: 38, exitDh: 110 },
    );
    assert.equal(tight.hos.minDaysSolo, 2);
    assert.equal(tight.hos.feasibleSolo, false);
    assert.match(tight.whyBody, /Solo HOS needs at least 2\.0 days/);

    assert.equal(autoTripDays(1437, { manual: false, scanned: false }), 2);
    assert.equal(autoTripDays(1437, { manual: true, scanned: false }), null);
    assert.equal(autoTripDays(1437, { manual: false, scanned: true }), null);

    const calcSource = readFileSync(path.join(process.cwd(), 'components/freight-intel/calculator-screen.tsx'), 'utf8');
    assert.match(calcSource, /Auto HOS/);
    assert.match(calcSource, /Solo HOS OK/);
    assert.match(calcSource, /Tight \/ Team needed/);
    assert.match(calcSource, /Needs ≥ \$\{result\.hos\.minDaysSolo\.toFixed\(1\)\} days solo @ 650 mi\/shift/);
    assert.match(calcSource, /formatHosSummary\(result\.hos\)/);
    assert.match(calcSource, /Edit Load/);
    assert.match(calcSource, /New Load/);
    assert.match(calcSource, /Calculate Load/);
    assert.match(calcSource, /setStep\('result'\)/);
    assert.match(calcSource, /setStep\('start'\)/);
    const openApi = readFileSync(path.join(process.cwd(), 'lib/api/v1/openapi-components.ts'), 'utf8');
    assert.match(openApi, /feasibleSolo/);
    assert.match(openApi, /milesPerShift/);
});

test('Dillon SC to Defuniak Springs FL keeps HOS trip days and a good verdict', () => {
    const totalMiles = 549 + 497;
    const hos = calculateHos(totalMiles, 1.5);
    assert.equal(hos.shifts, 1.6);
    assert.equal(hos.minDaysSolo, 1.5);
    assert.equal(autoTripDays(totalMiles, { manual: false, scanned: false }), 1.5);

    const windows = {
        tripDays: 3,
        loadedMiles: 549,
        deadheadMiles: 497,
        pickupEarliest: '1/8/27 9:00 AM',
        pickupLatest: '1/10/27 2:00 PM',
        dropoffEarliest: '1/11/27 8:00 AM',
        dropoffLatest: '1/11/27 1:00 PM',
    };
    assert.equal(resolveScanTripDays(windows), null);
    const merged = mergeScanResults([
        {
            pickup: 'Dillon, SC',
            dropoff: 'Defuniak Sprs, FL',
            offer: 3285,
            loadedMiles: 549,
            deadheadMiles: 497,
            tripDays: 3,
            pickupEarliest: '1/8/27 9:00 AM',
            pickupLatest: '1/10/27 2:00 PM',
            dropoffEarliest: '1/11/27 8:00 AM',
            dropoffLatest: '1/11/27 1:00 PM',
            confidence: 'high',
        },
    ]);
    assert.equal(merged.tripDays, null);

    const parsed = parseLoadBoardText(
        'Pickup: Dillon, SC\nDrop-off: Defuniak Sprs, FL\nOffer: $3285\nLoaded miles: 549\nDeadhead: 497\nTrip days: 3\nPickup window: 1/8/27 9:00 AM – 1/10/27 2:00 PM\nDrop-off window: 1/11/27 8:00 AM – 1/11/27 1:00 PM',
    );
    assert.equal(parsed.pickupLatest, '1/10/27 2:00 PM');
    assert.equal(parsed.dropoffEarliest, '1/11/27 8:00 AM');
    assert.equal(parsed.tripDays, null);

    const held = resolveScanTripDays({
        ...windows,
        dropoffEarliest: '1/14/27 8:00 AM',
    });
    assert.ok((held ?? 0) > 1.5);

    const rates = ratesFromCostProfile({
        breakEvenPerMile: 1.22,
        fuelPricePerGallon: 3.65,
        fuelMpg: 6.5,
        targetRatePerMile: 1.53,
    });
    const live = calculateLoad(
        { pickup: 'Dillon, SC', dropoff: 'Defuniak Sprs, FL', offer: 3285, loadedMiles: 549, deadheadMiles: 497, tripDays: 1.5 },
        rates,
        { bailOut: 100, exitDh: 285 },
    );
    assert.equal(live.trueRpm, 3.14);
    assert.equal(live.netProfit, 2009);
    assert.equal(live.hos.shifts, 1.6);
    assert.equal(live.tripDays, 1.5);
    assert.equal(live.verdict, 'good');
    assert.match(live.badge, /GOOD LOAD/);
    assert.equal(live.destExitPercent, 100);
    assert.equal(live.destExitDeadhead, 285);

    const exitEaten = calculateLoad(
        { pickup: 'Dillon, SC', dropoff: 'Defuniak Sprs, FL', offer: 400, loadedMiles: 200, deadheadMiles: 20, tripDays: 1 },
        rates,
        { bailOut: 100, exitDh: 285 },
    );
    assert.ok(exitEaten.netProfit > 0);
    assert.equal(exitEaten.verdict, 'borderline');

    const scanSource = readFileSync(path.join(process.cwd(), 'lib/freight-intel/scan.ts'), 'utf8');
    assert.match(scanSource, /tripDays must always be null/);
    assert.match(scanSource, /pickupLatest/);
});

test('US ZIP codes resolve to city, state, and coordinates', async () => {
    const port = await resolveUsZip('34986');
    assert.equal(port?.state, 'FL');
    assert.match(port!.label, /Port Saint Lucie/i);
    assert.ok(port!.lat > 27 && port!.lng < -80);

    const dillon = await resolveUsZip('29536');
    assert.equal(dillon?.state, 'SC');
    assert.match(dillon!.city, /Dillon/i);

    const defuniak = await resolveUsZip('32433');
    assert.equal(defuniak?.state, 'FL');
    assert.match(defuniak!.label, /DeFuniak/i);

    const flDrop = calculateLoad(
        { pickup: 'Dillon, SC', dropoff: '32433', offer: 500, loadedMiles: 200, deadheadMiles: 0, tripDays: 1 },
        FIGMA_RATES,
        undefined,
        { dropoffState: 'FL' },
    );
    assert.equal(flDrop.dropoffState, 'FL');
});

test('ZIP deadhead origin to ZIP pickup auto-calculates deadhead miles', async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async (input) => {
        const url = String(input);
        if (url.includes('router.project-osrm.org')) {
            return new Response(
                JSON.stringify({
                    routes: [{ geometry: { coordinates: [[-80.3928, 27.2939], [-79.3712, 34.4165]] } }],
                }),
                { status: 200 },
            );
        }
        if (typeof originalFetch === 'function') {
            return originalFetch(input);
        }
        throw new Error(`unexpected fetch ${url}`);
    };
    try {
        const route = await buildFreightRoute({ pickup: '29536', deadheadFrom: '34986' });
        assert.ok(route);
        assert.ok(route!.deadheadMiles > 400);
        assert.equal(route!.pickup.state, 'SC');
        assert.equal(route!.deadheadFrom?.state, 'FL');
    } finally {
        globalThis.fetch = originalFetch;
    }
});

test('last delivered drop-off becomes the calculator deadhead origin', () => {
    const loads = [
        intelLoad({
            id: 'older',
            tenantId: tenantA,
            status: 'delivered',
            destinationCity: 'Jacksonville',
            destinationState: 'FL',
            deliveryDate: '2026-12-02',
        }),
        intelLoad({
            id: 'booked',
            tenantId: tenantA,
            status: 'booked',
            destinationCity: 'Dallas',
            destinationState: 'TX',
            deliveryDate: '2026-12-20',
        }),
        intelLoad({
            id: 'latest',
            tenantId: tenantA,
            status: 'settled',
            destinationCity: 'Savannah',
            destinationState: 'GA',
            deliveryDate: '2026-12-19',
        }),
    ];
    assert.equal(lastDeliveredDropoff(loads), 'Savannah, GA');
    assert.equal(lastDeliveredDropoff([]), null);
    const routeSource = readFileSync(path.join(process.cwd(), 'lib/freight-intel/routing.ts'), 'utf8');
    assert.match(routeSource, /deadheadFrom/);
    assert.doesNotMatch(routeSource, /Jacksonville, FL/);
});

test('Load 13627277 two-screenshot merge keeps Auto HOS trip days instead of summary guess', () => {
    const summaryShot = {
        pickup: 'Dillon, SC',
        dropoff: 'Defuniak Sprs, FL',
        offer: 3285,
        loadedMiles: 549,
        deadheadMiles: 497,
        tripDays: 3.5,
        pickupEarliest: '1/8/27 9:00 AM',
        pickupLatest: '1/8/27 9:00 AM',
        dropoffEarliest: '1/11/27 1:00 PM',
        dropoffLatest: '1/11/27 1:00 PM',
        confidence: 'medium' as const,
    };
    const scheduleShot = {
        pickupEarliest: '1/8/27 9:00 AM',
        pickupLatest: '1/10/27 2:00 PM',
        dropoffEarliest: '1/11/27 8:00 AM',
        dropoffLatest: '1/11/27 1:00 PM',
        confidence: 'high' as const,
    };
    const merged = mergeScanResults([summaryShot, scheduleShot]);
    assert.equal(merged.pickupLatest, '1/10/27 2:00 PM');
    assert.equal(merged.dropoffEarliest, '1/11/27 8:00 AM');
    assert.equal(merged.tripDays, null);
    const totalMiles = (merged.loadedMiles ?? 0) + (merged.deadheadMiles ?? 0);
    assert.equal(autoTripDays(totalMiles, { manual: false, scanned: false }), 1.5);
    assert.equal(calculateHos(totalMiles).minDaysSolo, 1.5);
    assert.deepEqual(filledScanFields(merged), ['pickup', 'dropoff', 'offer', 'loadedMiles', 'deadheadMiles']);
});

test('multi-screenshot scan merges fields without overwriting earlier values', async () => {
    const first = parseLoadBoardText('Pickup: Pooler, GA\nDrop-off: Topeka, KS\nOffer: $2290\nLoaded miles: 1098');
    const second = parseLoadBoardText('Pickup: Savannah, GA\nTrip days: 3.5\nDeadhead: 35');
    const third = parseLoadBoardText('Agency: UNR\nWeight: 42000 lbs');
    const merged = mergeScanResults([first, second, third]);
    assert.equal(merged.pickup, 'Pooler, GA');
    assert.equal(merged.dropoff, 'Topeka, KS');
    assert.equal(merged.offer, 2290);
    assert.equal(merged.loadedMiles, 1098);
    assert.equal(merged.deadheadMiles, 35);
    assert.equal(merged.tripDays, null);
    assert.equal(merged.agency, 'UNR');
    assert.equal(merged.weightLbs, 42000);
    assert.deepEqual(filledScanFields(merged), ['pickup', 'dropoff', 'offer', 'loadedMiles', 'deadheadMiles', 'agency', 'weightLbs']);

    const laterOffer = mergeScanResults([
        { pickup: 'Pooler, GA', offer: 2290, confidence: 'high' },
        { pickup: 'Savannah, GA', offer: 1800, tripDays: 2, confidence: 'medium' },
    ]);
    assert.equal(laterOffer.pickup, 'Pooler, GA');
    assert.equal(laterOffer.offer, 2290);
    assert.equal(laterOffer.tripDays, null);

    const tooMany = await scanLoadScreenshots({
        images: Array.from({ length: 6 }, () => ({ imageBase64: 'aaaa', mimeType: 'image/png' })),
    });
    assert.equal(tooMany.ok, false);
    if (!tooMany.ok) assert.equal(tooMany.status, 400);

    const previousKey = process.env.GEMINI_API_KEY;
    process.env.GEMINI_API_KEY = 'test-gemini-key';
    const payloads = [
        { pickup: 'Pooler, GA', dropoff: 'Topeka, KS', offer: 2290, loadedMiles: 1098, deadheadMiles: null, tripDays: null, agency: null, weightLbs: null, confidence: 'high' },
        { pickup: 'Savannah, GA', dropoff: null, offer: 1800, loadedMiles: null, deadheadMiles: 35, tripDays: 3.5, agency: null, weightLbs: 42000, confidence: 'medium' },
        { pickup: null, dropoff: null, offer: null, loadedMiles: null, deadheadMiles: null, tripDays: null, agency: 'UNR', weightLbs: null, confidence: 'medium' },
    ];
    let scanCalls = 0;
    try {
        const scanned = await scanLoadScreenshots({
            images: payloads.map(() => ({ imageBase64: 'aaaa', mimeType: 'image/png' })),
            fetchFn: async () => {
                const payload = payloads[scanCalls] ?? payloads[0];
                scanCalls += 1;
                return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(payload) }] } }] }), { status: 200 });
            },
        });
        assert.equal(scanned.ok, true);
        if (scanned.ok) {
            assert.equal(scanned.result.pickup, 'Pooler, GA');
            assert.equal(scanned.result.offer, 2290);
            assert.equal(scanned.result.tripDays, null);
            assert.equal(scanned.result.agency, 'UNR');
            assert.equal(scanned.result.weightLbs, 42000);
            assert.equal(scanned.screenshots.length, 3);
        }
    } finally {
        if (previousKey == null) delete process.env.GEMINI_API_KEY;
        else process.env.GEMINI_API_KEY = previousKey;
    }

    const routeSource = readFileSync(path.join(process.cwd(), 'app/api/freight-intel/scan-screenshot/route.ts'), 'utf8');
    assert.match(routeSource, /images/);
    assert.match(routeSource, /scanLoadScreenshots/);
    const uploader = readFileSync(path.join(process.cwd(), 'components/freight-intel/screenshot-uploader.tsx'), 'utf8');
    assert.match(uploader, /multiple/);
    assert.match(uploader, /Add screenshots/);
    assert.match(uploader, /Upload Load Screenshots \(1–5\)/);
    assert.match(uploader, /Queued/);
    assert.match(uploader, /Uploading/);
    assert.match(uploader, /Scanning/);
    assert.match(uploader, /Done/);
    assert.match(uploader, /Failed/);
    assert.match(uploader, /Retry/);
    assert.match(uploader, /Reading screenshot/);
    assert.match(uploader, /Combining load details/);
    assert.doesNotMatch(uploader, /style=\{\{/);
});

test('FL drop charges exit deadhead to Florida when the next pickup is in Georgia', () => {
    const loads = [
        intelLoad({
            id: 'fl-drop',
            tenantId: tenantA,
            originCity: 'Savannah',
            originState: 'GA',
            destinationCity: 'Jacksonville',
            destinationState: 'FL',
            pickupDate: '2026-12-01',
            deliveryDate: '2026-12-02',
            loadedMiles: 140,
            deadheadMiles: 18,
            bcoGrossCents: 72000,
            rpm: 5.14,
        }),
        intelLoad({
            id: 'ga-pickup',
            tenantId: tenantA,
            originCity: 'Savannah',
            originState: 'GA',
            destinationCity: 'Atlanta',
            destinationState: 'GA',
            pickupDate: '2026-12-04',
            deliveryDate: '2026-12-05',
            loadedMiles: 250,
            deadheadMiles: 285,
            bcoGrossCents: 90000,
            rpm: 3.6,
        }),
    ];
    const attributed = attributeExitDeadhead(loads);
    assert.equal(attributed.length, 1);
    assert.equal(attributed[0]?.dropState, 'FL');
    assert.equal(attributed[0]?.pickupState, 'GA');
    assert.equal(attributed[0]?.deadheadMiles, 285);
    assert.equal(attributed[0]?.bailOut, true);

    const snapshot = buildInOutSnapshot({ companyName: 'North Freight', loads, selectedState: 'FL' });
    const florida = snapshot.states.find((row) => row.code === 'FL');
    const georgia = snapshot.states.find((row) => row.code === 'GA');
    assert.equal(florida?.avgExitDeadhead, 285);
    assert.ok((florida?.bailOutRate ?? 0) >= 100);
    assert.equal(georgia?.exitDeadheadMiles ?? 0, 0);
    assert.ok((florida?.trueInboundRpm ?? 99) < (florida?.paperInboundRpm ?? 0));

    const emptyDeepLink = buildInOutSnapshot({ companyName: 'North Freight', loads: [], selectedState: 'FL' });
    assert.equal(emptyDeepLink.selected?.code, 'FL');
});

test('freight intel screens render approved copy without banned branding or inline styles', () => {
    const loads = [intelLoad({ id: '1', tenantId: tenantA })];
    const calc = renderToStaticMarkup(
        createElement(CalculatorScreen, {
            rates: FIGMA_RATES,
            loads,
            inOutStates: [],
            initialDeadheadFrom: 'Savannah, GA',
        }),
    );
    assert.match(calc, /Load Calculator/);
    assert.match(calc, /Deadhead From/);
    assert.match(calc, /From last load/);
    assert.match(calc, /Savannah, GA/);
    assert.match(calc, /Last drop-off, city, or ZIP/);
    assert.doesNotMatch(calc, /Book This Load/);
    assert.match(calc, /Upload Load Screenshots \(1–5\)/);
    assert.match(calc, /Pick or drop load-board screenshots/);
    assert.match(calc, /or enter manually/);
    assert.match(calc, /Calculate Load/);
    assert.match(calc, /accept="image\/\*"/);
    assert.match(calc, /multiple/);
    assert.match(calc, /Offer \(\$\)/);
    assert.match(calc, /Deadhead Mi/);
    assert.match(calc, /CPM/);
    assert.match(calc, /placeholder="City, ST or ZIP"/);
    assert.match(calc, /placeholder="\$0"/);
    assert.doesNotMatch(calc, /READY TO CALCULATE/);
    assert.doesNotMatch(calc, /Enter pickup and drop-off to plot the route/);
    assert.doesNotMatch(calc, /Total Cost —/);
    assert.doesNotMatch(calc, /Edit Load|New Load/);
    assert.doesNotMatch(calc, /Pooler, GA|Topeka, KS/);
    assert.doesNotMatch(calc, /PASS — NOT WORTH BOOKING|GOOD LOAD — BOOK IT/);
    assert.doesNotMatch(calc, /Counter-Offer|counter-offer/);
    assert.doesNotMatch(calc, /Landstar|BCODash/);
    assert.doesNotMatch(calc, /style=\{\{/);

    const inout = renderToStaticMarkup(
        createElement(InOutScreen, {
            initial: buildInOutSnapshot({ companyName: 'North Freight', loads, selectedState: 'FL' }),
            loads,
            cpm: 1.85,
            targetRpm: 2.4,
        }),
    );
    assert.match(inout, /In &amp; Out States|In & Out States/);
    assert.match(inout, /Worth Entering/);
    assert.match(inout, /Should I Take This Load In\?/);
    assert.doesNotMatch(inout, /Landstar|BCODash/);

    const market = renderToStaticMarkup(
        createElement(MarketScreen, {
            initial: buildMarketSnapshot({ loads, equipment: 'Dry Van', selectedState: 'GA' }),
            loads,
            dieselByState: { GA: 3.49 },
        }),
    );
    assert.match(market, /Market Heat Map/);
    assert.match(market, /Dry Van/);
    assert.match(market, /Step Deck/);
    assert.match(market, /Hot states/);
    assert.match(market, /USDA AMS/);
    assert.doesNotMatch(market, /Landstar|BCODash/);
});

test('GET and POST /api/v1/freight-intel stay inside the API key company', async () => {
    const memory = new MemoryApiStore();
    memory.addCompany(tenantA, 'North Freight', 'fleet');
    memory.addCompany(tenantB, 'South Freight', 'enterprise');
    memory.freightIntelLoads.push(
        intelLoad({ id: 'a1', tenantId: tenantA, destinationState: 'FL' }),
        intelLoad({
            id: 'b1',
            tenantId: tenantB,
            originState: 'TX',
            destinationState: 'TX',
            originCity: 'Dallas',
            destinationCity: 'Houston',
            bcoGrossCents: 8800000,
        }),
    );

    async function addKey(tenantId: string, scopes: ApiScope[]) {
        const generated = generateApiKey();
        const record: ApiKeyRecord = {
            id: newId(),
            tenantId,
            name: 'Intel',
            keyPrefix: generated.keyPrefix,
            keyHash: generated.keyHash,
            scopes,
            expiresAt: null,
            rateLimitPerMinute: 60,
            lastUsedAt: null,
            revokedAt: null,
            createdAt: now.toISOString(),
        };
        await memory.insertKey(record, '00000000-0000-4000-8000-0000000000a1');
        return generated.plaintext;
    }

    const readA = await addKey(tenantA, ['freight_intel:read']);
    const writeA = await addKey(tenantA, ['freight_intel:write']);
    const loadsOnly = await addKey(tenantA, ['loads:read']);

    const calc = await handleCalculateFreightIntel(
        new Request('https://tevu.app/api/v1/freight-intel/calculate', {
            method: 'POST',
            headers: { authorization: `Bearer ${writeA}`, 'content-type': 'application/json' },
            body: JSON.stringify({
                pickup: 'Pooler, GA',
                dropoff: 'Topeka, KS',
                offer: 2290,
                loaded_miles: 1098,
                deadhead_miles: 339,
                trip_days: 3.5,
            }),
        }),
        memory,
        now,
    );
    assert.equal(calc.status, 200);
    const calcBody = (await calc.json()) as {
        data: { verdict: string; trueRpm: number; dropoffState: string | null; hos: { shifts: number; minDaysSolo: number; feasibleSolo: boolean; milesPerShift: number } };
    };
    assert.equal(calcBody.data.trueRpm, 1.59);
    assert.equal(calcBody.data.hos.milesPerShift, 650);
    assert.equal(calcBody.data.hos.shifts, 2.2);
    assert.equal(calcBody.data.hos.minDaysSolo, 2);
    assert.equal(calcBody.data.hos.feasibleSolo, true);

    const zipCalc = await handleCalculateFreightIntel(
        new Request('https://tevu.app/api/v1/freight-intel/calculate', {
            method: 'POST',
            headers: { authorization: `Bearer ${writeA}`, 'content-type': 'application/json' },
            body: JSON.stringify({
                pickup: 'Dillon, SC',
                dropoff: '32433',
                offer: 500,
                loaded_miles: 200,
                deadhead_from: '34986',
                trip_days: 1,
            }),
        }),
        memory,
        now,
    );
    assert.equal(zipCalc.status, 200);
    const zipBody = (await zipCalc.json()) as { data: { dropoffState: string | null; deadheadMiles: number } };
    assert.equal(zipBody.data.dropoffState, 'FL');
    assert.ok(zipBody.data.deadheadMiles > 0);

    const inout = await handleGetFreightIntelInOut(
        new Request('https://tevu.app/api/v1/freight-intel/in-out?state=FL', { headers: { authorization: `Bearer ${readA}` } }),
        memory,
        now,
    );
    assert.equal(inout.status, 200);
    const inoutBody = (await inout.json()) as { data: { companyName: string; states: Array<{ code: string }> } };
    assert.equal(inoutBody.data.companyName, 'North Freight');
    assert.equal(JSON.stringify(inoutBody).includes('South Freight'), false);
    assert.equal(JSON.stringify(inoutBody).includes('8800000'), false);

    const market = await handleGetFreightIntelMarket(
        new Request('https://tevu.app/api/v1/freight-intel/market?equipment=Dry%20Van&state=GA', {
            headers: { authorization: `Bearer ${readA}` },
        }),
        memory,
        now,
    );
    assert.equal(market.status, 200);

    const forbiddenRead = await handleGetFreightIntelInOut(
        new Request('https://tevu.app/api/v1/freight-intel/in-out', { headers: { authorization: `Bearer ${loadsOnly}` } }),
        memory,
        now,
    );
    assert.equal(forbiddenRead.status, 403);

    const forbiddenWrite = await handleCalculateFreightIntel(
        new Request('https://tevu.app/api/v1/freight-intel/calculate', {
            method: 'POST',
            headers: { authorization: `Bearer ${readA}`, 'content-type': 'application/json' },
            body: JSON.stringify({ pickup: 'Pooler, GA', dropoff: 'Topeka, KS', offer: 2290, loaded_miles: 1098 }),
        }),
        memory,
        now,
    );
    assert.equal(forbiddenWrite.status, 403);

    const unauth = await handleGetFreightIntelMarket(new Request('https://tevu.app/api/v1/freight-intel/market'), memory, now);
    assert.equal(unauth.status, 401);
});

test('freight intel routes, docs, and queries stay tenant scoped', () => {
    assert.equal(canAccessPath('driver', '/freight-intel/calculator'), true);
    assert.equal(canAccessPath('unassigned', '/freight-intel/market'), false);
    assert.ok(openApiDocument.paths['/freight-intel/calculate']);
    const calculateSchema = openApiDocument.components.schemas.FreightIntelCalculateRequest as {
        properties: Record<string, { description?: string }>;
    };
    assert.match(calculateSchema.properties.pickup.description ?? '', /ZIP/);
    assert.match(calculateSchema.properties.deadhead_from.description ?? '', /ZIP/);
    assert.ok(openApiDocument.paths['/freight-intel/in-out']);
    assert.ok(openApiDocument.paths['/freight-intel/market']);
    assert.match(buildApiStatusPayload(new Request('https://tevu.app/api/v1')).live_endpoints.join(','), /\/freight-intel\/calculate/);
    const queries = readFileSync(path.join(process.cwd(), 'lib/freight-intel/queries.ts'), 'utf8');
    assert.match(queries, /eq\('tenant_id', tenantId\)/);
    const store = readFileSync(path.join(process.cwd(), 'lib/api/v1/supabase-store.ts'), 'utf8');
    assert.match(store, /listFreightIntelLoads/);
    assert.match(store, /eq\('tenant_id', tenantId\)/);
    const sidebar = readFileSync(path.join(process.cwd(), 'components/layouts/sidebar.tsx'), 'utf8');
    assert.match(sidebar, /freight-intel/);
    assert.match(sidebar, /FREIGHT_INTEL_SIDEBAR_ITEMS/);
    const nav = readFileSync(path.join(process.cwd(), 'lib/freight-intel/navigation.ts'), 'utf8');
    assert.match(nav, /Load Calculator/);
    assert.doesNotMatch(nav, /Book This Load/);
    const redirect = readFileSync(path.join(process.cwd(), 'app/(defaults)/profit-map/page.tsx'), 'utf8');
    assert.match(redirect, /\/freight-intel\/states/);
    assert.match(redirect, /\/freight-intel\/agents/);
    const calcPage = readFileSync(path.join(process.cwd(), 'app/(defaults)/freight-intel/calculator/page.tsx'), 'utf8');
    assert.match(calcPage, /Load Calculator/);
    assert.match(calcPage, /lastDeliveredDropoff/);
    assert.doesNotMatch(calcPage, /Book This Load/);
    assert.doesNotMatch(calcPage, /Landstar|BCODash/);
    const queriesSource = readFileSync(path.join(process.cwd(), 'lib/freight-intel/queries.ts'), 'utf8');
    assert.match(queriesSource, /order\('delivery_date'/);
});
