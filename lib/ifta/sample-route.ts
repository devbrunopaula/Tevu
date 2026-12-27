import { splitMileageByState } from '@/lib/ifta/state-mileage';
import type { ComputedTruckRoute, ResolvedCoordinate } from '@/lib/ifta/types';

export const SAMPLE_ROUTE_ORIGIN = 'Dallas, TX';
export const SAMPLE_ROUTE_DESTINATION = 'Atlanta, GA';

const SAMPLE_STOPS: ResolvedCoordinate[] = [
    { label: SAMPLE_ROUTE_ORIGIN, lat: 32.7767, lon: -96.797 },
    { label: 'Tyler, TX', lat: 32.3513, lon: -95.3011 },
    { label: 'Shreveport, LA', lat: 32.5252, lon: -93.7502 },
    { label: 'Monroe, LA', lat: 32.5093, lon: -92.1193 },
    { label: 'Jackson, MS', lat: 32.2988, lon: -90.1848 },
    { label: 'Meridian, MS', lat: 32.3643, lon: -88.7037 },
    { label: 'Birmingham, AL', lat: 33.5207, lon: -86.8025 },
    { label: SAMPLE_ROUTE_DESTINATION, lat: 33.749, lon: -84.388 },
];

function interpolate(from: ResolvedCoordinate, to: ResolvedCoordinate, steps: number): [number, number][] {
    const points: [number, number][] = [];
    for (let index = 0; index < steps; index += 1) {
        const t = index / steps;
        points.push([from.lon + (to.lon - from.lon) * t, from.lat + (to.lat - from.lat) * t]);
    }
    return points;
}

export function sampleRouteGeometry(): [number, number][] {
    const geometry: [number, number][] = [];
    for (let index = 1; index < SAMPLE_STOPS.length; index += 1) {
        geometry.push(...interpolate(SAMPLE_STOPS[index - 1], SAMPLE_STOPS[index], 10));
    }
    const last = SAMPLE_STOPS[SAMPLE_STOPS.length - 1];
    geometry.push([last.lon, last.lat]);
    return geometry;
}

export const SAMPLE_PUMP_PRICES: Record<string, number> = {
    TX: 3.459,
    LA: 3.389,
    MS: 3.419,
    AL: 3.499,
    GA: 3.529,
    KY: 3.619,
    VA: 3.689,
    TN: 3.549,
    OK: 3.399,
    AR: 3.429,
};

export function buildSampleTruckRoute(): ComputedTruckRoute {
    const geometry = sampleRouteGeometry();
    const stateMileage = splitMileageByState(geometry);
    const totalMiles = stateMileage.reduce((sum, row) => sum + row.miles, 0);
    return {
        totalMiles,
        durationSeconds: Math.round((totalMiles / 55) * 3600),
        waypoints: SAMPLE_STOPS.map((stop) => ({ label: stop.label, lat: stop.lat, lon: stop.lon })),
        stateMileage,
        geometry,
    };
}
