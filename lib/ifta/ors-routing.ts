import { censusGeocodeOneLineAddress } from '@/lib/ifta/census-geocode';
import { HEIGIT_OPENROUTESERVICE_HOST } from '@/lib/ifta/constants';
import type { ComputedTruckRoute } from '@/lib/ifta/types';
import { OPENROUTESERVICE_CONFIG_CODE } from '@/lib/ifta/types';
import { milesFromMeters, sanityCheckStateMiles, splitMileageByState } from '@/lib/ifta/state-mileage';

import type { ResolvedCoordinate } from '@/lib/ifta/types';

export type { ResolvedCoordinate };

type OrsClientArgs = { api_key: string; host?: string };

type OrsModule = {
    Geocode: new (args: OrsClientArgs) => {
        geocode: (args: { text: string; boundary_country?: string; size?: number }) => Promise<OrsGeocodeResponse>;
    };
    Directions: new (args: OrsClientArgs) => {
        calculate: (args: {
            coordinates: [number, number][];
            profile: string;
            format: string;
            units: string;
            geometry?: boolean;
            instructions?: boolean;
        }) => Promise<OrsDirectionsGeoJson>;
    };
};

type OrsGeocodeResponse = {
    features?: Array<{ geometry?: { coordinates?: [number, number] } }>;
};

type OrsDirectionsGeoJson = {
    features?: Array<{
        properties?: {
            summary?: { distance?: number; duration?: number };
        };
        geometry?: { type?: string; coordinates?: [number, number][] };
    }>;
};

let orsModulePromise: Promise<OrsModule> | null = null;

async function loadOrs(): Promise<OrsModule> {
    if (!orsModulePromise) {
        orsModulePromise = import('openrouteservice-js').then((mod) => (mod.default ?? mod) as OrsModule);
    }
    return orsModulePromise;
}

export function readOpenRouteServiceApiKey(): string | null {
    const key = process.env.OPENROUTESERVICE_API_KEY?.trim();
    return key || null;
}

export function openRouteServiceConfigError(): { error: string; code: string } {
    return { error: OPENROUTESERVICE_CONFIG_CODE, code: 'ors_not_configured' };
}

function orsClientArgs(apiKey: string): OrsClientArgs {
    return { api_key: apiKey, host: HEIGIT_OPENROUTESERVICE_HOST };
}

async function geocodeWithOpenRouteService(addressLine: string, apiKey: string): Promise<ResolvedCoordinate | null> {
    const Ors = await loadOrs();
    const geocoder = new Ors.Geocode(orsClientArgs(apiKey));
    const response = await geocoder.geocode({ text: addressLine, boundary_country: 'US', size: 1 });
    const feature = response.features?.[0];
    const coords = feature?.geometry?.coordinates;
    if (!coords || coords.length < 2) {
        return null;
    }
    const [lon, lat] = coords;
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
        return null;
    }
    return { label: addressLine, lat, lon };
}

export async function geocodeAddressLine(addressLine: string, apiKey: string): Promise<ResolvedCoordinate | null> {
    try {
        const ors = await geocodeWithOpenRouteService(addressLine, apiKey);
        if (ors) {
            return ors;
        }
    } catch {
        // Pelias miss or transient ORS error — try Census next.
    }
    return censusGeocodeOneLineAddress(addressLine);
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
            throw new Error(`Could not locate "${waypoint.label}". Check the address and try again.`);
        }
        resolved.push({ label: waypoint.label, lat: geocoded.lat, lon: geocoded.lon });
    }
    return resolved;
}

export async function calculateTruckRoute(coordinates: ResolvedCoordinate[], apiKey: string): Promise<ComputedTruckRoute> {
    if (coordinates.length < 2) {
        throw new Error('At least two locations are required to build a route.');
    }
    const Ors = await loadOrs();
    const directions = new Ors.Directions(orsClientArgs(apiKey));
    const requestCoords: [number, number][] = coordinates.map((point) => [point.lon, point.lat]);
    const response = await directions.calculate({
        coordinates: requestCoords,
        profile: 'driving-hgv',
        format: 'geojson',
        units: 'm',
        geometry: true,
        instructions: false,
    });
    const feature = response.features?.[0];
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