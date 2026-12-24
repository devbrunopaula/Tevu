import type { SupabaseClient } from '@supabase/supabase-js';
import { fetchEiaRegionalDieselSnapshot, nationalPumpFromEiaSnapshot, statePumpFromEiaSnapshot } from '@/lib/fuel/eia-regional-diesel';
import { iftaDieselTaxRate, US_DIESEL_STATE_CODES } from '@/lib/fuel/ifta-diesel-tax-rates';
import { netAfterIfta, refreshCooldownRemainingMs, roundDieselPrice } from '@/lib/fuel/diesel-price-math';
import { fetchOilPriceStateDieselQuotes, oilPriceApiKey } from '@/lib/fuel/oilprice-diesel';
import type { DieselPriceSnapshot, DieselPriceSource, StateDieselPriceRow } from '@/lib/fuel/state-diesel-types';

export type SyncStateDieselResult =
    | { ok: true; snapshot: DieselPriceSnapshot; skipped?: boolean; cooldownMs?: number }
    | { ok: false; error: string; status: number; cooldownMs?: number };

type SyncEnv = {
    OILPRICE_API_KEY?: string;
    OILPRICEAPI_KEY?: string;
};

function rowFromPump(input: {
    stateCode: string;
    pumpPrice: number;
    change7d: number | null;
    source: DieselPriceSource;
    asOfDate: string;
    syncedAt: string;
}): StateDieselPriceRow {
    const iftaTaxRate = iftaDieselTaxRate(input.stateCode);
    return {
        stateCode: input.stateCode,
        pumpPrice: roundDieselPrice(input.pumpPrice),
        iftaTaxRate,
        netAfterIfta: netAfterIfta(input.pumpPrice, input.stateCode, iftaTaxRate),
        change7d: input.change7d,
        source: input.source,
        asOfDate: input.asOfDate,
        syncedAt: input.syncedAt,
    };
}

export function buildSnapshotFromRows(rows: StateDieselPriceRow[], nationalWeekChange: number | null = null): DieselPriceSnapshot | null {
    const national = rows.find((row) => row.stateCode === 'US');
    if (!national) {
        return null;
    }
    return {
        asOfDate: national.asOfDate,
        syncedAt: national.syncedAt,
        source: national.source,
        national,
        nationalWeekChange,
        states: rows.filter((row) => row.stateCode !== 'US'),
    };
}

async function quotesFromOilPrice(fetchImpl: typeof fetch, env: SyncEnv): Promise<StateDieselPriceRow[] | null> {
    const apiKey = oilPriceApiKey(env as NodeJS.ProcessEnv);
    if (!apiKey) {
        return null;
    }
    try {
        const quotes = await fetchOilPriceStateDieselQuotes(apiKey, fetchImpl);
        const byState = new Map(quotes.map((quote) => [quote.stateCode, quote]));
        if (![...US_DIESEL_STATE_CODES].every((code) => byState.has(code))) {
            return null;
        }
        const syncedAt = new Date().toISOString();
        const rows = US_DIESEL_STATE_CODES.map((code) => {
            const quote = byState.get(code)!;
            return rowFromPump({
                stateCode: code,
                pumpPrice: quote.pumpPrice,
                change7d: null,
                source: 'oilpriceapi',
                asOfDate: quote.asOfDate,
                syncedAt,
            });
        });
        const nationalQuote = byState.get('US');
        const nationalPump =
            nationalQuote?.pumpPrice ??
            roundDieselPrice(rows.reduce((sum, row) => sum + row.pumpPrice, 0) / Math.max(rows.length, 1));
        rows.push(
            rowFromPump({
                stateCode: 'US',
                pumpPrice: nationalPump,
                change7d: null,
                source: nationalQuote ? 'oilpriceapi' : 'eia_fallback',
                asOfDate: nationalQuote?.asOfDate ?? rows[0]?.asOfDate ?? syncedAt.slice(0, 10),
                syncedAt,
            }),
        );
        return rows;
    } catch {
        return null;
    }
}

