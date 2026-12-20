export const EIA_WEEKLY_DIESEL_SERIES = 'EMD_EPD2D_PTE_NUS_DPG';

export const EIA_WEEKLY_DIESEL_API_URL =
    'https://api.eia.gov/v2/petroleum/pri/gnd/data/?frequency=weekly&data[0]=value&facets[series][]=EMD_EPD2D_PTE_NUS_DPG&sort[0][column]=period&sort[0][direction]=desc&length=104';

export const EIA_GASDIESEL_PAGE_URL = 'https://www.eia.gov/petroleum/gasdiesel/';

export type EiaDieselWeekRow = {
    weekDate: string;
    pricePerGallon: number;
};

export type NationalDieselUpsertRow = {
    week_date: string;
    price_per_gallon: number;
    source: string;
    fetched_at: string;
};

export function buildEiaApiUrl(apiKey?: string): string {
    const key = apiKey?.trim();
    if (!key) {
        return EIA_WEEKLY_DIESEL_API_URL;
    }
    const url = new URL(EIA_WEEKLY_DIESEL_API_URL);
    url.searchParams.set('api_key', key);
    return url.toString();
}

export function parseEiaV2WeeklyDieselResponse(body: unknown): EiaDieselWeekRow[] {
    if (typeof body !== 'object' || body === null) {
        return [];
    }
    const response = (body as { response?: { data?: unknown } }).response;
    const data = response?.data;
    if (!Array.isArray(data)) {
        return [];
    }

    const rows: EiaDieselWeekRow[] = [];
    for (const item of data) {
        if (typeof item !== 'object' || item === null) {
            continue;
        }
        const record = item as { period?: unknown; value?: unknown };
        const weekDate = normalizeWeekDate(record.period);
        const price = parsePrice(record.value);
        if (!weekDate || price === null) {
            continue;
        }
        rows.push({ weekDate, pricePerGallon: price });
    }

    return dedupeWeekRows(rows);
}

/** Parses the embedded Highcharts U.S. diesel series from EIA's public gas/diesel page. */
export function parseEiaGasdieselHtmlUsSeries(html: string): EiaDieselWeekRow[] {
    const marker = "name: 'U.S.'";
    const start = html.indexOf(marker);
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
        if (!Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(day) || !Number.isFinite(price) || price <= 0) {
            continue;
        }
        const weekDate = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
        rows.push({ weekDate, pricePerGallon: roundPrice(price) });
    }

    return dedupeWeekRows(rows);
}

export function dieselRetentionCutoffDate(reference: Date = new Date()): string {
    const utc = new Date(Date.UTC(reference.getUTCFullYear(), reference.getUTCMonth(), reference.getUTCDate()));
    utc.setUTCFullYear(utc.getUTCFullYear() - 2);
    return formatIsoDate(utc);
}

export function mapRowsToUpsertPayload(rows: EiaDieselWeekRow[], fetchedAt: Date, source = 'EIA'): NationalDieselUpsertRow[] {
    const isoFetched = fetchedAt.toISOString();
    return rows.map((row) => ({
        week_date: row.weekDate,
        price_per_gallon: row.pricePerGallon,
        source,
        fetched_at: isoFetched,
    }));
}

export type FetchEiaDieselResult =
    | { ok: true; rows: EiaDieselWeekRow[]; source: 'EIA_API' | 'EIA_PUBLIC_PAGE' }
    | { ok: false; error: string; status: number };

export async function fetchEiaWeeklyDieselRows(
    fetchImpl: typeof fetch = fetch,
    env: { EIA_API_KEY?: string } | undefined = undefined,
): Promise<FetchEiaDieselResult> {
    const apiKey = env?.EIA_API_KEY ?? process.env.EIA_API_KEY;
    if (apiKey?.trim()) {
        try {
            const response = await fetchImpl(buildEiaApiUrl(apiKey), {
                headers: { accept: 'application/json' },
                signal: AbortSignal.timeout(30_000),
            });
            if (response.ok) {
                const json = (await response.json()) as unknown;
                const rows = parseEiaV2WeeklyDieselResponse(json);
                if (rows.length > 0) {
                    return { ok: true, rows, source: 'EIA_API' };
                }
            }
        } catch {
            // fall through to public page
        }
    }

    try {
        const response = await fetchImpl(EIA_GASDIESEL_PAGE_URL, {
            headers: { accept: 'text/html' },
            signal: AbortSignal.timeout(30_000),
        });
        if (!response.ok) {
            return { ok: false, error: 'EIA data unavailable.', status: 502 };
        }
        const html = await response.text();
        const rows = parseEiaGasdieselHtmlUsSeries(html);
        if (rows.length === 0) {
            const needsKey = !apiKey?.trim();
            return {
                ok: false,
                error: needsKey ? 'EIA_API_KEY is not configured and public fallback returned no rows.' : 'EIA returned no weekly diesel rows.',
                status: needsKey ? 503 : 502,
            };
        }
        return { ok: true, rows, source: 'EIA_PUBLIC_PAGE' };
    } catch {
        return { ok: false, error: 'Failed to reach EIA.', status: 502 };
    }
}

function normalizeWeekDate(value: unknown): string | null {
    if (typeof value !== 'string' || !value.trim()) {
        return null;
    }
    const trimmed = value.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
        return trimmed;
    }
    if (/^\d{4}-\d{2}$/.test(trimmed)) {
        return `${trimmed}-01`;
    }
    return null;
}

function parsePrice(value: unknown): number | null {
    if (value === null || value === undefined) {
        return null;
    }
    const num = typeof value === 'number' ? value : Number(String(value).replace(/,/g, ''));
    if (!Number.isFinite(num) || num <= 0) {
        return null;
    }
    return roundPrice(num);
}

function roundPrice(value: number): number {
    return Math.round(value * 1000) / 1000;
}

function dedupeWeekRows(rows: EiaDieselWeekRow[]): EiaDieselWeekRow[] {
    const byDate = new Map<string, number>();
    for (const row of rows) {
        byDate.set(row.weekDate, row.pricePerGallon);
    }
    return Array.from(byDate.entries())
        .map(([weekDate, pricePerGallon]) => ({ weekDate, pricePerGallon }))
        .sort((a, b) => (a.weekDate < b.weekDate ? 1 : a.weekDate > b.weekDate ? -1 : 0));
}

function formatIsoDate(date: Date): string {
    return date.toISOString().slice(0, 10);
}