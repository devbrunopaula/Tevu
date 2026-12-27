import { haversineMiles, type CityPoint } from '@/lib/freight-intel/cities';
import { resolveLocationLabel, resolvedLocationToCityPoint } from '@/lib/freight-intel/location-resolve';

export type RoutePoint = { lat: number; lon: number };

export type FreightRoute = {
    pickup: CityPoint;
    dropoff: CityPoint | null;
    deadheadFrom: CityPoint | null;
    loadedPath: RoutePoint[];
    deadheadPath: RoutePoint[];
    deadheadMiles: number;
};

async function geocodeLabel(label: string): Promise<CityPoint | null> {
    const resolved = await resolveLocationLabel(label);
    if (!resolved) return null;
    return resolvedLocationToCityPoint(resolved);
}

async function roadPath(from: CityPoint, to: CityPoint): Promise<RoutePoint[]> {
    try {
        const url = `https://router.project-osrm.org/route/v1/driving/${from.lon},${from.lat};${to.lon},${to.lat}?overview=full&geometries=geojson`;
        const response = await fetch(url, { signal: AbortSignal.timeout(8_000) });
        if (response.ok) {
            const body = (await response.json()) as { routes?: Array<{ geometry?: { coordinates?: [number, number][] } }> };
            const coords = body.routes?.[0]?.geometry?.coordinates;
            if (coords && coords.length > 1) {
                return coords.map(([lon, lat]) => ({ lat, lon }));
            }
        }
    } catch {
        // Fall through to a straight corridor when public routing is unavailable.
    }
    return [
        { lat: from.lat, lon: from.lon },
        { lat: to.lat, lon: to.lon },
    ];
}

export async function buildFreightRoute(input: {
    pickup: string;
    dropoff?: string | null;
    deadheadMiles?: number;
    deadheadFrom?: string | null;
}): Promise<FreightRoute | null> {
    const pickup = await geocodeLabel(input.pickup);
    if (!pickup) return null;
    const dropoffLabel = input.dropoff?.trim() ?? '';
    const dropoff = dropoffLabel ? await geocodeLabel(dropoffLabel) : null;
    if (dropoffLabel && !dropoff) return null;
    const loadedPath = dropoff ? await roadPath(pickup, dropoff) : [];
    let deadheadFrom: CityPoint | null = null;
    let deadheadPath: RoutePoint[] = [];
    const fromLabel = input.deadheadFrom?.trim() ?? '';
    if (fromLabel) {
        deadheadFrom = await geocodeLabel(fromLabel);
        if (deadheadFrom) deadheadPath = await roadPath(deadheadFrom, pickup);
    }
    return {
        pickup,
        dropoff,
        deadheadFrom,
        loadedPath,
        deadheadPath,
        deadheadMiles: deadheadPath.length > 1 ? Math.round(routeMiles(deadheadPath)) : 0,
    };
}

export function routeMiles(path: RoutePoint[]): number {
    let total = 0;
    for (let index = 1; index < path.length; index += 1) {
        total += haversineMiles(path[index - 1]!, path[index]!);
    }
    return total;
}
