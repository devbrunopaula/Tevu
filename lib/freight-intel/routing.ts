import { haversineMiles, resolveCityPoint, type CityPoint } from '@/lib/freight-intel/cities';
import { nominatimGeocodeOneLineAddress } from '@/lib/ifta/nominatim-geocode';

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
    const known = resolveCityPoint(label);
    if (known) return known;
    const remote = await nominatimGeocodeOneLineAddress(label);
    if (!remote) return null;
    const match = label.trim().match(/^(.*?)[,\s]+([A-Za-z]{2})$/);
    return {
        city: match?.[1]?.trim() || label,
        state: match?.[2]?.toUpperCase() || '',
        lat: remote.lat,
        lon: remote.lon,
    };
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
