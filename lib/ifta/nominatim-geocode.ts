import type { ResolvedCoordinate } from '@/lib/ifta/types';

const NOMINATIM_USER_AGENT = 'Tevu/1.0 (https://tevu.app)';

type NominatimResult = Array<{ lat?: string; lon?: string }>;

export async function nominatimGeocodeOneLineAddress(addressLine: string): Promise<ResolvedCoordinate | null> {
    const trimmed = addressLine.trim();
    if (!trimmed) {
        return null;
    }
    const url = new URL('https://nominatim.openstreetmap.org/search');
    url.searchParams.set('format', 'json');
    url.searchParams.set('countrycodes', 'us');
    url.searchParams.set('limit', '1');
    url.searchParams.set('q', trimmed);
    const response = await fetch(url.toString(), {
        headers: { 'User-Agent': NOMINATIM_USER_AGENT },
        signal: AbortSignal.timeout(12_000),
    });
    if (!response.ok) {
        return null;
    }
    const body = (await response.json()) as NominatimResult;
    const hit = body[0];
    const lat = hit?.lat != null ? Number(hit.lat) : NaN;
    const lon = hit?.lon != null ? Number(hit.lon) : NaN;
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
        return null;
    }
    return { label: trimmed, lat, lon };
}