async function quotesFromEiaFallback(fetchImpl: typeof fetch): Promise<{ rows: StateDieselPriceRow[]; nationalWeekChange: number | null } | null> {
    const snapshot = await fetchEiaRegionalDieselSnapshot(fetchImpl);
    if (!snapshot) {
        return null;
    }
    const syncedAt = new Date().toISOString();
    const rows = US_DIESEL_STATE_CODES.map((code) => {
        const priced = statePumpFromEiaSnapshot(snapshot, code);
        return rowFromPump({
            stateCode: code,
            pumpPrice: priced.pump,
            change7d: priced.change7d,
            source: 'eia_fallback',
            asOfDate: snapshot.asOfDate,
            syncedAt,
        });
    });
    const national = nationalPumpFromEiaSnapshot(snapshot);
    rows.push(
        rowFromPump({
            stateCode: 'US',
            pumpPrice: national.pump,
            change7d: national.change7d,
            source: 'eia_fallback',
            asOfDate: snapshot.asOfDate,
            syncedAt,
        }),
    );
    return { rows, nationalWeekChange: national.change7d };
}

async function attachSevenDayChange(
    admin: SupabaseClient | null,
    rows: StateDieselPriceRow[],
): Promise<StateDieselPriceRow[]> {
    if (!admin) {
        return rows;
    }
    const asOf = rows[0]?.asOfDate;
    if (!asOf) {
        return rows;
    }
    const priorDate = new Date(`${asOf}T00:00:00Z`);
    priorDate.setUTCDate(priorDate.getUTCDate() - 7);
    const priorIso = priorDate.toISOString().slice(0, 10);
    const { data } = await admin
        .from('state_diesel_prices')
        .select('state_code, pump_price, as_of_date')
        .lte('as_of_date', priorIso)
        .order('as_of_date', { ascending: false })
        .limit(120);
    if (!data?.length) {
        return rows;
    }
    const priorByState = new Map<string, number>();
    for (const row of data as Array<{ state_code: string; pump_price: number }>) {
        if (!priorByState.has(row.state_code)) {
            priorByState.set(row.state_code, Number(row.pump_price));
        }
    }
    return rows.map((row) => {
        if (row.change7d != null) {
            return row;
        }
        const prior = priorByState.get(row.stateCode);
        return prior == null ? row : { ...row, change7d: roundDieselPrice(row.pumpPrice - prior) };
    });
}

export async function collectStateDieselRows(
    options: { fetchImpl?: typeof fetch; env?: SyncEnv } = {},
): Promise<{ rows: StateDieselPriceRow[]; source: DieselPriceSource; nationalWeekChange: number | null } | null> {
    const fetchImpl = options.fetchImpl ?? fetch;
    const env = options.env ?? {
        OILPRICE_API_KEY: process.env.OILPRICE_API_KEY,
        OILPRICEAPI_KEY: process.env.OILPRICEAPI_KEY,
    };
    const oilRows = await quotesFromOilPrice(fetchImpl, env);
    if (oilRows) {
        const eia = await fetchEiaRegionalDieselSnapshot(fetchImpl);
        const nationalWeekChange = eia ? nationalPumpFromEiaSnapshot(eia).change7d : null;
        if (eia) {
            const national = oilRows.find((row) => row.stateCode === 'US');
            if (national && national.source !== 'oilpriceapi') {
                national.pumpPrice = eia.regions.US.price;
                national.netAfterIfta = eia.regions.US.price;
                national.asOfDate = eia.asOfDate;
                national.source = 'eia_fallback';
            } else if (national) {
                national.pumpPrice = eia.regions.US.price;
                national.netAfterIfta = eia.regions.US.price;
            }
        }
        return { rows: oilRows, source: 'oilpriceapi', nationalWeekChange };
    }
    const fallback = await quotesFromEiaFallback(fetchImpl);
    if (!fallback) {
        return null;
    }
    return { rows: fallback.rows, source: 'eia_fallback', nationalWeekChange: fallback.nationalWeekChange };
}

export async function persistStateDieselRows(admin: SupabaseClient, rows: StateDieselPriceRow[], manual: boolean): Promise<void> {
    const payload = rows.map((row) => ({
        state_code: row.stateCode,
        as_of_date: row.asOfDate,
        pump_price: row.pumpPrice,
        ifta_tax_rate: row.iftaTaxRate,
        net_after_ifta: row.netAfterIfta,
        change_7d: row.change7d,
        source: row.source,
        synced_at: row.syncedAt,
    }));
    const { error } = await admin.from('state_diesel_prices').upsert(payload, { onConflict: 'state_code,as_of_date' });
    if (error) {
        throw new Error('Failed to store diesel prices.');
    }
    const syncedAt = rows[0]?.syncedAt ?? new Date().toISOString();
    const clock = await readSyncClock(admin);
    const { error: stateError } = await admin.from('diesel_price_sync_state').upsert({
        id: true,
        last_synced_at: syncedAt,
        last_manual_sync_at: manual ? syncedAt : clock.lastManualSyncAt,
        last_source: rows[0]?.source ?? null,
        last_as_of_date: rows[0]?.asOfDate ?? null,
        updated_at: syncedAt,
    });
    if (stateError) {
        throw new Error('Failed to store diesel sync status.');
    }
}

