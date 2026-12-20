import type { SupabaseClient } from '@supabase/supabase-js';
import {
    dieselRetentionCutoffDate,
    fetchEiaWeeklyDieselRows,
    mapRowsToUpsertPayload,
    type FetchEiaDieselResult,
} from '@/lib/fuel/eia-diesel-sync';

export type SyncNationalDieselResult =
    | {
          ok: true;
          upsertedCount: number;
          prunedCount: number;
          latestWeekDate: string | null;
          latestPrice: number | null;
          eiaSource: 'EIA_API' | 'EIA_PUBLIC_PAGE';
      }
    | { ok: false; error: string; status: number };

export async function syncNationalDieselPrices(
    admin: SupabaseClient,
    options: { now?: Date; fetchImpl?: typeof fetch; env?: { EIA_API_KEY?: string } } = {},
): Promise<SyncNationalDieselResult> {
    const now = options.now ?? new Date();
    const fetched: FetchEiaDieselResult = await fetchEiaWeeklyDieselRows(options.fetchImpl, options.env);
    if (!fetched.ok) {
        return { ok: false, error: fetched.error, status: fetched.status };
    }

    const payload = mapRowsToUpsertPayload(fetched.rows, now, 'EIA');
    const { error: upsertError } = await admin.from('national_diesel_prices').upsert(payload, { onConflict: 'week_date' });
    if (upsertError) {
        return { ok: false, error: 'Failed to upsert national diesel prices.', status: 500 };
    }

    const cutoff = dieselRetentionCutoffDate(now);
    const { data: prunedRows, error: pruneError } = await admin
        .from('national_diesel_prices')
        .delete()
        .lt('week_date', cutoff)
        .select('week_date');

    if (pruneError) {
        return { ok: false, error: 'Failed to prune old national diesel prices.', status: 500 };
    }

    const latest = fetched.rows[0] ?? null;
    return {
        ok: true,
        upsertedCount: payload.length,
        prunedCount: prunedRows?.length ?? 0,
        latestWeekDate: latest?.weekDate ?? null,
        latestPrice: latest?.pricePerGallon ?? null,
        eiaSource: fetched.source,
    };
}