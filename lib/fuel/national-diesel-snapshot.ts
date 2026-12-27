import {
    REFERENCE_NATIONAL_DIESEL_SERIES,
    buildNationalDieselBenchmark,
    type NationalDieselBenchmark as StoredNationalDieselBenchmark,
} from '@/lib/fuel/national-diesel-benchmark';
import type { NationalDieselBenchmark, NationalDieselWeek } from '@/lib/fuel/types';

const BENCHMARK_WEEKS = 104;

/** Map cron-backed `national_diesel_prices` rows into the fleet snapshot weekly series. */
export function snapshotBenchmarkFromStored(stored: StoredNationalDieselBenchmark): NationalDieselBenchmark {
    const weeks: NationalDieselWeek[] = [...stored.series]
        .sort((left, right) => left.weekDate.localeCompare(right.weekDate))
        .map((row) => ({
            periodEnd: row.weekDate,
            dollarsPerGallon: row.pricePerGallon,
        }));
    return { source: stored.source, weeks: tailNationalSeries(weeks) };
}

export function referenceSnapshotBenchmark(): NationalDieselBenchmark {
    return snapshotBenchmarkFromStored(buildNationalDieselBenchmark(REFERENCE_NATIONAL_DIESEL_SERIES, 'reference'));
}

/** Built-in weekly series for unit tests when the database is not available. */
export function fallbackNationalDieselWeeks(now = new Date()): NationalDieselWeek[] {
    return referenceSnapshotBenchmark().weeks.map((week, index, all) => {
        if (all.length <= 1) {
            return week;
        }
        const offsetWeeks = all.length - 1 - index;
        const end = new Date(now);
        end.setUTCHours(12, 0, 0, 0);
        end.setUTCDate(end.getUTCDate() - offsetWeeks * 7);
        return { periodEnd: end.toISOString().slice(0, 10), dollarsPerGallon: week.dollarsPerGallon };
    });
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