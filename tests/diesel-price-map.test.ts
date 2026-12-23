import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { UsStateChoroplethMap } from '../components/maps/UsStateChoroplethMap';
import { DieselPriceMapTab } from '../components/fuel/diesel-price-map-tab';
import { FuelScreen } from '../components/fuel/fuel-screen';
import { decideAccess, isPublicPath } from '../lib/auth/access';
import { dieselFillColor, netAfterIfta, refreshCooldownRemainingMs, tierBreaksForMode } from '../lib/fuel/diesel-price-math';
import { parseEiaGasdieselHtmlDieselRegions, statePumpFromEiaSnapshot } from '../lib/fuel/eia-regional-diesel';
import { batchedOilPriceCodes, parseOilPriceLatestPayload } from '../lib/fuel/oilprice-diesel';
import { rankedStates } from '../lib/fuel/diesel-price-view';
import { collectStateDieselRows, syncStateDieselPrices } from '../lib/fuel/sync-state-diesel';
import type { DieselPriceSnapshot } from '../lib/fuel/state-diesel-types';

const root = process.cwd();

function read(relativePath: string) {
    return readFileSync(path.join(root, relativePath), 'utf8');
}

function sampleSnapshot(): DieselPriceSnapshot {
    const syncedAt = '2026-12-22T11:00:00.000Z';
    const states = [
        { stateCode: 'OK', pumpPrice: 4.39, iftaTaxRate: 0.19, netAfterIfta: 4.2, change7d: -0.04, source: 'eia_fallback' as const, asOfDate: '2026-12-21', syncedAt },
        { stateCode: 'TN', pumpPrice: 4.49, iftaTaxRate: 0.27, netAfterIfta: 4.22, change7d: -0.18, source: 'eia_fallback' as const, asOfDate: '2026-12-21', syncedAt },
        { stateCode: 'CA', pumpPrice: 6.798, iftaTaxRate: 0.979, netAfterIfta: 5.819, change7d: -0.12, source: 'eia_fallback' as const, asOfDate: '2026-12-21', syncedAt },
        { stateCode: 'TX', pumpPrice: 4.405, iftaTaxRate: 0.2, netAfterIfta: 4.205, change7d: -0.03, source: 'eia_fallback' as const, asOfDate: '2026-12-21', syncedAt },
    ];
    return {
        asOfDate: '2026-12-21',
        syncedAt,
        source: 'eia_fallback',
        nationalWeekChange: -0.229,
        national: { stateCode: 'US', pumpPrice: 4.786, iftaTaxRate: 0, netAfterIfta: 4.786, change7d: -0.229, source: 'eia_fallback', asOfDate: '2026-12-21', syncedAt },
        states,
    };
}

test('net after IFTA subtracts the state diesel tax from the pump price', () => {
    assert.equal(netAfterIfta(4.49, 'TN'), 4.22);
    assert.equal(netAfterIfta(4.786, 'US'), 4.786);
    const pumpBreaks = tierBreaksForMode('pump', 4.786, 4.4);
    const netBreaks = tierBreaksForMode('net', 4.786, 4.4);
    assert.equal(pumpBreaks.cheapMax, 4.4);
    assert.ok(netBreaks.cheapMax < pumpBreaks.cheapMax);
    assert.equal(dieselFillColor(4.39), '#00ab55');
    assert.equal(dieselFillColor(5.3), '#e7515a');
});

test('ranked lists follow pump versus net mode', () => {
    const snapshot = sampleSnapshot();
    assert.equal(rankedStates(snapshot, 'pump', 'low')[0]?.stateCode, 'OK');
    assert.equal(rankedStates(snapshot, 'net', 'high')[0]?.stateCode, 'CA');
});

test('OilPriceAPI batches stay within the free daily request budget', () => {
    const batches = batchedOilPriceCodes();
    assert.ok(batches.length <= 3);
    assert.ok(batches.every((batch) => batch.length <= 26));
    const parsed = parseOilPriceLatestPayload({
        data: {
            prices: [
                { code: 'DIESEL_RETAIL_STATE_TX_USD', price: 4.405, as_of: '2026-12-22T12:00:00Z' },
                { code: 'DIESEL_RETAIL_USD', price: 4.786, as_of: '2026-12-21T12:00:00Z' },
            ],
        },
    });
    assert.equal(parsed[0]?.stateCode, 'TX');
    assert.equal(parsed[1]?.stateCode, 'US');
});

