import { US_STATE_LABEL_ANCHORS } from '@/lib/maps/us-state-labels';
import { locateState } from '@/lib/ifta/state-mileage';

export type SvgPoint = { x: number; y: number };

type GeoAnchor = { lon: number; lat: number; x: number; y: number };

/** Approximate geographic centers used to pin lon/lat onto the 672×403 US map. */
const STATE_GEO_CENTERS: Record<string, readonly [number, number]> = {
    AL: [-86.8, 32.8],
    AR: [-92.4, 34.9],
    AZ: [-111.7, 34.3],
    CA: [-119.6, 37.2],
    CO: [-105.5, 39.0],
    CT: [-72.7, 41.6],
    DE: [-75.5, 39.0],
    FL: [-81.7, 28.6],
    GA: [-83.4, 32.7],
    IA: [-93.5, 42.1],
    ID: [-114.6, 44.4],
    IL: [-89.2, 40.0],
    IN: [-86.3, 39.9],
    KS: [-98.3, 38.5],
    KY: [-85.3, 37.5],
    LA: [-92.0, 31.0],
    MA: [-71.8, 42.3],
    MD: [-76.8, 39.0],
    ME: [-69.2, 45.4],
    MI: [-84.7, 44.3],
    MN: [-94.3, 46.3],
    MO: [-92.5, 38.4],
    MS: [-89.7, 32.7],
    MT: [-109.6, 47.0],
    NC: [-79.4, 35.6],
    ND: [-100.5, 47.4],
    NE: [-99.8, 41.5],
    NH: [-71.6, 43.7],
    NJ: [-74.6, 40.2],
    NM: [-106.1, 34.4],
    NV: [-116.6, 39.3],
    NY: [-75.5, 42.9],
    OH: [-82.8, 40.3],
    OK: [-97.5, 35.6],
    OR: [-120.6, 43.9],
    PA: [-77.8, 40.9],
    RI: [-71.5, 41.7],
    SC: [-80.9, 33.9],
    SD: [-100.2, 44.4],
    TN: [-86.3, 35.8],
    TX: [-99.3, 31.5],
    UT: [-111.7, 39.3],
    VA: [-78.8, 37.5],
    VT: [-72.7, 44.1],
    WA: [-120.4, 47.4],
    WI: [-89.8, 44.6],
    WV: [-80.6, 38.6],
    WY: [-107.6, 43.0],
};

const ANCHORS: GeoAnchor[] = Object.entries(STATE_GEO_CENTERS)
    .map(([code, [lon, lat]]) => {
        const svg = US_STATE_LABEL_ANCHORS[code];
        if (!svg) {
            return null;
        }
        return { lon, lat, x: svg[0], y: svg[1] };
    })
    .filter((row): row is GeoAnchor => row != null);

function clamp(value: number, min: number, max: number): number {
    return Math.min(max, Math.max(min, value));
}

/** Inverse-distance blend of state label anchors so routes sit on the existing SVG map. */
export function projectLonLatToMap(lon: number, lat: number): SvgPoint {
    const located = locateState([lon, lat]);
    const preferred = located ? ANCHORS.find((anchor) => {
        const center = STATE_GEO_CENTERS[located.stateCode];
        return center && anchor.lon === center[0] && anchor.lat === center[1];
    }) : null;

    let weightSum = 0;
    let x = 0;
    let y = 0;
    for (const anchor of ANCHORS) {
        const dLon = lon - anchor.lon;
        const dLat = lat - anchor.lat;
        const dist2 = dLon * dLon + dLat * dLat;
        const weight = 1 / Math.max(dist2, 0.08);
        weightSum += weight;
        x += anchor.x * weight;
        y += anchor.y * weight;
    }
    if (weightSum <= 0) {
        return { x: 336, y: 201 };
    }
    const blended = { x: x / weightSum, y: y / weightSum };
    if (!preferred) {
        return { x: clamp(blended.x, 8, 664), y: clamp(blended.y, 8, 395) };
    }
    return {
        x: clamp(blended.x * 0.72 + preferred.x * 0.28, 8, 664),
        y: clamp(blended.y * 0.72 + preferred.y * 0.28, 8, 395),
    };
}

export function projectRouteCoordinates(coordinates: [number, number][]): SvgPoint[] {
    return coordinates.map(([lon, lat]) => projectLonLatToMap(lon, lat));
}
