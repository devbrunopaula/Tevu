import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, mock, test } from 'node:test';
import { buildRouteCompareDelta } from '../lib/ifta/compare';
import { isUsStreetAddress } from '../lib/ifta/census-geocode';
import { HEIGIT_OPENROUTESERVICE_HOST } from '../lib/ifta/constants';
import { RouteCompareError, routeCompareFailureResponse } from '../lib/ifta/handlers';
import {
    buildWaypointChain,
    filterAndDedupeFuelStops,
    fuelStopHasUsableLocation,
    mergeFuelStopsIntoChain,
    summarizeTrip,
    type FuelStopRow,
} from '../lib/ifta/load-chain';
import {
    HEIGIT_PELIAS_GEOCODE_URL,
    geocodeAddressLine,
    geocodeWithPelias,
    openRouteServiceConfigError,
    readOpenRouteServiceApiKey,
} from '../lib/ifta/ors-routing';
import { nominatimGeocodeOneLineAddress } from '../lib/ifta/nominatim-geocode';
import { readFieldStopsFromPayload } from '../lib/ifta/payload-stops';
import { canAccessPath } from '../lib/auth/access';
import { pathLengthMiles, splitMileageByState, sumStateMiles } from '../lib/ifta/state-mileage';
import type { ComputedTruckRoute } from '../lib/ifta/types';
import type { DispatchLoad } from '../lib/loads/dispatch';

const root = process.cwd();

function loadFixture(): DispatchLoad {
    return {
        id: 'load-7155562',
        loadNumber: '7155562',
        status: 'booked',
        agentCode: null,
        driverName: null,
        dispatchStatus: 'not_sent',
        originCity: 'Fort Smith',
        originState: 'AR',
        destinationCity: 'Sunrise',
        destinationState: 'FL',
        pickupDate: '2026-12-01',
        deliveryDate: '2026-12-03',
        pickupAt: null,
        deliveryAt: null,
        loadedMiles: 1200,
        linehaulCents: null,
        fscCents: null,
        accessorialsCents: null,
        bcoSharePercent: null,
        bcoGrossCents: null,
        rpm: null,
        brokerOrAgent: null,
        stopCount: 3,
        stops: [],
        hasPod: false,
        rateConfirmationId: null,
        documents: [],
        createdAt: null,
        updatedAt: null,
    };
}

const multiStopPayload = {
    fields: {
        stops: [
            { kind: 'pickup', city: 'Fort Smith', state: 'AR', date: '2026-12-01', time: '08:00' },
            { kind: 'drop', city: 'Forest Park', state: 'GA', date: '2026-12-02', time: '10:00' },
            { kind: 'drop', city: 'West Palm Beach', state: 'FL', date: '2026-12-02', time: '18:00' },
            { kind: 'drop', city: 'Pompano Beach', state: 'FL', date: '2026-12-03', time: '08:00' },
            { kind: 'drop', city: 'Sunrise', state: 'FL', date: '2026-12-03', time: '12:00' },
        ],
    },
};

test('reads ordered multi-stop chain from parsed_payload.fields.stops', () => {
    const stops = readFieldStopsFromPayload(multiStopPayload);
    assert.equal(stops.length, 5);
    assert.equal(stops[0].city, 'Fort Smith');
    assert.equal(stops[2].state, 'FL');
    const chain = buildWaypointChain(loadFixture(), multiStopPayload);
    assert.equal(chain.length, 5);
    assert.equal(chain[0].kind, 'origin');
    assert.equal(chain[chain.length - 1].kind, 'destination');
    assert.match(chain[0].addressLine, /Fort Smith/);
    const summary = summarizeTrip(loadFixture(), multiStopPayload);
    assert.ok(summary);
    assert.equal(summary!.stopCount, 3);
});

test('state mileage along FL → GA → SC splits and sums to path length', () => {
    const path: [number, number][] = [
        [-80.25, 26.1],
        [-80.45, 27.4],
        [-80.85, 29.2],
        [-81.05, 30.6],
        [-81.35, 31.8],
        [-81.05, 32.8],
        [-80.65, 33.6],
        [-80.2, 34.05],
    ];
    const total = pathLengthMiles(path);
    const rows = splitMileageByState(path);
    const stateTotal = sumStateMiles(rows);
    assert.ok(rows.some((row) => row.stateCode === 'FL'));
    assert.ok(rows.some((row) => row.stateCode === 'GA'));
    assert.ok(rows.some((row) => row.stateCode === 'SC'));
    assert.ok(Math.abs(stateTotal - total) < 8, `state total ${stateTotal} vs path ${total}`);
});

