import assert from 'node:assert/strict';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime.js';
import { PathnameContext, SearchParamsContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime.js';
import { MarketplaceCatalog } from '../components/settings/marketplace/marketplace-catalog';
import { MotiveDetail } from '../components/settings/marketplace/motive-detail';
import { canAccessPath } from '../lib/auth/access';
import { denyHiddenIntegration, denyManage, type MarketplaceActor } from '../lib/integrations/access';
import { decryptSecret, encryptSecret, readIntegrationsEncryptionKey } from '../lib/integrations/crypto';
import { createMotiveOAuthState, verifyMotiveOAuthState } from '../lib/integrations/oauth-state';
import {
    canManageIntegrations,
    canOpenIntegration,
    canSeeMarketplace,
    visibleIntegrations,
} from '../lib/integrations/registry';
import { DEFAULT_MOTIVE_SYNC_SETTINGS } from '../lib/integrations/sync-settings';
import type { TenantIntegrationPublic } from '../lib/integrations/store';

const root = process.cwd();
const KEY = Buffer.alloc(32, 7);

function read(relativePath: string) {
    return readFileSync(path.join(root, relativePath), 'utf8');
}

function actor(partial: Partial<MarketplaceActor> & Pick<MarketplaceActor, 'role' | 'operatingMode'>): MarketplaceActor {
    return {
        userId: '00000000-0000-4000-8000-0000000000a1',
        tenantId: '00000000-0000-4000-8000-0000000000b1',
        ...partial,
    };
}

test('marketplace catalog hides ELD apps unless the company is own authority', () => {
    assert.equal(canSeeMarketplace('driver'), false);
    assert.equal(canSeeMarketplace('dispatcher'), true);
    assert.equal(canManageIntegrations('dispatcher'), false);
    assert.equal(canManageIntegrations('tenant_owner'), true);

    const leased = visibleIntegrations({ role: 'tenant_owner', operatingMode: 'leased_on' }).map((item) => item.slug);
    const owned = visibleIntegrations({ role: 'tenant_owner', operatingMode: 'own_authority' }).map((item) => item.slug);
    assert.equal(leased.includes('motive'), false);
    assert.equal(leased.includes('samsara'), false);
    assert.equal(leased.includes('quickbooks'), true);
    assert.equal(owned.includes('motive'), true);
    assert.equal(owned.includes('samsara'), true);
    assert.deepEqual(visibleIntegrations({ role: 'driver', operatingMode: 'own_authority' }), []);
    assert.equal(canOpenIntegration({ slug: 'motive', role: 'tenant_owner', operatingMode: 'leased_on' }), false);
    assert.equal(canOpenIntegration({ slug: 'motive', role: 'dispatcher', operatingMode: 'own_authority' }), true);
});

test('leased-on Motive APIs return 404 and office staff cannot manage connections', () => {
    const leasedOwner = actor({ role: 'tenant_owner', operatingMode: 'leased_on' });
    const ownedDispatcher = actor({ role: 'dispatcher', operatingMode: 'own_authority' });
    const ownedOwner = actor({ role: 'tenant_owner', operatingMode: 'own_authority' });

    assert.deepEqual(denyHiddenIntegration(leasedOwner, 'motive'), { status: 404, error: 'Integration not found.' });
    assert.equal(denyHiddenIntegration(ownedOwner, 'motive'), null);
    assert.deepEqual(denyManage(ownedDispatcher), { status: 403, error: 'Only the company owner can change this connection.' });
    assert.equal(denyManage(ownedOwner), null);

    assert.equal(canAccessPath('driver', '/settings/marketplace'), false);
    assert.equal(canAccessPath('driver', '/settings/marketplace/motive'), false);
    assert.equal(canAccessPath('driver', '/api/integrations/motive/connect'), false);
    assert.equal(canAccessPath('dispatcher', '/settings/marketplace'), true);
    assert.equal(canAccessPath('tenant_owner', '/api/integrations/motive/sync'), true);

    for (const file of [
        'app/api/integrations/motive/connect/route.ts',
        'app/api/integrations/motive/callback/route.ts',
        'app/api/integrations/motive/sync/route.ts',
        'app/api/integrations/motive/disconnect/route.ts',
        'app/api/integrations/motive/settings/route.ts',
        'app/(defaults)/settings/marketplace/[slug]/page.tsx',
    ]) {
        assert.match(read(file), /denyHiddenIntegration|canOpenIntegration/, file);
    }
});

test('Motive OAuth state is signed, bound to the session, and expires', () => {
    const now = new Date('2026-12-29T12:00:00.000Z');
    const state = createMotiveOAuthState({
        tenantId: 'tenant-a',
        userId: 'user-a',
        now,
        key: KEY,
    });
    const verified = verifyMotiveOAuthState(state, { tenantId: 'tenant-a', userId: 'user-a', now, key: KEY });
    assert.equal(verified?.tenantId, 'tenant-a');
    assert.equal(verifyMotiveOAuthState(state, { tenantId: 'tenant-b', userId: 'user-a', now, key: KEY }), null);
    assert.equal(verifyMotiveOAuthState(state, { tenantId: 'tenant-a', userId: 'user-b', now, key: KEY }), null);
    assert.equal(verifyMotiveOAuthState(`${state}x`, { tenantId: 'tenant-a', userId: 'user-a', now, key: KEY }), null);
    assert.equal(
        verifyMotiveOAuthState(state, {
            tenantId: 'tenant-a',
            userId: 'user-a',
            now: new Date(now.getTime() + 11 * 60 * 1000),
            key: KEY,
        }),
        null,
    );
});

test('integration tokens round-trip through AES-256-GCM', () => {
    const key = readIntegrationsEncryptionKey(KEY.toString('base64'));
    const encrypted = encryptSecret('motive-access-token', key);
    assert.equal(encrypted.startsWith('v1.'), true);
    assert.notEqual(encrypted.includes('motive-access-token'), true);
    assert.equal(decryptSecret(encrypted, key), 'motive-access-token');
    assert.throws(() => decryptSecret(encrypted, Buffer.alloc(32, 9)));
});

test('integrations marketplace migration is idempotent and isolates tenants', async () => {
    const db = new PGlite({ extensions: { pgcrypto } });
    try {
        await db.exec(read('supabase/tests/bootstrap_auth_stub.sql'));
        await db.exec(read('supabase/migrations/20261217183000_create_tenants.sql'));
        await db.exec(read('supabase/migrations/20261218043000_create_user_access.sql'));
        await db.exec(read('supabase/migrations/20270101120000_public_api_v1.sql'));
        await db.exec(read('supabase/migrations/20271226120000_create_equipment_maintenance.sql'));
        await db.exec(read('supabase/migrations/20271227120000_create_gps_breadcrumbs.sql'));
        await db.exec(read('supabase/migrations/20270202120000_create_fuel_purchases.sql'));
        await db.exec(read('supabase/migrations/20271228120000_integrations_marketplace.sql'));
        await db.exec(read('supabase/migrations/20271228120000_integrations_marketplace.sql'));
        await db.exec(read('supabase/tests/rls_integrations_marketplace.sql'));

        const forced = await db.query<{ n: number }>(
            `SELECT count(*)::int AS n
             FROM pg_catalog.pg_class AS relation
             JOIN pg_catalog.pg_namespace AS namespace ON namespace.oid = relation.relnamespace
             WHERE namespace.nspname = 'public'
               AND relation.relname IN ('tenant_integrations', 'integration_sync_logs')
               AND relation.relrowsecurity
               AND relation.relforcerowsecurity`,
        );
        assert.equal(forced.rows[0]?.n, 2);

        const leftover = await db.query<{ n: number }>('SELECT count(*)::int AS n FROM public.tenant_integrations');
        assert.equal(leftover.rows[0]?.n, 3);
    } finally {
        await db.close();
    }
});

function readNextBuiltCss() {
    const cssDir = path.join(root, '.next/static/css');
    const chunks = readdirSync(cssDir)
        .filter((name) => name.endsWith('.css'))
        .sort()
        .map((name) => readFileSync(path.join(cssDir, name), 'utf8'));
    assert.ok(chunks.length > 0, 'run next build before playwright screenshots');
    return chunks.join('\n');
}

const router = {
    back() {},
    forward() {},
    refresh() {},
    push() {},
    replace() {},
    prefetch() {},
};

function renderMarketplace(node: ReturnType<typeof createElement>, pathname: string, search = '') {
    return renderToStaticMarkup(
        createElement(
            PathnameContext.Provider,
            { value: pathname },
            createElement(
                SearchParamsContext.Provider,
                { value: new URLSearchParams(search) },
                createElement(AppRouterContext.Provider, { value: router as never }, node),
            ),
        ),
    );
}

test('playwright: marketplace catalog and Motive pages at desktop and mobile', async () => {
    const { chromium } = await import('playwright');
    const artifactDir = '/opt/cursor/artifacts';
    mkdirSync(artifactDir, { recursive: true });
    const css = readNextBuiltCss();
    const items = visibleIntegrations({ role: 'tenant_owner', operatingMode: 'own_authority' });
    const connected: TenantIntegrationPublic = {
        id: '00000000-0000-4000-8000-0000000000c1',
        tenantId: '00000000-0000-4000-8000-0000000000b1',
        provider: 'motive',
        status: 'connected',
        externalCompanyId: '42',
        externalCompanyName: 'Demo Fleet',
        scopes: [
            'companies.read',
            'vehicles.read',
            'locations.vehicle_locations_list',
            'ifta_reports.trips',
            'ifta_reports.summary',
            'fuel_purchases.read',
            'users.read',
            'hos_logs.available_time',
            'inspection_reports.read',
            'fault_codes.read',
        ],
        tokenExpiresAt: null,
        syncSettings: DEFAULT_MOTIVE_SYNC_SETTINGS,
        lastSyncedAt: '2026-12-29T14:04:00.000Z',
        connectedBy: '00000000-0000-4000-8000-0000000000a1',
        feedStatus: { vehicles: 'ok', ifta: 'not_in_plan' },
    };
    const syncLogsByFeed = {
        vehicles: { feed: 'vehicles', status: 'success', recordsUpserted: 1, finishedAt: '2026-12-29T14:04:00.000Z', error: null },
        locations: { feed: 'locations', status: 'success', recordsUpserted: 0, finishedAt: '2026-12-29T14:04:00.000Z', error: null },
        ifta: { feed: 'ifta', status: 'not_in_plan', recordsUpserted: 0, finishedAt: '2026-12-29T14:04:00.000Z', error: 'Not included in your Motive plan' },
    };

    const pages = [
        {
            name: 'marketplace-catalog-1440',
            width: 1440,
            height: 900,
            html: renderMarketplace(
                createElement(MarketplaceCatalog, { items, connections: [{ provider: 'motive', status: 'connected' }] }),
                '/settings/marketplace',
            ),
        },
        {
            name: 'marketplace-catalog-390',
            width: 390,
            height: 844,
            html: renderMarketplace(
                createElement(MarketplaceCatalog, { items, connections: [{ provider: 'motive', status: 'connected' }] }),
                '/settings/marketplace',
            ),
        },
        {
            name: 'motive-overview-1440',
            width: 1440,
            height: 900,
            html: renderMarketplace(
                createElement(MotiveDetail, { connection: connected, canManage: true, motiveConfigured: true }),
                '/settings/marketplace/motive',
            ),
        },
        {
            name: 'motive-configuration-connected-1440',
            width: 1440,
            height: 1600,
            html: renderMarketplace(
                createElement(MotiveDetail, {
                    connection: connected,
                    canManage: true,
                    motiveConfigured: true,
                    syncLogsByFeed,
                }),
                '/settings/marketplace/motive',
                'tab=configuration',
            ),
        },
        {
            name: 'motive-configuration-connected-390',
            width: 390,
            height: 1200,
            html: renderMarketplace(
                createElement(MotiveDetail, {
                    connection: connected,
                    canManage: true,
                    motiveConfigured: true,
                    syncLogsByFeed,
                }),
                '/settings/marketplace/motive',
                'tab=configuration',
            ),
        },
    ] as const;

    const browser = await chromium.launch();
    try {
        for (const shot of pages) {
            const htmlPath = path.join(root, `.tmp/${shot.name}.html`);
            mkdirSync(path.dirname(htmlPath), { recursive: true });
            writeFileSync(
                htmlPath,
                `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><style>${css}</style></head><body class="bg-[#fafafa] p-6">${shot.html}</body></html>`,
            );
            const page = await browser.newPage({ viewport: { width: shot.width, height: shot.height } });
            await page.goto(`file://${htmlPath}`);
            if (shot.name.startsWith('marketplace-catalog')) {
                assert.match(await page.locator('[data-marketplace-catalog]').innerText(), /Motive/);
                assert.match(await page.locator('[data-marketplace-catalog]').innerText(), /Coming Soon/);
            } else {
                assert.match(await page.locator('[data-motive-detail]').innerText(), /Motive/);
            }
            if (shot.name.startsWith('motive-configuration-connected')) {
                const text = await page.locator('[data-motive-data-permissions]').innerText();
                assert.match(text, /What Tevu receives from Motive/);
                assert.match(text, /Read-only access/);
                assert.match(text, /Not included in your Motive plan/);
                assert.match(text, /Waiting for data/);
                assert.doesNotMatch(text, /Not authorized/i);
            }
            await page.screenshot({ path: path.join(artifactDir, `${shot.name}.png`), fullPage: true });
            await page.close();
        }
    } finally {
        await browser.close();
    }
});
