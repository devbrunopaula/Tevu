import type { NationalDieselBenchmark, NationalDieselWeek } from '@/lib/fuel/types';

const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const BENCHMARK_WEEKS = 56;

let cachedBenchmark: { expiresAt: number; value: NationalDieselBenchmark } | null = null;

/** Built-in weekly U.S. on-highway diesel retail ($/gal), newest last. */
export function fallbackNationalDieselWeeks(now = new Date()): NationalDieselWeek[] {
    const values = [
        4.12, 4.1, 4.08, 4.06, 4.04, 4.02, 4.05, 4.01, 3.98, 3.96, 3.94, 3.91, 3.89, 3.87, 3.85, 3.84, 3.82, 3.81, 3.8, 3.79, 3.78, 3.77, 3.76, 3.75, 3.74, 3.73, 3.72,
        3.71, 3.7, 3.69, 3.68, 3.67, 3.66, 3.65, 3.64, 3.63, 3.62, 3.61, 3.6, 3.59, 3.58, 3.57, 3.56, 3.55, 3.54, 3.53, 3.52, 3.51, 3.5, 3.49, 3.48, 3.47, 3.46, 3.45,
        3.44, 3.43,
    ];
    return values.map((dollarsPerGallon, index) => {
        const end = new Date(now);
        end.setUTCHours(12, 0, 0, 0);
        end.setUTCDate(end.getUTCDate() - (values.length - 1 - index) * 7);
        return { periodEnd: end.toISOString().slice(0, 10), dollarsPerGallon };
    });
}

function parseEiaWeeklyRows(payload: unknown): NationalDieselWeek[] | null {
    if (!payload || typeof payload !== 'object') {
        return null;
    }
    const response = (payload as { response?: { data?: unknown[] } }).response;
    const rows = response?.data;
    if (!Array.isArray(rows) || rows.length === 0) {
        return null;
    }
    const parsed: NationalDieselWeek[] = [];
    for (const row of rows) {
        if (!row || typeof row !== 'object') {
            continue;
        }
        const period = (row as { period?: string }).period;
        const value = Number((row as { value?: number | string }).value);
        if (!period || !Number.isFinite(value) || value <= 0) {
            continue;
        }
        parsed.push({ periodEnd: period.slice(0, 10), dollarsPerGallon: Math.round(value * 1000) / 1000 });
    }
    if (parsed.length === 0) {
        return null;
    }
    parsed.sort((left, right) => left.periodEnd.localeCompare(right.periodEnd));
    return parsed;
}

async function fetchEiaNationalDiesel(): Promise<NationalDieselWeek[] | null> {
    const apiKey = process.env.EIA_API_KEY?.trim();
    if (!apiKey) {
        return null;
    }
    const url = new URL('https://api.eia.gov/v2/petroleum/pri/gnd/data/');
    url.searchParams.set('api_key', apiKey);
    url.searchParams.set('frequency', 'weekly');
    url.searchParams.append('data[0]', 'value');
    url.searchParams.append('facets[product][]', 'EPD2D');
    url.searchParams.append('facets[duoarea][]', 'NUS');
    url.searchParams.set('sort[0][column]', 'period');
    url.searchParams.set('sort[0][direction]', 'desc');
    url.searchParams.set('length', '56');

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12_000);
    try {
        const res = await fetch(url, { signal: controller.signal, headers: { Accept: 'application/json' } });
        if (!res.ok) {
            return null;
        }
        const json: unknown = await res.json();
        const rows = parseEiaWeeklyRows(json);
        return rows;
    } catch {
        return null;
    } finally {
        clearTimeout(timer);
    }
}

export function tailNationalSeries(weeks: readonly NationalDieselWeek[], count = BENCHMARK_WEEKS): NationalDieselWeek[] {
    if (weeks.length <= count) {
        return [...weeks];
    }
    return weeks.slice(weeks.length - count);
}

export function buildNationalBenchmark(weeks: NationalDieselWeek[], source: NationalDieselBenchmark['source']): NationalDieselBenchmark {
    return { source, weeks: tailNationalSeries(weeks) };
}

/** Latest weekly U.S. on-highway diesel price with 24h in-process cache and deterministic fallback. */
export async function getNationalDieselBenchmark(now = new Date()): Promise<NationalDieselBenchmark> {
    if (cachedBenchmark && cachedBenchmark.expiresAt > Date.now()) {
        return cachedBenchmark.value;
    }
    const live = await fetchEiaNationalDiesel();
    const value = buildNationalBenchmark(live ?? fallbackNationalDieselWeeks(now), live ? 'eia' : 'fallback');
    cachedBenchmark = { expiresAt: Date.now() + CACHE_TTL_MS, value };
    return value;
}

/** Test helper: clear in-memory cache between cases. */
export function resetNationalDieselCacheForTests(): void {
    cachedBenchmark = null;
}