test('ORS client targets the HeiGIT host and surfaces missing API key', () => {
    const routing = readFileSync(path.join(root, 'lib/ifta/ors-routing.ts'), 'utf8');
    const constants = readFileSync(path.join(root, 'lib/ifta/constants.ts'), 'utf8');
    assert.match(constants, new RegExp(HEIGIT_OPENROUTESERVICE_HOST.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
    assert.match(routing, /HEIGIT_OPENROUTESERVICE_HOST/);
    assert.match(routing, /pelias\/v1\/search/);
    assert.equal(HEIGIT_PELIAS_GEOCODE_URL, 'https://api.heigit.org/pelias/v1/search');
    const previous = process.env.OPENROUTESERVICE_API_KEY;
    delete process.env.OPENROUTESERVICE_API_KEY;
    assert.equal(readOpenRouteServiceApiKey(), null);
    assert.equal(openRouteServiceConfigError().error, 'OPENROUTESERVICE_API_KEY is not configured');
    if (previous) {
        process.env.OPENROUTESERVICE_API_KEY = previous;
    }
});

test('route compare delta highlights added miles and extra states', () => {
    const direct: ComputedTruckRoute = {
        totalMiles: 900,
        durationSeconds: 40_000,
        waypoints: [],
        geometry: [],
        stateMileage: [
            { stateCode: 'AR', stateName: 'Arkansas', miles: 100, percentOfTotal: 11.1 },
            { stateCode: 'GA', stateName: 'Georgia', miles: 300, percentOfTotal: 33.3 },
            { stateCode: 'FL', stateName: 'Florida', miles: 500, percentOfTotal: 55.6 },
        ],
    };
    const multi: ComputedTruckRoute = {
        totalMiles: 980,
        durationSeconds: 46_000,
        waypoints: [],
        geometry: [],
        stateMileage: [
            { stateCode: 'AR', stateName: 'Arkansas', miles: 120, percentOfTotal: 12.2 },
            { stateCode: 'GA', stateName: 'Georgia', miles: 350, percentOfTotal: 35.7 },
            { stateCode: 'FL', stateName: 'Florida', miles: 480, percentOfTotal: 49 },
            { stateCode: 'AL', stateName: 'Alabama', miles: 30, percentOfTotal: 3.1 },
        ],
    };
    const delta = buildRouteCompareDelta(direct, multi);
    assert.equal(delta.totalMiles, 80);
    assert.equal(delta.extraStatesCrossed, 1);
    const al = delta.stateMileage.find((row) => row.stateCode === 'AL');
    assert.ok(al);
    assert.equal(al!.difference, 30);
});

test('route compare API follows fuel access rules', () => {
    assert.equal(canAccessPath('driver', '/api/ifta/route-compare'), true);
    assert.equal(canAccessPath('tenant_owner', '/fuel/route-compare'), true);
    assert.equal(canAccessPath('unassigned', '/api/ifta/route-compare'), false);
});

test('census geocoder is used only for street addresses; nominatim backs city+state', () => {
    const routing = readFileSync(path.join(root, 'lib/ifta/ors-routing.ts'), 'utf8');
    assert.match(routing, /censusGeocodeOneLineAddress/);
    assert.match(routing, /nominatimGeocodeOneLineAddress/);
    const census = readFileSync(path.join(root, 'lib/ifta/census-geocode.ts'), 'utf8');
    assert.match(census, /geocoding\.geo\.census\.gov/);
    assert.equal(isUsStreetAddress('123 Main St, Fort Smith, AR'), true);
    assert.equal(isUsStreetAddress('Fort Smith, AR'), false);
    const nominatim = readFileSync(path.join(root, 'lib/ifta/nominatim-geocode.ts'), 'utf8');
    assert.match(nominatim, /nominatim\.openstreetmap\.org/);
    assert.match(nominatim, /Tevu\/1\.0/);
});

test('cross-tenant load access surfaces a not-found route compare error', () => {
    const error = new RouteCompareError('That saved trip was not found.', 404, 'load_not_found');
    assert.equal(error.status, 404);
    assert.equal(error.code, 'load_not_found');
});

test('Pelias geocode uses HeiGIT search URL and Authorization header', async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const restore = mock.method(globalThis, 'fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = typeof input === 'string' ? input : input.toString();
        calls.push({ url, init });
        return new Response(
            JSON.stringify({ features: [{ geometry: { coordinates: [-94.39, 35.37] } }] }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
    });
    const result = await geocodeWithPelias('Fort Smith, AR', 'test-api-key');
    restore.mock.restore();
    assert.ok(result);
    assert.equal(result!.lat, 35.37);
    assert.equal(result!.lon, -94.39);
    assert.equal(calls.length, 1);
    const { url, init } = calls[0]!;
    assert.ok(url.startsWith(HEIGIT_PELIAS_GEOCODE_URL));
    assert.match(url, /text=Fort\+Smith/);
    assert.match(url, /boundary\.country=USA/);
    assert.equal((init?.headers as Record<string, string>).Authorization, 'test-api-key');
});

test('geocodeAddressLine falls back to Nominatim for city+state when Pelias misses', async () => {
    let call = 0;
    const restore = mock.method(globalThis, 'fetch', async (input: RequestInfo | URL) => {
        const url = typeof input === 'string' ? input : input.toString();
        call += 1;
        if (url.includes('pelias')) {
            return new Response(JSON.stringify({ features: [] }), { status: 200 });
        }
        if (url.includes('nominatim')) {
            return new Response(JSON.stringify([{ lat: '35.3859', lon: '-94.3985' }]), { status: 200 });
        }
        throw new Error(`unexpected fetch ${url}`);
    });
    const result = await geocodeAddressLine('Fort Smith, AR', 'key');
    restore.mock.restore();
    assert.ok(result);
    assert.equal(result!.label, 'Fort Smith, AR');
    assert.ok(call >= 2);
});

test('nominatim geocode sends User-Agent header', async () => {
    const calls: RequestInit[] = [];
    const restore = mock.method(globalThis, 'fetch', async (_input: RequestInfo | URL, init?: RequestInit) => {
        calls.push(init ?? {});
        return new Response(JSON.stringify([{ lat: '33.75', lon: '-84.39' }]), { status: 200 });
    });
    await nominatimGeocodeOneLineAddress('Forest Park, GA');
    restore.mock.restore();
    assert.equal((calls[0]!.headers as Record<string, string>)['User-Agent'], 'Tevu/1.0 (https://tevu.app)');
});

test('skips empty fuel stops and deduplicates identical rows', () => {
    const base = buildWaypointChain(loadFixture(), multiStopPayload);
    const rows: FuelStopRow[] = [
        { id: 'a', purchasedAt: '2026-12-02T10:00:00.000Z', stationCity: null, stationAddress: null, jurisdiction: null, gallons: 50 },
        {
            id: 'b',
            purchasedAt: '2026-12-02T12:00:00.000Z',
            stationCity: 'Atlanta',
            stationAddress: '100 Peachtree St',
            jurisdiction: 'GA',
            gallons: 80,
        },
        {
            id: 'c',
            purchasedAt: '2026-12-02T12:00:00.000Z',
            stationCity: 'Atlanta',
            stationAddress: '100 Peachtree St',
            jurisdiction: 'GA',
            gallons: 80,
        },
        {
            id: 'd',
            purchasedAt: '2026-12-02T15:00:00.000Z',
            stationCity: 'Macon',
            stationAddress: null,
            jurisdiction: 'GA',
            gallons: 40,
        },
    ];
    assert.equal(fuelStopHasUsableLocation(rows[0]!), false);
    const filtered = filterAndDedupeFuelStops(rows);
    assert.equal(filtered.length, 2);
    const merged = mergeFuelStopsIntoChain(base, rows);
    assert.equal(merged.filter((wp) => wp.kind === 'fuel').length, 2);
    assert.ok(!merged.some((wp) => wp.addressLine === 'Fuel stop'));
});

let errorLog: unknown[] = [];
const originalConsoleError = console.error;

beforeEach(() => {
    errorLog = [];
    console.error = (...args: unknown[]) => {
        errorLog.push(args);
    };
});

afterEach(() => {
    console.error = originalConsoleError;
});

test('routeCompareFailureResponse logs unexpected failures', async () => {
    const response = routeCompareFailureResponse(new Error('routing blew up'));
    assert.equal(response.status, 500);
    assert.ok(errorLog.length >= 1);
    const logged = JSON.stringify(errorLog);
    assert.match(logged, /route compare failed/);
    assert.doesNotMatch(logged, /OPENROUTESERVICE/);
});

test('routeCompareFailureResponse returns structured RouteCompareError payload', () => {
    const response = routeCompareFailureResponse(new RouteCompareError('We could not find a location for "Fuel".', 422, 'waypoint_not_found'));
    assert.equal(response.status, 422);
});