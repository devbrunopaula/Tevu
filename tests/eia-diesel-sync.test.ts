import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { GET as syncEiaDieselCron } from '../app/api/cron/sync-eia-diesel/route';
import { authorizeCronRequest, readCronBearerToken } from '../lib/cron/authorize';
import {
    buildEiaApiUrl,
    dieselRetentionCutoffDate,
    mapRowsToUpsertPayload,
    parseEiaGasdieselHtmlUsSeries,
    parseEiaV2WeeklyDieselResponse,
} from '../lib/fuel/eia-diesel-sync';
import { buildNationalDieselBenchmark, getNationalDieselPricesFromDb, REFERENCE_NATIONAL_DIESEL_SERIES } from '../lib/fuel/national-diesel-benchmark';
import { syncNationalDieselPrices } from '../lib/fuel/sync-national-diesel';

const root = process.cwd();

function readSql(relativePath: string) {
    return readFileSync(path.join(root, relativePath), 'utf8');
}

test('cron route rejects missing or invalid CRON_SECRET bearer outside dev', async () => {
    const previousNode = process.env.NODE_ENV;
    const previousVercel = process.env.VERCEL_ENV;
    const previousSecret = process.env.CRON_SECRET;
    process.env.NODE_ENV = 'production';
    process.env.VERCEL_ENV = 'production';
    process.env.CRON_SECRET = 'unit-cron-secret';
    try {
        const missing = authorizeCronRequest(new Request('http://localhost/api/cron/sync-eia-diesel'));
        assert.equal(missing?.status, 401);

        const bad = authorizeCronRequest(
            new Request('http://localhost/api/cron/sync-eia-diesel', {
                headers: { authorization: 'Bearer wrong-secret' },
            }),
        );
        assert.equal(bad?.status, 401);

        const good = authorizeCronRequest(
            new Request('http://localhost/api/cron/sync-eia-diesel', {
                headers: { authorization: 'Bearer unit-cron-secret' },
            }),
        );
        assert.equal(good, null);

        const routeDenied = await syncEiaDieselCron(new Request('http://localhost/api/cron/sync-eia-diesel'));
        assert.equal(routeDenied.status, 401);
    } finally {
        process.env.NODE_ENV = previousNode;
        process.env.VERCEL_ENV = previousVercel;
        process.env.CRON_SECRET = previousSecret;
    }
});

test('cron route fails closed when CRON_SECRET is unset in production', async () => {
    const previousNode = process.env.NODE_ENV;
    const previousVercel = process.env.VERCEL_ENV;
    const previousSecret = process.env.CRON_SECRET;
    process.env.NODE_ENV = 'production';
    process.env.VERCEL_ENV = 'production';
    delete process.env.CRON_SECRET;
    try {
        const denied = await syncEiaDieselCron(new Request('http://localhost/api/cron/sync-eia-diesel'));
        assert.equal(denied.status, 401);
        assert.equal(readCronBearerToken(new Request('http://localhost', { headers: { authorization: 'Bearer x' } })), 'x');
    } finally {
        process.env.NODE_ENV = previousNode;
        process.env.VERCEL_ENV = previousVercel;
        process.env.CRON_SECRET = previousSecret;
    }
});

test('EIA v2 response maps to weekly upsert rows', () => {
    const sample = {
        response: {
            data: [
                { period: '2025-12-15', value: '3.940', series: 'EMD_EPD2D_PTE_NUS_DPG' },
                { period: '2025-12-08', value: '3.912', series: 'EMD_EPD2D_PTE_NUS_DPG' },
            ],
        },
    };
    const parsed = parseEiaV2WeeklyDieselResponse(sample);
    assert.equal(parsed.length, 2);
    assert.equal(parsed[0]?.weekDate, '2025-12-15');
    assert.equal(parsed[0]?.pricePerGallon, 3.94);

    const fetchedAt = new Date('2026-01-01T00:00:00.000Z');
    const payload = mapRowsToUpsertPayload(parsed, fetchedAt);
    assert.equal(payload[0]?.week_date, '2025-12-15');
    assert.equal(payload[0]?.price_per_gallon, 3.94);
    assert.equal(payload[0]?.source, 'EIA');
    assert.equal(payload[0]?.fetched_at, fetchedAt.toISOString());
    assert.match(buildEiaApiUrl('abc'), /api_key=abc/);
});

