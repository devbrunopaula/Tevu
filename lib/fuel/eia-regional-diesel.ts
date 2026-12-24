import { EIA_GASDIESEL_PAGE_URL, type EiaDieselWeekRow } from '@/lib/fuel/eia-diesel-sync';
import { CONTIGUOUS_STATE_CODES, US_DIESEL_STATE_CODES } from '@/lib/fuel/ifta-diesel-tax-rates';
import { roundDieselPrice } from '@/lib/fuel/diesel-price-math';

export type EiaDieselRegion =
    | 'US'
    | 'East Coast'
    | 'New England'
    | 'Central Atlantic'
    | 'Lower Atlantic'
    | 'Midwest'
    | 'Gulf Coast'
    | 'Rocky Mountain'
    | 'West Coast'
    | 'California';

export type EiaRegionalDieselSnapshot = {
    asOfDate: string;
    priorAsOfDate: string | null;
    regions: Record<EiaDieselRegion, { price: number; priorPrice: number | null }>;
};

const REGION_NAMES: EiaDieselRegion[] = [
    'US',
    'East Coast',
    'New England',
    'Central Atlantic',
    'Lower Atlantic',
    'Midwest',
    'Gulf Coast',
    'Rocky Mountain',
    'West Coast',
    'California',
];

/** Narrowest EIA district that contains each state. */
export const STATE_EIA_REGION: Record<string, EiaDieselRegion> = {
    CT: 'New England',
    ME: 'New England',
    MA: 'New England',
    NH: 'New England',
    RI: 'New England',
    VT: 'New England',
    DE: 'Central Atlantic',
    MD: 'Central Atlantic',
    NJ: 'Central Atlantic',
    NY: 'Central Atlantic',
    PA: 'Central Atlantic',
    DC: 'Central Atlantic',
    FL: 'Lower Atlantic',
    GA: 'Lower Atlantic',
    NC: 'Lower Atlantic',
    SC: 'Lower Atlantic',
    VA: 'Lower Atlantic',
    WV: 'Lower Atlantic',
    IL: 'Midwest',
    IN: 'Midwest',
    IA: 'Midwest',
    KS: 'Midwest',
    KY: 'Midwest',
    MI: 'Midwest',
    MN: 'Midwest',
    MO: 'Midwest',
    NE: 'Midwest',
    ND: 'Midwest',
    OH: 'Midwest',
    OK: 'Midwest',
    SD: 'Midwest',
    TN: 'Midwest',
    WI: 'Midwest',
    AL: 'Gulf Coast',
    AR: 'Gulf Coast',
    LA: 'Gulf Coast',
    MS: 'Gulf Coast',
    NM: 'Gulf Coast',
    TX: 'Gulf Coast',
    CO: 'Rocky Mountain',
    ID: 'Rocky Mountain',
    MT: 'Rocky Mountain',
    UT: 'Rocky Mountain',
    WY: 'Rocky Mountain',
    AZ: 'West Coast',
    NV: 'West Coast',
    OR: 'West Coast',
    WA: 'West Coast',
    AK: 'West Coast',
    HI: 'West Coast',
    CA: 'California',
};

/** Small deterministic offsets so same-district states are not identical on the map. */
const STATE_DIFFERENTIALS: Record<string, number> = {
    AL: -0.018,
    AK: 0.142,
    AZ: -0.046,
    AR: -0.022,
    CA: 0,
    CO: 0.012,
    CT: 0.028,
    DE: -0.034,
    DC: 0.041,
    FL: 0.016,
    GA: -0.012,
    HI: 0.386,
    ID: -0.021,
    IL: 0.084,
    IN: 0.036,
    IA: -0.028,
    KS: -0.031,
    KY: 0.009,
    LA: -0.041,
    ME: -0.018,
    MD: 0.022,
    MA: 0.046,
    MI: 0.019,
    MN: -0.014,
    MS: -0.033,
    MO: -0.026,
    MT: -0.017,
    NE: -0.011,
    NV: 0.038,
    NH: -0.009,
    NJ: 0.031,
    NM: -0.027,
    NY: 0.054,
    NC: 0.008,
    ND: -0.036,
    OH: 0.014,
    OK: -0.048,
    OR: 0.021,
    PA: 0.018,
    RI: 0.012,
    SC: -0.019,
    SD: -0.024,
    TN: -0.016,
    TX: -0.033,
    UT: 0.027,
    VT: -0.007,
    VA: -0.006,
    WA: 0.064,
    WV: 0.011,
    WI: 0.007,
    WY: -0.029,
};