export async function readLatestStateDieselSnapshot(client: SupabaseClient): Promise<DieselPriceSnapshot | null> {
    const { data, error } = await client
        .from('state_diesel_prices')
        .select('state_code, as_of_date, pump_price, ifta_tax_rate, net_after_ifta, change_7d, source, synced_at')
        .order('as_of_date', { ascending: false })
        .limit(120);
    if (error || !data?.length) {
        return null;
    }
    const latestDate = (data[0] as { as_of_date: string }).as_of_date;
    const rows = (data as Array<Record<string, unknown>>)
        .filter((row) => row.as_of_date === latestDate)
        .map((row) => ({
            stateCode: String(row.state_code),
            pumpPrice: Number(row.pump_price),
            iftaTaxRate: Number(row.ifta_tax_rate),
            netAfterIfta: Number(row.net_after_ifta),
            change7d: row.change_7d == null ? null : Number(row.change_7d),
            source: row.source === 'oilpriceapi' ? 'oilpriceapi' : 'eia_fallback',
            asOfDate: String(row.as_of_date),
            syncedAt: String(row.synced_at),
        })) satisfies StateDieselPriceRow[];
    return buildSnapshotFromRows(rows, rows.find((row) => row.stateCode === 'US')?.change7d ?? null);
}

export async function readSyncClock(client: SupabaseClient): Promise<{ lastSyncedAt: string | null; lastManualSyncAt: string | null }> {
    const { data } = await client.from('diesel_price_sync_state').select('last_synced_at, last_manual_sync_at').eq('id', true).maybeSingle();
    return {
        lastSyncedAt: (data as { last_synced_at?: string | null } | null)?.last_synced_at ?? null,
        lastManualSyncAt: (data as { last_manual_sync_at?: string | null } | null)?.last_manual_sync_at ?? null,
    };
}

export async function syncStateDieselPrices(
    admin: SupabaseClient | null,
    options: { now?: Date; fetchImpl?: typeof fetch; env?: SyncEnv; manual?: boolean } = {},
): Promise<SyncStateDieselResult> {
    const now = options.now ?? new Date();
    if (options.manual && admin) {
        const clock = await readSyncClock(admin);
        const remaining = refreshCooldownRemainingMs(clock.lastManualSyncAt, now);
        if (remaining > 0) {
            const existing = await readLatestStateDieselSnapshot(admin);
            if (existing) {
                return { ok: true, snapshot: existing, skipped: true, cooldownMs: remaining };
            }
            return { ok: false, error: 'Diesel prices were refreshed recently. Try again in a few minutes.', status: 429, cooldownMs: remaining };
        }
    }

    const collected = await collectStateDieselRows({ fetchImpl: options.fetchImpl, env: options.env });
    if (!collected) {
        return { ok: false, error: 'Diesel prices are unavailable right now.', status: 502 };
    }
    const rows = await attachSevenDayChange(admin, collected.rows);
    if (admin) {
        try {
            await persistStateDieselRows(admin, rows, Boolean(options.manual));
        } catch {
            // Preview still works from the live snapshot if persistence is unavailable.
        }
    }
    const snapshot = buildSnapshotFromRows(rows, collected.nationalWeekChange);
    if (!snapshot) {
        return { ok: false, error: 'Diesel prices are unavailable right now.', status: 502 };
    }
    return { ok: true, snapshot };
}

export async function loadDieselPriceSnapshot(
    reader: SupabaseClient | null,
    admin: SupabaseClient | null,
    options: { fetchImpl?: typeof fetch; env?: SyncEnv } = {},
): Promise<SyncStateDieselResult> {
    if (reader) {
        const existing = await readLatestStateDieselSnapshot(reader);
        if (existing) {
            return { ok: true, snapshot: existing };
        }
    }
    return syncStateDieselPrices(admin, options);
}
