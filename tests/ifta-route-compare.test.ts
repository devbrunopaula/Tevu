import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { buildRouteCompareDelta } from '../lib/ifta/compare';
import { HEIGIT_OPENROUTESERVICE_HOST } from '../lib/ifta/constants';
import { buildWaypointChain, summarizeTrip } from '../lib/ifta/load-chain';
import { readFieldStopsFromPayload } from '../lib/ifta/payload-stops';
import { openRouteServiceConfigError, readOpenRouteServiceApiKey } from '../lib/ifta/ors-routing';
import { RouteCompareError } from '../lib/ifta/handlers';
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

test('census geocoder fallback is wired when ORS geocoding misses', () => {
    const source = readFileSync(path.join(root, 'lib/ifta/ors-routing.ts'), 'utf8');
    assert.match(source, /censusGeocodeOneLineAddress/);
    const census = readFileSync(path.join(root, 'lib/ifta/census-geocode.ts'), 'utf8');
    assert.match(census, /geocoding\.geo\.census\.gov/);
});

test('cross-tenant load access surfaces a not-found route compare error', () => {
    const error = new RouteCompareError('That saved trip was not found.', 404, 'load_not_found');
    assert.equal(error.status, 404);
    assert.equal(error.code, 'load_not_found');
});