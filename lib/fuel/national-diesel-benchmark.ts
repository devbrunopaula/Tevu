import type { SupabaseClient } from '@supabase/supabase-js';

export type DieselPeriodComparison = {
    priorPrice: number | null;
    changeDollars: number | null;
    changePercent: number | null;
};

export type NationalDieselBenchmark = {
    source: 'database' | 'reference';
    latestWeekDate: string | null;
    latestPrice: number | null;
    series: Array<{ weekDate: string; pricePerGallon: number }>;
    comparison: {
        week: DieselPeriodComparison;
        month: DieselPeriodComparison;
        days30: DieselPeriodComparison;
        year: DieselPeriodComparison;
    };
};

/** Static fallback when cron has not populated the table yet (aligned with default cost profile fuel price). */
export const REFERENCE_NATIONAL_DIESEL_SERIES: Array<{ weekDate: string; pricePerGallon: number }> = [
    { weekDate: '2025-11-24', pricePerGallon: 3.544 },
    { weekDate: '2025-12-01', pricePerGallon: 3.5 },
    { weekDate: '2025-12-08', pricePerGallon: 3.477 },
    { weekDate: '2025-12-15', pricePerGallon: 3.459 },
    { weekDate: '2025-12-22', pricePerGallon: 3.53 },
];

const SELECT_COLUMNS = 'week_date, price_per_gallon';

export async function getNationalDieselPricesFromDb(
    supabase: SupabaseClient,
    limitWeeks = 104,
): Promise<NationalDieselBenchmark> {
    const { data, error } = await supabase
        .from('national_diesel_prices')
        .select(SELECT_COLUMNS)
        .order('week_date', { ascending: false })
        .limit(Math.max(1, Math.min(limitWeeks, 104)));

    if (error || !data || data.length === 0) {
        return buildNationalDieselBenchmark(REFERENCE_NATIONAL_DIESEL_SERIES, 'reference');
    }

    const series = data
        .map((row) => {
            const weekDate = String((row as { week_date: string }).week_date);
            const price = Number((row as { price_per_gallon: number }).price_per_gallon);
            if (!weekDate || !Number.isFinite(price)) {
                return null;
            }
            return { weekDate, pricePerGallon: price };
        })
        .filter((row): row is { weekDate: string; pricePerGallon: number } => row !== null);

    if (series.length === 0) {
        return buildNationalDieselBenchmark(REFERENCE_NATIONAL_DIESEL_SERIES, 'reference');
    }

    return buildNationalDieselBenchmark(series, 'database');
}

export function buildNationalDieselBenchmark(
    series: Array<{ weekDate: string; pricePerGallon: number }>,
    source: 'database' | 'reference',
): NationalDieselBenchmark {
    const sorted = [...series].sort((a, b) => (a.weekDate < b.weekDate ? 1 : a.weekDate > b.weekDate ? -1 : 0));
    const latest = sorted[0] ?? null;

    return {
        source,
        latestWeekDate: latest?.weekDate ?? null,
        latestPrice: latest?.pricePerGallon ?? null,
        series: sorted,
        comparison: {
            week: compareDieselToOffset(sorted, 1),
            month: compareDieselToOffset(sorted, 4),
            days30: compareDieselToCalendarDays(sorted, 30),
            year: compareDieselToCalendarDays(sorted, 365),
        },
    };
}

function compareDieselToOffset(
    sortedDesc: Array<{ weekDate: string; pricePerGallon: number }>,
    weeksBack: number,
): DieselPeriodComparison {
    const latest = sortedDesc[0];
    const prior = sortedDesc[weeksBack];
    if (!latest || !prior) {
        return emptyComparison();
    }
    return buildComparison(latest.pricePerGallon, prior.pricePerGallon);
}

function compareDieselToCalendarDays(
    sortedDesc: Array<{ weekDate: string; pricePerGallon: number }>,
    daysBack: number,
): DieselPeriodComparison {
    const latest = sortedDesc[0];
    if (!latest) {
        return emptyComparison();
    }
    const target = addDays(latest.weekDate, -daysBack);
    const prior = findClosestWeek(sortedDesc, target);
    if (!prior) {
        return emptyComparison();
    }
    return buildComparison(latest.pricePerGallon, prior.pricePerGallon);
}

function findClosestWeek(
    sortedDesc: Array<{ weekDate: string; pricePerGallon: number }>,
    targetIso: string,
): { weekDate: string; pricePerGallon: number } | null {
    const targetMs = Date.parse(`${targetIso}T00:00:00Z`);
    if (!Number.isFinite(targetMs)) {
        return null;
    }
    let best: { weekDate: string; pricePerGallon: number } | null = null;
    let bestDelta = Infinity;
    for (const row of sortedDesc.slice(1)) {
        const delta = Math.abs(Date.parse(`${row.weekDate}T00:00:00Z`) - targetMs);
        if (delta < bestDelta) {
            bestDelta = delta;
            best = row;
        }
    }
    return best;
}

function buildComparison(latest: number, prior: number): DieselPeriodComparison {
    const changeDollars = round3(latest - prior);
    const changePercent = prior > 0 ? round2((changeDollars / prior) * 100) : null;
    return { priorPrice: prior, changeDollars, changePercent };
}

function emptyComparison(): DieselPeriodComparison {
    return { priorPrice: null, changeDollars: null, changePercent: null };
}

function addDays(isoDate: string, days: number): string {
    const date = new Date(`${isoDate}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() + days);
    return date.toISOString().slice(0, 10);
}

function round3(value: number): number {
    return Math.round(value * 1000) / 1000;
}

function round2(value: number): number {
    return Math.round(value * 100) / 100;
}