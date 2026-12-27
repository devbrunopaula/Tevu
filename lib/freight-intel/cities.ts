export type CityPoint = { city: string; state: string; lat: number; lon: number };

const CITIES: CityPoint[] = [
    { city: 'Pooler', state: 'GA', lat: 32.1155, lon: -81.2471 },
    { city: 'Savannah', state: 'GA', lat: 32.0809, lon: -81.0912 },
    { city: 'Atlanta', state: 'GA', lat: 33.749, lon: -84.388 },
    { city: 'Midway', state: 'GA', lat: 31.8058, lon: -81.4307 },
    { city: 'Jacksonville', state: 'FL', lat: 30.3322, lon: -81.6557 },
    { city: 'Miami', state: 'FL', lat: 25.7617, lon: -80.1918 },
    { city: 'Orlando', state: 'FL', lat: 28.5383, lon: -81.3792 },
    { city: 'Topeka', state: 'KS', lat: 39.0473, lon: -95.6752 },
    { city: 'Kansas City', state: 'KS', lat: 39.1142, lon: -94.6275 },
    { city: 'Nashville', state: 'TN', lat: 36.1627, lon: -86.7816 },
    { city: 'Memphis', state: 'TN', lat: 35.1495, lon: -90.049 },
    { city: 'Dallas', state: 'TX', lat: 32.7767, lon: -96.797 },
    { city: 'Houston', state: 'TX', lat: 29.7604, lon: -95.3698 },
    { city: 'Chicago', state: 'IL', lat: 41.8781, lon: -87.6298 },
    { city: 'Indianapolis', state: 'IN', lat: 39.7684, lon: -86.1581 },
    { city: 'Columbus', state: 'OH', lat: 39.9612, lon: -82.9988 },
    { city: 'Charlotte', state: 'NC', lat: 35.2271, lon: -80.8431 },
    { city: 'Raleigh', state: 'NC', lat: 35.7796, lon: -78.6382 },
    { city: 'Richmond', state: 'VA', lat: 37.5407, lon: -77.436 },
    { city: 'Newark', state: 'NJ', lat: 40.7357, lon: -74.1724 },
    { city: 'Philadelphia', state: 'PA', lat: 39.9526, lon: -75.1652 },
    { city: 'Los Angeles', state: 'CA', lat: 34.0522, lon: -118.2437 },
    { city: 'Phoenix', state: 'AZ', lat: 33.4484, lon: -112.074 },
    { city: 'Denver', state: 'CO', lat: 39.7392, lon: -104.9903 },
    { city: 'Seattle', state: 'WA', lat: 47.6062, lon: -122.3321 },
    { city: 'St Louis', state: 'MO', lat: 38.627, lon: -90.1994 },
    { city: 'Louisville', state: 'KY', lat: 38.2527, lon: -85.7585 },
    { city: 'Birmingham', state: 'AL', lat: 33.5186, lon: -86.8104 },
    { city: 'New Orleans', state: 'LA', lat: 29.9511, lon: -90.0715 },
    { city: 'Oklahoma City', state: 'OK', lat: 35.4676, lon: -97.5164 },
    { city: 'Minneapolis', state: 'MN', lat: 44.9778, lon: -93.265 },
    { city: 'Detroit', state: 'MI', lat: 42.3314, lon: -83.0458 },
    { city: 'Boston', state: 'MA', lat: 42.3601, lon: -71.0589 },
    { city: 'Baltimore', state: 'MD', lat: 39.2904, lon: -76.6122 },
    { city: 'Tampa', state: 'FL', lat: 27.9506, lon: -82.4572 },
    { city: 'Sweetwater', state: 'FL', lat: 25.778, lon: -80.373 },
];

