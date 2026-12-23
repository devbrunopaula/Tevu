import { censusGeocodeOneLineAddress, isUsStreetAddress } from '@/lib/ifta/census-geocode';
import { HEIGIT_OPENROUTESERVICE_HOST } from '@/lib/ifta/constants';
import { RouteCompareError } from '@/lib/ifta/errors';
import { nominatimGeocodeOneLineAddress } from '@/lib/ifta/nominatim-geocode';
import type { ComputedTruckRoute, ResolvedCoordinate } from '@/lib/ifta/types';
import { OPENROUTESERVICE_CONFIG_CODE } from '@/lib/ifta/types';
import { milesFromMeters, sanityCheckStateMiles, splitMileageByState } from '@/lib/ifta/state-mileage';

export type { ResolvedCoordinate };

export const HEIGIT_PELIAS_GEOCODE_URL = 'https://api.heigit.org/pelias/v1/search';

const GEOCODE_TIMEOUT_MS = 10_000;
const DIRECTIONS_TIMEOUT_MS = 20_000;

type OrsDirectionsGeoJson = {
    features?: Array<{
        properties?: {
            summary?: { distance?: number; duration?: number };
        };
        geometry?: { type?: string; coordinates?: [number, number][] };
    }>;
};

type PeliasGeocodeResponse = {
    features?: Array<{ geometry?: { coordinates?: [number, number] } }>;
};

export function readOpenRouteServiceApiKey(): string | null {
    const key = process.env.OPENROUTESERVICE_API_KEY?.trim();
    return key || null;
}

export function openRouteServiceConfigError(): { error: string; code: string } {
    return { error: OPENROUTESERVICE_CONFIG_CODE, code: 'ors_not_configured' };
}

export async function geocodeWithPelias(addressLine: string, apiKey: string): Promise<ResolvedCoordinate | null> {
    const trimmed = addressLine.trim();
    if (!trimmed) {
        return null;
    }
    const url = new URL(HEIGIT_PELIAS_GEOCODE_URL);
    url.searchParams.set('text', trimmed);
    url.searchParams.set('boundary.country', 'USA');
    url.searchParams.set('size', '1');
    const response = await fetch(url.toString(), {
        headers: { Authorization: apiKey },
        signal: AbortSignal.timeout(GEOCODE_TIMEOUT_MS),
    });
    if (!response.ok) {
        return null;
    }
    const body = (await response.json()) as PeliasGeocodeResponse;
    const coords = body.features?.[0]?.geometry?.coordinates;
    if (!coords || coords.length < 2) {
        return null;
    }
    const [lon, lat] = coords;
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
        return null;
    }
    return { label: trimmed, lat, lon };
}

export async function geocodeAddressLine(addressLine: string, apiKey: string): Promise<ResolvedCoordinate | null> {
    try {
        const pelias = await geocodeWithPelias(addressLine, apiKey);
        if (pelias) {
            return pelias;
        }
    } catch {
        // Pelias miss or transient error — try Census / Nominatim next.
    }
    if (isUsStreetAddress(addressLine)) {
        try {
            const census = await censusGeocodeOneLineAddress(addressLine);
            if (census) {
                return census;
            }
        } catch {
            // Census miss — fall through to Nominatim.
        }
    }
    try {
        return await nominatimGeocodeOneLineAddress(addressLine);
    } catch {
        return null;
    }
}

export async function resolveCoordinates(
    waypoints: Array<{ label: string; addressLine: string; lat: number | null; lon: number | null }>,
    apiKey: string,
): Promise<ResolvedCoordinate[]> {
    const resolved: ResolvedCoordinate[] = [];
    for (const waypoint of waypoints) {
        if (waypoint.lat != null && waypoint.lon != null) {
            resolved.push({ label: waypoint.label, lat: waypoint.lat, lon: waypoint.lon });
            continue;
        }
        const geocoded = await geocodeAddressLine(waypoint.addressLine, apiKey);
        if (!geocoded) {
            throw new RouteCompareError(
                `We could not find a location for "${waypoint.label}". Check the address and try again.`,
                422,
                'waypoint_not_found',
            );
        }
        resolved.push({ label: waypoint.label, lat: geocoded.lat, lon: geocoded.lon });
    }
    return resolved;
}

export async function calculateTruckRoute(coordinates: ResolvedCoordinate[], apiKey: string): Promise<ComputedTruckRoute> {
    if (coordinates.length < 2) {
        throw new RouteCompareError('At least two locations are required to build a route.', 400, 'insufficient_coordinates');
    }
    const requestCoords: [number, number][] = coordinates.map((point) => [point.lon, point.lat]);
    const directionsUrl = `${HEIGIT_OPENROUTESERVICE_HOST}/v2/directions/driving-hgv/geojson`;
    const response = await fetch(directionsUrl, {
        method: 'POST',
        headers: {
            Authorization: apiKey,
            'Content-Type': 'application/json',
        },
        body: JSON.stringify({
            coordinates: requestCoords,
            units: 'm',
        }),
        signal: AbortSignal.timeout(DIRECTIONS_TIMEOUT_MS),
    });
    if (!response.ok) {
        throw new RouteCompareError('The routing service could not build a truck route. Try again in a moment.', 502, 'routing_failed');
    }
    const payload = (await response.json()) as OrsDirectionsGeoJson;
    const feature = payload.features?.[0];
    const geometry = feature?.geometry?.coordinates ?? requestCoords;
    const summary = feature?.properties?.summary;
    const distanceMeters = typeof summary?.distance === 'number' ? summary.distance : 0;
    const durationSeconds = typeof summary?.duration === 'number' ? summary.duration : 0;
    const totalMiles = milesFromMeters(distanceMeters);
    const stateMileage = splitMileageByState(geometry);
    const check = sanityCheckStateMiles(totalMiles, stateMileage);
    if (!check.ok) {
        console.warn('[ifta] state mileage total differs from ORS distance', { totalMiles, stateTotal: check.stateTotal, delta: check.delta });
    }
    return {
        totalMiles,
        durationSeconds,
        waypoints: coordinates.map((point) => ({ label: point.label, lat: point.lat, lon: point.lon })),
        stateMileage,
        geometry,
    };
}