test('EIA diesel HTML fallback reads regional weekly prices after the diesel chart title', () => {
    const html = `
      <caption>U.S. On-Highway Diesel Fuel Prices</caption>
      name: 'U.S.', data: [[Date.UTC(2026, 11, 21), 3.324]]
      text: 'On-Highway Diesel Fuel Prices'
      name: 'U.S.', data: [[Date.UTC(2026, 11, 21), 4.786],[Date.UTC(2026, 11, 14), 5.015]]
      name: 'East Coast', data: [[Date.UTC(2026, 11, 21), 4.955],[Date.UTC(2026, 11, 14), 5.100]]
      name: 'New England', data: [[Date.UTC(2026, 11, 21), 5.404],[Date.UTC(2026, 11, 14), 5.500]]
      name: 'Central Atlantic', data: [[Date.UTC(2026, 11, 21), 5.469],[Date.UTC(2026, 11, 14), 5.600]]
      name: 'Lower Atlantic', data: [[Date.UTC(2026, 11, 21), 4.718],[Date.UTC(2026, 11, 14), 4.800]]
      name: 'Midwest', data: [[Date.UTC(2026, 11, 21), 4.603],[Date.UTC(2026, 11, 14), 4.700]]
      name: 'Gulf Coast', data: [[Date.UTC(2026, 11, 21), 4.438],[Date.UTC(2026, 11, 14), 4.500]]
      name: 'Rocky Mountain', data: [[Date.UTC(2026, 11, 21), 4.695],[Date.UTC(2026, 11, 14), 4.800]]
      name: 'West Coast', data: [[Date.UTC(2026, 11, 21), 5.680],[Date.UTC(2026, 11, 14), 5.800]]
      name: 'California', data: [[Date.UTC(2026, 11, 21), 6.293],[Date.UTC(2026, 11, 14), 6.522]]
    `;
    const snapshot = parseEiaGasdieselHtmlDieselRegions(html);
    assert.equal(snapshot?.regions.US.price, 4.786);
    assert.equal(snapshot?.asOfDate, '2026-12-21');
    const oklahoma = statePumpFromEiaSnapshot(snapshot!, 'OK');
    assert.ok(oklahoma.pump < 4.7);
    assert.ok((oklahoma.change7d ?? 0) < 0);
});

test('manual refresh cooldown is 15 minutes', () => {
    const now = new Date('2026-12-22T12:00:00Z');
    assert.equal(refreshCooldownRemainingMs(null, now), 0);
    assert.equal(refreshCooldownRemainingMs('2026-12-22T11:50:00Z', now), 5 * 60 * 1000);
    assert.equal(refreshCooldownRemainingMs('2026-12-22T11:40:00Z', now), 0);
});

const EIA_DIESEL_HTML = `
      text: 'On-Highway Diesel Fuel Prices'
      name: 'U.S.', data: [[Date.UTC(2026, 11, 21), 4.786],[Date.UTC(2026, 11, 14), 5.015]]
      name: 'East Coast', data: [[Date.UTC(2026, 11, 21), 4.955],[Date.UTC(2026, 11, 14), 5.100]]
      name: 'New England', data: [[Date.UTC(2026, 11, 21), 5.404],[Date.UTC(2026, 11, 14), 5.500]]
      name: 'Central Atlantic', data: [[Date.UTC(2026, 11, 21), 5.469],[Date.UTC(2026, 11, 14), 5.600]]
      name: 'Lower Atlantic', data: [[Date.UTC(2026, 11, 21), 4.718],[Date.UTC(2026, 11, 14), 4.800]]
      name: 'Midwest', data: [[Date.UTC(2026, 11, 21), 4.603],[Date.UTC(2026, 11, 14), 4.700]]
      name: 'Gulf Coast', data: [[Date.UTC(2026, 11, 21), 4.438],[Date.UTC(2026, 11, 14), 4.500]]
      name: 'Rocky Mountain', data: [[Date.UTC(2026, 11, 21), 4.695],[Date.UTC(2026, 11, 14), 4.800]]
      name: 'West Coast', data: [[Date.UTC(2026, 11, 21), 5.680],[Date.UTC(2026, 11, 14), 5.800]]
      name: 'California', data: [[Date.UTC(2026, 11, 21), 6.293],[Date.UTC(2026, 11, 14), 6.522]]
    `;

test('sync falls back to EIA when OilPriceAPI is unset and honors cooldown', async () => {
    const html = EIA_DIESEL_HTML;
    const fetchImpl = (async () => ({ ok: true, text: async () => html, json: async () => ({}) })) as unknown as typeof fetch;
    const collected = await collectStateDieselRows({ fetchImpl, env: {} });
    assert.equal(collected?.source, 'eia_fallback');
    assert.equal(collected?.rows.find((row) => row.stateCode === 'US')?.pumpPrice, 4.786);
    assert.equal(collected?.rows.length, 52);

    const admin = {
        from(table: string) {
            if (table === 'diesel_price_sync_state') {
                return {
                    select() {
                        return {
                            eq() {
                                return {
                                    maybeSingle: async () => ({ data: { last_synced_at: '2026-12-22T11:55:00Z', last_manual_sync_at: '2026-12-22T11:55:00Z' } }),
                                };
                            },
                        };
                    },
                };
            }
            return {
                select() {
                    return {
                        order() {
                            return {
                                limit: async () => ({
                                    data: [
                                        {
                                            state_code: 'US',
                                            as_of_date: '2026-12-21',
                                            pump_price: 4.786,
                                            ifta_tax_rate: 0,
                                            net_after_ifta: 4.786,
                                            change_7d: -0.229,
                                            source: 'eia_fallback',
                                            synced_at: '2026-12-22T11:55:00Z',
                                        },
                                    ],
                                    error: null,
                                }),
                            };
                        },
                    };
                },
            };
        },
    };
    const cooled = await syncStateDieselPrices(admin as never, {
        now: new Date('2026-12-22T12:00:00Z'),
        manual: true,
        fetchImpl,
        env: {},
    });
    assert.equal(cooled.ok, true);
    if (cooled.ok) {
        assert.equal(cooled.skipped, true);
    }
});

