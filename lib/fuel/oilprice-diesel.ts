import { US_DIESEL_STATE_CODES } from '@/lib/fuel/ifta-diesel-tax-rates';
import { roundDieselPrice } from '@/lib/fuel/diesel-price-math';

export const OILPRICE_LATEST_URL = 'https://api.oilpriceapi.com/v1/prices/latest';

export type OilPriceStateQuote = {
    stateCode: string;
    pumpPrice: number;
    asOfDate: string;
};

export function oilPriceApiKey(env: NodeJS.ProcessEnv | { OILPRICE_API_KEY?: string; OILPRICEAPI_KEY?: string } = process.env): string {
    return env.OILPRICE_API_KEY?.trim() || env.OILPRICEAPI_KEY?.trim() || '';
}

export function dieselRetailStateCode(stateCode: string): string {
    return `DIESEL_RETAIL_STATE_${stateCode}_USD`;
}

export function batchedOilPriceCodes(stateCodes: readonly string[] = US_DIESEL_STATE_CODES, batchSize = 26): string[][] {
    const codes = [...stateCodes.map(dieselRetailStateCode), 'DIESEL_RETAIL_USD'];
    const batches: string[][] = [];
    for (let index = 0; index < codes.length; index += batchSize) {
        batches.push(codes.slice(index, index + batchSize));
    }
    return batches;
}

function asOfDateFrom(value: unknown): string | null {
    if (typeof value !== 'string' || value.length < 10) {
        return null;
    }
    const date = value.slice(0, 10);
    return /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null;
}

function parsePrice(value: unknown): number | null {
    const num = typeof value === 'number' ? value : Number(value);
    if (!Number.isFinite(num) || num <= 0) {
        return null;
    }
    return roundDieselPrice(num);
}

function rowsFromPayload(payload: unknown): Array<Record<string, unknown>> {
    if (typeof payload !== 'object' || payload === null) {
        return [];
    }
    const data = (payload as { data?: unknown }).data;
    if (Array.isArray(data)) {
        return data.filter((row): row is Record<string, unknown> => typeof row === 'object' && row !== null);
    }
    if (typeof data === 'object' && data !== null) {
        const prices = (data as { prices?: unknown }).prices;
        if (Array.isArray(prices)) {
            return prices.filter((row): row is Record<string, unknown> => typeof row === 'object' && row !== null);
        }
        return [data as Record<string, unknown>];
    }
    return [];
}

export function parseOilPriceLatestPayload(payload: unknown): OilPriceStateQuote[] {
    const quotes: OilPriceStateQuote[] = [];
    for (const row of rowsFromPayload(payload)) {
        const code = typeof row.code === 'string' ? row.code : '';
        const price = parsePrice(row.price);
        const asOfDate = asOfDateFrom(row.source_date) ?? asOfDateFrom(row.as_of);
        if (!price || !asOfDate) {
            continue;
        }
        if (code === 'DIESEL_RETAIL_USD') {
            quotes.push({ stateCode: 'US', pumpPrice: price, asOfDate });
            continue;
        }
        const match = /^DIESEL_RETAIL_STATE_([A-Z]{2})_USD$/.exec(code);
        if (match?.[1]) {
            quotes.push({ stateCode: match[1], pumpPrice: price, asOfDate });
        }
    }
    return quotes;
}

export async function fetchOilPriceStateDieselQuotes(
    apiKey: string,
    fetchImpl: typeof fetch = fetch,
): Promise<OilPriceStateQuote[]> {
    const quotes: OilPriceStateQuote[] = [];
    for (const batch of batchedOilPriceCodes()) {
        const url = new URL(OILPRICE_LATEST_URL);
        url.searchParams.set('by_code', batch.join(','));
        url.searchParams.set('partial', 'true');
        const response = await fetchImpl(url, {
            headers: {
                accept: 'application/json',
                authorization: `Token ${apiKey}`,
            },
            signal: AbortSignal.timeout(30_000),
        });
        if (!response.ok) {
            throw new Error('State diesel prices are unavailable right now.');
        }
        quotes.push(...parseOilPriceLatestPayload(await response.json()));
    }
    return quotes;
}