const STATE_CENTROIDS: Record<string, { lat: number; lon: number }> = {
    AL: { lat: 32.8, lon: -86.8 },
    AZ: { lat: 34.3, lon: -111.7 },
    AR: { lat: 34.9, lon: -92.4 },
    CA: { lat: 37.2, lon: -119.3 },
    CO: { lat: 39.0, lon: -105.5 },
    CT: { lat: 41.6, lon: -72.7 },
    DE: { lat: 39.0, lon: -75.5 },
    FL: { lat: 28.6, lon: -82.4 },
    GA: { lat: 32.6, lon: -83.4 },
    IA: { lat: 42.0, lon: -93.5 },
    ID: { lat: 44.4, lon: -114.6 },
    IL: { lat: 40.0, lon: -89.2 },
    IN: { lat: 39.9, lon: -86.3 },
    KS: { lat: 38.5, lon: -98.3 },
    KY: { lat: 37.5, lon: -85.3 },
    LA: { lat: 31.0, lon: -92.0 },
    MA: { lat: 42.3, lon: -71.8 },
    MD: { lat: 39.0, lon: -76.7 },
    ME: { lat: 45.4, lon: -69.2 },
    MI: { lat: 44.3, lon: -85.4 },
    MN: { lat: 46.3, lon: -94.3 },
    MO: { lat: 38.4, lon: -92.5 },
    MS: { lat: 32.7, lon: -89.7 },
    MT: { lat: 47.0, lon: -109.6 },
    NC: { lat: 35.5, lon: -79.4 },
    ND: { lat: 47.4, lon: -100.5 },
    NE: { lat: 41.5, lon: -99.8 },
    NH: { lat: 43.7, lon: -71.6 },
    NJ: { lat: 40.2, lon: -74.7 },
    NM: { lat: 34.4, lon: -106.1 },
    NV: { lat: 39.3, lon: -116.6 },
    NY: { lat: 42.9, lon: -75.5 },
    OH: { lat: 40.3, lon: -82.8 },
    OK: { lat: 35.6, lon: -97.5 },
    OR: { lat: 43.9, lon: -120.6 },
    PA: { lat: 40.9, lon: -77.8 },
    RI: { lat: 41.7, lon: -71.6 },
    SC: { lat: 33.9, lon: -80.9 },
    SD: { lat: 44.4, lon: -100.2 },
    TN: { lat: 35.8, lon: -86.4 },
    TX: { lat: 31.5, lon: -99.3 },
    UT: { lat: 39.3, lon: -111.7 },
    VA: { lat: 37.5, lon: -78.8 },
    VT: { lat: 44.1, lon: -72.7 },
    WA: { lat: 47.4, lon: -120.5 },
    WI: { lat: 44.6, lon: -90.0 },
    WV: { lat: 38.6, lon: -80.6 },
    WY: { lat: 43.0, lon: -107.6 },
};

function key(city: string, state: string): string {
    return `${city.trim().toLowerCase()}|${state.trim().toUpperCase()}`;
}

const CITY_INDEX = new Map(CITIES.map((row) => [key(row.city, row.state), row]));

export function lookupCity(city: string, state: string | null): CityPoint | null {
    if (!state) return null;
    return CITY_INDEX.get(key(city, state)) ?? null;
}

export function stateCentroid(state: string): { lat: number; lon: number } | null {
    return STATE_CENTROIDS[state.trim().toUpperCase()] ?? null;
}

export function resolveCityPoint(label: string): CityPoint | null {
    const match = label.trim().match(/^(.*?)[,\s]+([A-Za-z]{2})$/);
    if (!match) return null;
    const city = match[1]!.trim();
    const state = match[2]!.toUpperCase();
    const known = lookupCity(city, state);
    if (known) return known;
    const centroid = STATE_CENTROIDS[state];
    if (!centroid) return null;
    return { city, state, lat: centroid.lat, lon: centroid.lon };
}

export function haversineMiles(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
    const toRad = (value: number) => (value * Math.PI) / 180;
    const dLat = toRad(b.lat - a.lat);
    const dLon = toRad(b.lon - a.lon);
    const lat1 = toRad(a.lat);
    const lat2 = toRad(b.lat);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
    return 3958.8 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}
