import booleanPointInPolygon from '@turf/boolean-point-in-polygon';
import { point } from '@turf/helpers';
import type { Feature, FeatureCollection, MultiPolygon, Polygon } from 'geojson';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { StateMileageRow } from '@/lib/ifta/types';

const METERS_PER_MILE = 1609.344;
const EARTH_RADIUS_M = 6_371_008.8;

type StateFeature = Feature<Polygon | MultiPolygon, { stateCode: string; stateName: string }>;

type StateIndex = {
    feature: StateFeature;
    centroid: [number, number];
};

let cachedStates: StateIndex[] | null = null;

function ringCentroid(ring: [number, number][]): [number, number] {
    if (ring.length === 0) {
        return [0, 0];
    }
    let lon = 0;
    let lat = 0;
    for (const coord of ring) {
        lon += coord[0];
        lat += coord[1];
    }
    return [lon / ring.length, lat / ring.length];
}

function featureCentroid(feature: StateFeature): [number, number] {
    const geometry = feature.geometry;
    if (geometry.type === 'Polygon') {
        return ringCentroid(geometry.coordinates[0] as [number, number][]);
    }
    const first = geometry.coordinates[0]?.[0];
    return first ? ringCentroid(first as [number, number][]) : [0, 0];
}

function loadStateFeatures(): StateIndex[] {
    if (cachedStates) {
        return cachedStates;
    }
    const file = path.join(process.cwd(), 'lib/ifta/data/us-states-contiguous.geojson');
    const collection = JSON.parse(readFileSync(file, 'utf8')) as FeatureCollection;
    cachedStates = collection.features
        .filter((feature): feature is StateFeature => Boolean(feature.geometry && feature.properties?.stateCode))
        .map((feature) => ({ feature, centroid: featureCentroid(feature) }));
    return cachedStates;
}

export function resetStateBoundaryCacheForTests(): void {
    cachedStates = null;
}

export function haversineMiles(a: [number, number], b: [number, number]): number {
    const [lon1, lat1] = a;
    const [lon2, lat2] = b;
    const toRad = (deg: number) => (deg * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const sinLat = Math.sin(dLat / 2);
    const sinLon = Math.sin(dLon / 2);
    const h = sinLat * sinLat + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * sinLon * sinLon;
    const meters = 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
    return meters / METERS_PER_MILE;
}

function midpoint(a: [number, number], b: [number, number]): [number, number] {
    return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
}

function lookupState(coord: [number, number], states: StateIndex[]): StateIndex | null {
    const probe = point(coord);
    for (const state of states) {
        if (booleanPointInPolygon(probe, state.feature)) {
            return state;
        }
    }
    let nearest: StateIndex | null = null;
    let nearestMiles = Infinity;
    for (const state of states) {
        const miles = haversineMiles(coord, state.centroid);
        if (miles < nearestMiles) {
            nearestMiles = miles;
            nearest = state;
        }
    }
    return nearest;
}

function addSegmentMiles(
    start: [number, number],
    end: [number, number],
    states: StateIndex[],
    totals: Map<string, { stateName: string; miles: number }>,
): void {
    const miles = haversineMiles(start, end);
    if (miles <= 0) {
        return;
    }
    if (miles < 0.02) {
        const state = lookupState(midpoint(start, end), states);
        if (!state) {
            return;
        }
        const code = state.feature.properties.stateCode;
        const row = totals.get(code) ?? { stateName: state.feature.properties.stateName, miles: 0 };
        row.miles += miles;
        totals.set(code, row);
        return;
    }
    const stateStart = lookupState(start, states);
    const stateEnd = lookupState(end, states);
    const codeStart = stateStart?.feature.properties.stateCode ?? null;
    const codeEnd = stateEnd?.feature.properties.stateCode ?? null;
    if (codeStart && codeStart === codeEnd) {
        const row = totals.get(codeStart) ?? { stateName: stateStart!.feature.properties.stateName, miles: 0 };
        row.miles += miles;
        totals.set(codeStart, row);
        return;
    }
    const mid = midpoint(start, end);
    addSegmentMiles(start, mid, states, totals);
    addSegmentMiles(mid, end, states, totals);
}

export function locateState(coord: [number, number]): { stateCode: string; stateName: string } | null {
    const state = lookupState(coord, loadStateFeatures());
    if (!state) {
        return null;
    }
    return { stateCode: state.feature.properties.stateCode, stateName: state.feature.properties.stateName };
}

export type RouteStateSegment = {
    stateCode: string;
    stateName: string;
    coordinates: [number, number][];
};

export function segmentRouteByState(coordinates: [number, number][]): RouteStateSegment[] {
    if (coordinates.length === 0) {
        return [];
    }
    const segments: RouteStateSegment[] = [];
    for (const coord of coordinates) {
        const located = locateState(coord);
        const stateCode = located?.stateCode ?? 'US';
        const stateName = located?.stateName ?? 'United States';
        const current = segments[segments.length - 1];
        if (current && current.stateCode === stateCode) {
            current.coordinates.push(coord);
            continue;
        }
        if (current) {
            current.coordinates.push(coord);
        }
        segments.push({ stateCode, stateName, coordinates: [coord] });
    }
    return segments.filter((segment) => segment.coordinates.length >= 2);
}

export function splitMileageByState(coordinates: [number, number][]): StateMileageRow[] {
    if (coordinates.length < 2) {
        return [];
    }
    const states = loadStateFeatures();
    const totals = new Map<string, { stateName: string; miles: number }>();
    for (let index = 1; index < coordinates.length; index += 1) {
        addSegmentMiles(coordinates[index - 1], coordinates[index], states, totals);
    }
    const rows = Array.from(totals.entries()).map(([stateCode, value]) => ({
        stateCode,
        stateName: value.stateName,
        miles: roundMiles(value.miles),
        percentOfTotal: 0,
    }));
    const total = rows.reduce((sum, row) => sum + row.miles, 0);
    for (const row of rows) {
        row.percentOfTotal = total > 0 ? roundPercent((row.miles / total) * 100) : 0;
    }
    rows.sort((left, right) => right.miles - left.miles || left.stateCode.localeCompare(right.stateCode));
    return rows;
}

export function sumStateMiles(rows: readonly StateMileageRow[]): number {
    return roundMiles(rows.reduce((sum, row) => sum + row.miles, 0));
}

export function pathLengthMiles(coordinates: [number, number][]): number {
    let total = 0;
    for (let index = 1; index < coordinates.length; index += 1) {
        total += haversineMiles(coordinates[index - 1], coordinates[index]);
    }
    return roundMiles(total);
}

export function roundMiles(value: number): number {
    return Math.round(value * 1000) / 1000;
}

export function roundPercent(value: number): number {
    return Math.round(value * 10) / 10;
}

export function milesFromMeters(meters: number): number {
    return roundMiles(meters / METERS_PER_MILE);
}

export function sanityCheckStateMiles(routeMiles: number, stateRows: readonly StateMileageRow[], toleranceMiles = 5): { ok: boolean; stateTotal: number; delta: number } {
    const stateTotal = sumStateMiles(stateRows);
    const delta = roundMiles(Math.abs(stateTotal - routeMiles));
    return { ok: delta <= toleranceMiles, stateTotal, delta };
}