test('diesel map UI renders Figma copy and keeps internal terms out of the client', () => {
    const html = renderToStaticMarkup(createElement(DieselPriceMapTab, { snapshot: sampleSnapshot() }));
    assert.match(html, /US National Average/);
    assert.match(html, /Pump Price/);
    assert.match(html, /Net After IFTA Tax/);
    assert.match(html, /Top 5 Lowest Diesel Prices/);
    assert.match(html, /Top 5 Highest Diesel Prices/);
    assert.match(html, /Daily state retail diesel averages/);
    assert.doesNotMatch(html, /\b(tenant|RLS|Postgres|Supabase|Landstar)\b/i);
    assert.doesNotMatch(html, /Loading\.\.\./);

    const page = renderToStaticMarkup(createElement(FuelScreen, { snapshot: sampleSnapshot() }));
    assert.match(page, /Diesel Price Map/);
    assert.match(page, /Mileage Report/);
    assert.match(page, /Fuel Card Imports/);

    const map = renderToStaticMarkup(
        createElement(UsStateChoroplethMap, {
            stateData: { TN: { value: 4.49 } },
            getFillColor: () => '#a3d977',
            selectedState: 'TN',
            showLabels: true,
        }),
    );
    assert.match(map, /Tennessee \(TN\)/);
    assert.match(map, /#4361ee/);
});

test('cron diesel route is reachable without a user session and vercel schedules 6 AM ET', () => {
    assert.equal(isPublicPath('/api/cron/sync-diesel-prices'), true);
    assert.equal(decideAccess({ authenticated: false, role: null, pathname: '/api/cron/sync-diesel-prices' }).allow, true);
    const vercel = JSON.parse(read('vercel.json')) as { crons: { path: string; schedule: string }[] };
    assert.ok(vercel.crons.some((cron) => cron.path === '/api/cron/sync-diesel-prices' && cron.schedule === '0 11 * * *'));
    assert.match(read('package.json'), /tests\/diesel-price-map\.test\.ts/);
});

test('tenant diesel map preferences isolate Tenant A from Tenant B', async () => {
    const db = new PGlite({ extensions: { pgcrypto } });
    try {
        await db.exec(read('supabase/tests/bootstrap_auth_stub.sql'));
        await db.exec(read('supabase/migrations/20261217183000_create_tenants.sql'));
        await db.exec(read('supabase/migrations/20261218043000_create_user_access.sql'));
        await db.exec(read('supabase/migrations/20271223120000_create_state_diesel_prices.sql'));

        await db.exec(`
          INSERT INTO auth.users (id, email) VALUES
            ('00000000-0000-4000-8000-0000000000a1', 'owner-a@dashve.test'),
            ('00000000-0000-4000-8000-0000000000a4', 'owner-b@dashve.test');
          INSERT INTO public.tenants (id, name, slug) VALUES
            ('00000000-0000-4000-8000-0000000000b1', 'Tenant A Freight', 'tenant-a'),
            ('00000000-0000-4000-8000-0000000000b2', 'Tenant B Freight', 'tenant-b');
          INSERT INTO public.tenant_memberships (tenant_id, user_id, role, status) VALUES
            ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000a1', 'tenant_owner', 'active'),
            ('00000000-0000-4000-8000-0000000000b2', '00000000-0000-4000-8000-0000000000a4', 'tenant_owner', 'active');
          INSERT INTO public.tenant_diesel_map_preferences (tenant_id, price_mode) VALUES
            ('00000000-0000-4000-8000-0000000000b1', 'pump'),
            ('00000000-0000-4000-8000-0000000000b2', 'net');
        `);

        await db.exec(`
          BEGIN;
          SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
          SET LOCAL ROLE authenticated;
        `);
        const visible = await db.query<{ tenant_id: string; price_mode: string }>('SELECT tenant_id, price_mode FROM public.tenant_diesel_map_preferences');
        assert.equal(visible.rows.length, 1);
        assert.equal(visible.rows[0]?.tenant_id, '00000000-0000-4000-8000-0000000000b1');

        await assert.rejects(
            () =>
                db.exec(
                    `INSERT INTO public.tenant_diesel_map_preferences (tenant_id, price_mode)
                     VALUES ('00000000-0000-4000-8000-0000000000b2', 'pump')`,
                ),
            /row-level security|policy/i,
        );
        await db.exec('ROLLBACK');
    } finally {
        await db.close();
    }
});