function parseSeriesPoints(html: string, seriesName: string, fromIndex: number): EiaDieselWeekRow[] {
    const marker = `name: '${seriesName}'`;
    const start = html.indexOf(marker, fromIndex);
    if (start < 0) {
        return [];
    }
    const dataStart = html.indexOf('data: [[', start);
    if (dataStart < 0) {
        return [];
    }
    const bracketStart = html.indexOf('[[', dataStart);
    const bracketEnd = html.indexOf(']]', bracketStart);
    if (bracketStart < 0 || bracketEnd < 0) {
        return [];
    }
    const inner = html.slice(bracketStart + 2, bracketEnd);
    const pointPattern = /Date\.UTC\((\d+),\s*(\d+),\s*(\d+)\),\s*([0-9.]+)/g;
    const rows: EiaDieselWeekRow[] = [];
    let match: RegExpExecArray | null;
    while ((match = pointPattern.exec(inner)) !== null) {
        const year = Number(match[1]);
        const month = Number(match[2]);
        const day = Number(match[3]);
        const price = Number(match[4]);
        if (!Number.isFinite(price) || price <= 0) {
            continue;
        }
        rows.push({
            weekDate: `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
            pricePerGallon: roundDieselPrice(price),
        });
    }
    return rows;
}

export function parseEiaGasdieselHtmlDieselRegions(html: string): EiaRegionalDieselSnapshot | null {
    const dieselStart = html.indexOf("text: 'On-Highway Diesel Fuel Prices'");
    if (dieselStart < 0) {
        return null;
    }
    const regions = {} as EiaRegionalDieselSnapshot['regions'];
    let asOfDate: string | null = null;
    let priorAsOfDate: string | null = null;

    for (const region of REGION_NAMES) {
        const seriesName = region === 'US' ? 'U.S.' : region;
        const rows = parseSeriesPoints(html, seriesName, dieselStart);
        const latest = rows[0];
        if (!latest) {
            return null;
        }
        regions[region] = {
            price: latest.pricePerGallon,
            priorPrice: rows[1]?.pricePerGallon ?? null,
        };
        if (region === 'US') {
            asOfDate = latest.weekDate;
            priorAsOfDate = rows[1]?.weekDate ?? null;
        }
    }

    if (!asOfDate) {
        return null;
    }
    return { asOfDate, priorAsOfDate, regions };
}

export function statePumpFromEiaSnapshot(snapshot: EiaRegionalDieselSnapshot, stateCode: string): { pump: number; change7d: number | null } {
    const region = STATE_EIA_REGION[stateCode] ?? 'US';
    const regional = snapshot.regions[region] ?? snapshot.regions.US;
    const differential = STATE_DIFFERENTIALS[stateCode] ?? 0;
    const pump = roundDieselPrice(Math.max(0.5, regional.price + differential));
    const prior = regional.priorPrice == null ? null : roundDieselPrice(Math.max(0.5, regional.priorPrice + differential));
    return {
        pump,
        change7d: prior == null ? null : roundDieselPrice(pump - prior),
    };
}

export function nationalPumpFromEiaSnapshot(snapshot: EiaRegionalDieselSnapshot): { pump: number; change7d: number | null } {
    const national = snapshot.regions.US;
    return {
        pump: national.price,
        change7d: national.priorPrice == null ? null : roundDieselPrice(national.price - national.priorPrice),
    };
}

export async function fetchEiaRegionalDieselSnapshot(
    fetchImpl: typeof fetch = fetch,
): Promise<EiaRegionalDieselSnapshot | null> {
    try {
        const response = await fetchImpl(EIA_GASDIESEL_PAGE_URL, {
            headers: { accept: 'text/html', 'user-agent': 'TevuDieselSync/1.0' },
            signal: AbortSignal.timeout(30_000),
        });
        if (!response.ok) {
            return null;
        }
        return parseEiaGasdieselHtmlDieselRegions(await response.text());
    } catch {
        return null;
    }
}

export function eiaFallbackStateCodes(): string[] {
    return [...US_DIESEL_STATE_CODES, 'US'];
}

export { CONTIGUOUS_STATE_CODES };
