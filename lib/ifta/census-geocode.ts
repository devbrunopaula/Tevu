import type { ResolvedCoordinate } from '@/lib/ifta/types';

type CensusGeocodeResponse = {
    result?: {
        addressMatches?: Array<{
            coordinates?: { x?: number; y?: number };
        }>;
    };
};

/** US Census oneline geocoder is reliable for street addresses; city-only strings usually return no match. */
export function isUsStreetAddress(addressLine: string): boolean {
    const trimmed = addressLine.trim();
    if (!trimmed) {
        return false;
    }
    return /^\d{1,6}\s+\S/.test(trimmed);
}

export async function censusGeocodeOneLineAddress(addressLine: string): Promise<ResolvedCoordinate | null> {
    const trimmed = addressLine.trim();
    if (!trimmed || !isUsStreetAddress(trimmed)) {
        return null;
    }
    const url = new URL('https://geocoding.geo.census.gov/geocoder/locations/onelineaddress');
    url.searchParams.set('address', trimmed);
    url.searchParams.set('benchmark', 'Public_AR_Current');
    url.searchParams.set('format', 'json');
    const response = await fetch(url.toString(), { signal: AbortSignal.timeout(12_000) });
    if (!response.ok) {
        return null;
    }
    const body = (await response.json()) as CensusGeocodeResponse;
    const match = body.result?.addressMatches?.[0];
    const lon = match?.coordinates?.x;
    const lat = match?.coordinates?.y;
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
        return null;
    }
    return { label: trimmed, lat: lat!, lon: lon! };
}