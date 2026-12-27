import { resolveCityPoint, stateCentroid, type CityPoint } from '@/lib/freight-intel/cities';
import { cityStateLabel } from '@/lib/freight-intel/format';
import { nominatimGeocodeOneLineAddress } from '@/lib/ifta/nominatim-geocode';

export type ResolvedLocation = {
    city: string;
    state: string;
    lat: number;
    lng: number;
    label: string;
    zip?: string;
};

const US_ZIP_RE = /^\d{5}$/;

/** Embedded fallbacks so tests and offline use stay fast; API fills the rest. */
const ZIP_PINNED: Record<string, ResolvedLocation> = {
    '34986': {
        city: 'Port Saint Lucie',
        state: 'FL',
        lat: 27.2939,
        lng: -80.3928,
        label: 'Port Saint Lucie, FL',
        zip: '34986',
    },
    '29536': {
        city: 'Dillon',
        state: 'SC',
        lat: 34.4165,
        lng: -79.3712,
        label: 'Dillon, SC',
        zip: '29536',
    },
    '32433': {
        city: 'DeFuniak Springs',
        state: 'FL',
        lat: 30.721,
        lng: -86.1152,
        label: 'DeFuniak Springs, FL',
        zip: '32433',
    },
};

/** First digit of ZIP → representative state when nothing else matches. */
const ZIP_LEADING_DIGIT_STATE: Record<string, string> = {
    '0': 'MA',
    '1': 'NY',
    '2': 'VA',
    '3': 'GA',
    '4': 'OH',
    '5': 'MN',
    '6': 'MO',
    '7': 'TX',
    '8': 'CO',
    '9': 'CA',
};

const zipCache = new Map<string, ResolvedLocation | null>();

export function clearLocationResolveCacheForTests(): void {
    zipCache.clear();
}

export function isUsZipCode(value: string): boolean {
    return US_ZIP_RE.test(value.trim());
}

function toResolved(point: CityPoint, label: string, zip?: string): ResolvedLocation {
    return {
        city: point.city,
        state: point.state,
        lat: point.lat,
        lng: point.lon,
        label,
        zip,
    };
}

function zipPrefixFallback(zip: string): ResolvedLocation | null {
    const state = ZIP_LEADING_DIGIT_STATE[zip[0] ?? ''];
    if (!state) return null;
    const centroid = stateCentroid(state);
    const lat = centroid?.lat ?? 39;
    const lng = centroid?.lon ?? -98;
    return {
        city: `ZIP ${zip}`,
        state,
        lat,
        lng,
        label: `${zip} (${state})`,
        zip,
    };
}

async function fetchZippopotam(zip: string): Promise<ResolvedLocation | null> {
    try {
        const response = await fetch(`https://api.zippopotam.us/us/${zip}`, {
            signal: AbortSignal.timeout(6_000),
        });
        if (!response.ok) return null;
        const body = (await response.json()) as {
            places?: Array<{
                'place name'?: string;
                latitude?: string;
                longitude?: string;
                'state abbreviation'?: string;
            }>;
        };
        const place = body.places?.[0];
        if (!place?.['state abbreviation'] || !place.latitude || !place.longitude) return null;
        const city = place['place name']?.trim() || `ZIP ${zip}`;
        const state = place['state abbreviation'].toUpperCase();
        const lat = Number(place.latitude);
        const lng = Number(place.longitude);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
        const normalizedCity = city.replace(/\bSt\.?\b/gi, 'Saint').replace(/\s+/g, ' ').trim();
        const label = cityStateLabel(normalizedCity, state);
        return { city: normalizedCity, state, lat, lng, label, zip };
    } catch {
        return null;
    }
}

export async function resolveUsZip(zip: string): Promise<ResolvedLocation | null> {
    const normalized = zip.trim();
    if (!isUsZipCode(normalized)) return null;
    if (ZIP_PINNED[normalized]) return { ...ZIP_PINNED[normalized] };
    const cached = zipCache.get(normalized);
    if (cached !== undefined) return cached;

    const remote = await fetchZippopotam(normalized);
    const resolved = remote ?? zipPrefixFallback(normalized);
    zipCache.set(normalized, resolved);
    return resolved;
}

export async function resolveLocationLabel(label: string): Promise<ResolvedLocation | null> {
    const trimmed = label.trim();
    if (!trimmed) return null;
    if (isUsZipCode(trimmed)) {
        return resolveUsZip(trimmed);
    }
    const known = resolveCityPoint(trimmed);
    if (known) {
        const match = trimmed.match(/^(.*?)[,\s]+([A-Za-z]{2})$/);
        const city = match?.[1]?.trim() || known.city;
        const state = match?.[2]?.toUpperCase() || known.state;
        return toResolved(known, cityStateLabel(city, state));
    }
    const remote = await nominatimGeocodeOneLineAddress(trimmed);
    if (!remote) return null;
    const match = trimmed.match(/^(.*?)[,\s]+([A-Za-z]{2})$/);
    const city = match?.[1]?.trim() || trimmed;
    const state = match?.[2]?.toUpperCase() || '';
    if (!state) return null;
    return {
        city,
        state: state.toUpperCase(),
        lat: remote.lat,
        lng: remote.lon,
        label: cityStateLabel(city, state),
    };
}

export function resolvedLocationToCityPoint(resolved: ResolvedLocation): CityPoint {
    return { city: resolved.city, state: resolved.state, lat: resolved.lat, lon: resolved.lng };
}