test('gasdiesel HTML fallback extracts U.S. weekly diesel points', () => {
    const html = `series: [{ name: 'U.S.', data: [[Date.UTC(2025, 11, 15), 3.940],[Date.UTC(2025, 11, 8), 3.912]] }]`;
    const rows = parseEiaGasdieselHtmlUsSeries(html);
    assert.equal(rows[0]?.weekDate, '2025-12-15');
    assert.equal(rows[0]?.pricePerGallon, 3.94);
});

test('diesel retention cutoff is two years before reference UTC date', () => {
    assert.equal(dieselRetentionCutoffDate(new Date('2026-06-15T12:00:00Z')), '2024-06-15');
});

test('syncNationalDieselPrices upserts and prunes using retention cutoff', async () => {
    const deletedCutoffs: string[] = [];
    const admin = {
        from(table: string) {
            assert.equal(table, 'national_diesel_prices');
            return {
                upsert() {
                    return Promise.resolve({ error: null });
                },
                delete() {
                    return {
                        lt(_column: string, cutoff: string) {
                            deletedCutoffs.push(cutoff);
                            return {
                                select() {
                                    return Promise.resolve({ data: [{ week_date: '2023-01-01' }, { week_date: '2023-02-01' }], error: null });
                                },
                            };
                        },
                    };
                },
            };
        },
    };

    const fetchImpl = async () =>
        ({
            ok: true,
            json: async () => ({
                response: { data: [{ period: '2025-12-15', value: '3.940' }] },
            }),
        }) as Response;

    const result = await syncNationalDieselPrices(admin as never, {
        now: new Date('2026-01-10T00:00:00Z'),
        fetchImpl,
        env: { EIA_API_KEY: 'test-key' },
    });

    assert.equal(result.ok, true);
    if (result.ok) {
        assert.equal(result.upsertedCount, 1);
        assert.equal(result.prunedCount, 2);
        assert.equal(result.latestWeekDate, '2025-12-15');
        assert.equal(result.latestPrice, 3.94);
    }
    assert.deepEqual(deletedCutoffs, ['2024-01-10']);
});

test('national diesel benchmark falls back to reference series when table is empty', async () => {
    const supabase = {
        from() {
            return {
                select() {
                    return {
                        order() {
                            return {
                                limit() {
                                    return Promise.resolve({ data: [], error: null });
                                },
                            };
                        },
                    };
                },
            };
        },
    };

    const benchmark = await getNationalDieselPricesFromDb(supabase as never);
    assert.equal(benchmark.source, 'reference');
    assert.equal(benchmark.latestPrice, REFERENCE_NATIONAL_DIESEL_SERIES[REFERENCE_NATIONAL_DIESEL_SERIES.length - 1]?.pricePerGallon);
    assert.ok(benchmark.comparison.week.priorPrice !== null);
});

test('buildNationalDieselBenchmark computes week-over-week change', () => {
    const benchmark = buildNationalDieselBenchmark(
        [
            { weekDate: '2025-12-15', pricePerGallon: 4 },
            { weekDate: '2025-12-08', pricePerGallon: 3.5 },
        ],
        'database',
    );
    assert.equal(benchmark.latestPrice, 4);
    assert.equal(benchmark.comparison.week.priorPrice, 3.5);
    assert.equal(benchmark.comparison.week.changeDollars, 0.5);
});

test('national diesel migration enables authenticated read-only RLS', async () => {
    const db = new PGlite({ extensions: { pgcrypto } });
    try {
        await db.exec(readSql('supabase/tests/bootstrap_auth_stub.sql'));
        await db.exec(readSql('supabase/migrations/20270103120000_create_national_diesel_prices.sql'));

        const forced = await db.query<{ n: number }>(
            `SELECT count(*)::int AS n
             FROM pg_catalog.pg_class AS relation
             JOIN pg_catalog.pg_namespace AS namespace ON namespace.oid = relation.relnamespace
             WHERE namespace.nspname = 'public'
               AND relation.relname = 'national_diesel_prices'
               AND relation.relrowsecurity
               AND relation.relforcerowsecurity`,
        );
        const policies = await db.query<{ polname: string }>(
            `SELECT policy.polname
             FROM pg_catalog.pg_policy AS policy
             JOIN pg_catalog.pg_class AS relation ON relation.oid = policy.polrelid
             JOIN pg_catalog.pg_namespace AS namespace ON namespace.oid = relation.relnamespace
             WHERE namespace.nspname = 'public' AND relation.relname = 'national_diesel_prices'`,
        );
        assert.equal(forced.rows[0]?.n, 1);
        assert.ok(policies.rows.some((row) => row.polname === 'national_diesel_prices_select_authenticated'));
    } finally {
        await db.close();
    }
});