import { getNationalDieselPricesFromDb } from '@/lib/fuel/national-diesel-benchmark';
import { referenceSnapshotBenchmark, snapshotBenchmarkFromStored } from '@/lib/fuel/national-diesel-snapshot';
import type { NationalDieselBenchmark } from '@/lib/fuel/types';
import { createClient } from '@/lib/supabase/server';

const CACHE_TTL_MS = 24 * 60 * 60 * 1000;

let cachedBenchmark: { expiresAt: number; value: NationalDieselBenchmark } | null = null;

/** Weekly U.S. diesel prices for the Fuel & MPG snapshot: DB first, reference fallback when empty. */
export async function getNationalDieselBenchmark(_now = new Date()): Promise<NationalDieselBenchmark> {
    if (cachedBenchmark && cachedBenchmark.expiresAt > Date.now()) {
        return cachedBenchmark.value;
    }
    let value: NationalDieselBenchmark;
    try {
        const supabase = createClient();
        const stored = await getNationalDieselPricesFromDb(supabase);
        value = snapshotBenchmarkFromStored(stored);
    } catch {
        value = referenceSnapshotBenchmark();
    }
    cachedBenchmark = { expiresAt: Date.now() + CACHE_TTL_MS, value };
    return value;
}

/** Test helper: clear in-memory cache between cases. */
export function resetNationalDieselCacheForTests(): void {
    cachedBenchmark = null;
}

export {
    buildNationalBenchmark,
    fallbackNationalDieselWeeks,
    referenceSnapshotBenchmark,
    snapshotBenchmarkFromStored,
    tailNationalSeries,
} from '@/lib/fuel/national-diesel-snapshot';