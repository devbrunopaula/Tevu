import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ProfitMapScreen } from '../components/profit-map/profit-map-screen';
import { COST_PROFILE_DEFAULTS } from '../lib/cost-profile/defaults';
import { handleGetProfitMap } from '../lib/api/v1/handlers';
import { generateApiKey, newId } from '../lib/api/v1/keys';
import { MemoryApiStore } from '../lib/api/v1/memory-store';
import type { ApiKeyRecord, ApiScope } from '../lib/api/v1/types';
import { canAccessPath } from '../lib/auth/access';
import { buildProfitMapSnapshot, loadNetProfitCents, loadRpm } from '../lib/profit-map/aggregate';
import { parseProfitMapQuery } from '../lib/profit-map/query';
import { DEFAULT_PROFIT_MAP_TIERS, tiersFromCostProfile, toneForRpm } from '../lib/profit-map/tiers';
import type { ProfitMapLoad } from '../lib/profit-map/types';
import { openApiDocument } from '../lib/api/v1/openapi';
import { buildApiStatusPayload } from '../lib/api/v1/status';

const tenantA = '00000000-0000-4000-8000-0000000000b1';
const tenantB = '00000000-0000-4000-8000-0000000000b2';
const now = new Date('2026-12-24T15:00:00.000Z');

function load(partial: Partial<ProfitMapLoad> & Pick<ProfitMapLoad, 'id' | 'tenantId'>): ProfitMapLoad {
    return {
        status: 'delivered',
        originCity: 'Sweetwater',
        originState: 'FL',
        destinationCity: 'Orlando',
        destinationState: 'FL',
        pickupDate: '2026-12-10',
        deliveryDate: '2026-12-11',
        loadedMiles: 238,
        linehaulCents: 120000,
        fscCents: 0,
        accessorialsCents: 0,
        bcoGrossCents: 100000,
        rpm: 4.2,
        equipmentType: 'Dry Van',
        createdAt: '2026-12-10T12:00:00.000Z',
        ...partial,
    };
}

test('profit map tiers use saved cost profile values and defaults otherwise', () => {
    assert.equal(toneForRpm(3.82, 9, DEFAULT_PROFIT_MAP_TIERS), 'strong');
    assert.equal(toneForRpm(2.8, 2, DEFAULT_PROFIT_MAP_TIERS), 'average');
    assert.equal(toneForRpm(1.94, 1, DEFAULT_PROFIT_MAP_TIERS), 'weak');
    assert.equal(toneForRpm(null, 0, DEFAULT_PROFIT_MAP_TIERS), 'empty');
    const saved = tiersFromCostProfile({ ...COST_PROFILE_DEFAULTS, targetMarginPercent: 30 }, true);
    assert.equal(saved.source, 'cost_profile');
    assert.ok(saved.strongMinPerMile > saved.averageMinPerMile);
    assert.equal(tiersFromCostProfile(COST_PROFILE_DEFAULTS, false).strongMinPerMile, 3.25);
});

test('profit map aggregation ranks states, lanes, and keeps equipment filters', () => {
    const loads = [
        load({ id: '1', tenantId: tenantA, rpm: 4.24, bcoGrossCents: 100912, originCity: 'Sweetwater' }),
        load({ id: '2', tenantId: tenantA, rpm: 3.92, originCity: 'Miami', destinationCity: 'Atlanta', destinationState: 'GA', loadedMiles: 662, bcoGrossCents: 259504 }),
        load({ id: '3', tenantId: tenantA, rpm: 1.94, originCity: 'Newark', originState: 'NJ', destinationCity: 'Boston', destinationState: 'MA', bcoGrossCents: 40000, equipmentType: 'Reefer' }),
        load({ id: '4', tenantId: tenantB, rpm: 9.99, originState: 'TX', bcoGrossCents: 999999 }),
    ];
    const snapshot = buildProfitMapSnapshot({
        companyName: 'North Freight',
        loads: loads.filter((row) => row.tenantId === tenantA),
        query: parseProfitMapQuery({ mode: 'pickup', metric: 'rpm', range: '6m', state: 'FL' }),
        tiers: DEFAULT_PROFIT_MAP_TIERS,
        equipmentTypes: ['Dry Van', 'Reefer'],
        now,
    });
    assert.equal(snapshot.kpis.topEarningState?.code, 'FL');
    assert.equal(snapshot.kpis.lowestMarginState?.code, 'NJ');
    assert.equal(snapshot.inspector?.code, 'FL');
    assert.equal(snapshot.inspector?.loadCount, 2);
    assert.ok((snapshot.inspector?.lanes.length ?? 0) >= 1);
    assert.equal(snapshot.states.find((state) => state.code === 'FL')?.tone, 'strong');

    const reefers = buildProfitMapSnapshot({
        companyName: 'North Freight',
        loads: loads.filter((row) => row.tenantId === tenantA),
        query: parseProfitMapQuery({ equipment: 'Reefer', range: 'all' }),
        tiers: DEFAULT_PROFIT_MAP_TIERS,
        equipmentTypes: ['Dry Van', 'Reefer'],
        now,
    });
    assert.equal(reefers.kpis.loadsTotal, 1);
    assert.equal(reefers.states[0]?.code, 'NJ');
    assert.equal(loadRpm(loads[0]!), 4.24);
    assert.ok((loadNetProfitCents(loads[0]!, 2.5) ?? 0) > 0);
});

test('profit map screen renders approved copy for desktop and mobile', () => {
    const loads = [load({ id: '1', tenantId: tenantA })];
    const snapshot = buildProfitMapSnapshot({
        companyName: 'Varius Express Inc.',
        loads,
        query: parseProfitMapQuery({ state: 'FL' }),
        tiers: DEFAULT_PROFIT_MAP_TIERS,
        equipmentTypes: ['Dry Van', 'Reefer'],
        now,
    });
    const html = renderToStaticMarkup(
        createElement(ProfitMapScreen, {
            initialSnapshot: snapshot,
            loads,
            costProfile: COST_PROFILE_DEFAULTS,
            costProfileSaved: false,
        }),
    );
    assert.match(html, /Profit Map/);
    assert.match(html, /See which states and lanes actually make you money/);
    assert.match(html, /Tap any state to see lanes &amp; 6-month trend/);
    assert.match(html, /Pickup State/);
    assert.match(html, /Avg RPM/);
    assert.match(html, /All Equipment \(2\)/);
    assert.match(html, /tevu-page-title/);
    assert.match(html, /Dashboard/);
    assert.match(html, /U.S. Load Profitability by Pickup State/);
    assert.match(html, /View All 1 Florida Loads/);
    assert.match(html, /href="\/loads\?state=FL&amp;mode=pickup"/);
    assert.doesNotMatch(html, /Landstar|BCODash/);
    assert.doesNotMatch(html, /style=\{\{/);
});

test('GET /api/v1/profit-map stays inside the API key company', async () => {
    const memory = new MemoryApiStore();
    memory.addCompany(tenantA, 'North Freight', 'fleet');
    memory.addCompany(tenantB, 'South Freight', 'enterprise');
    memory.profitMapLoads.push(
        load({ id: 'a1', tenantId: tenantA, originState: 'FL', rpm: 3.82, bcoGrossCents: 1482000 }),
        load({ id: 'b1', tenantId: tenantB, originState: 'TX', originCity: 'Dallas', rpm: 9.5, bcoGrossCents: 8800000 }),
    );

    async function addKey(tenantId: string, scopes: ApiScope[]) {
        const generated = generateApiKey();
        const record: ApiKeyRecord = {
            id: newId(),
            tenantId,
            name: 'Dispatch',
            keyPrefix: generated.keyPrefix,
            keyHash: generated.keyHash,
            scopes,
            expiresAt: null,
            rateLimitPerMinute: 60,
            lastUsedAt: null,
            revokedAt: null,
            createdAt: now.toISOString(),
        };
        await memory.insertKey(record, '00000000-0000-4000-8000-0000000000a1');
        return generated.plaintext;
    }

    const secretA = await addKey(tenantA, ['loads:read']);
    const secretWrite = await addKey(tenantA, ['loads:write']);
    const response = await handleGetProfitMap(
        new Request('https://tevu.app/api/v1/profit-map?mode=pickup&metric=rpm&range=6m&state=FL', {
            headers: { authorization: `Bearer ${secretA}` },
        }),
        memory,
        now,
    );
    assert.equal(response.status, 200);
    const body = (await response.json()) as { data: { companyName: string; states: Array<{ code: string }>; inspector: { code: string } | null } };
    assert.equal(body.data.companyName, 'North Freight');
    assert.equal(body.data.states.some((state) => state.code === 'TX'), false);
    assert.equal(body.data.inspector?.code, 'FL');
    assert.equal(JSON.stringify(body).includes('South Freight'), false);
    assert.equal(JSON.stringify(body).includes('8800000'), false);

    const forbidden = await handleGetProfitMap(
        new Request('https://tevu.app/api/v1/profit-map', { headers: { authorization: `Bearer ${secretWrite}` } }),
        memory,
        now,
    );
    assert.equal(forbidden.status, 403);

    const invalid = await handleGetProfitMap(
        new Request('https://tevu.app/api/v1/profit-map?mode=sideways', { headers: { authorization: `Bearer ${secretA}` } }),
        memory,
        now,
    );
    assert.equal(invalid.status, 400);
});

test('profit map route, docs, and queries stay tenant scoped', () => {
    assert.equal(canAccessPath('driver', '/profit-map'), true);
    assert.equal(canAccessPath('unassigned', '/profit-map'), false);
    assert.ok(openApiDocument.paths['/profit-map']);
    assert.match(buildApiStatusPayload(new Request('https://tevu.app/api/v1')).live_endpoints.join(','), /\/profit-map/);
    const queries = readFileSync(path.join(process.cwd(), 'lib/profit-map/queries.ts'), 'utf8');
    assert.match(queries, /eq\('tenant_id', tenantId\)/);
    const store = readFileSync(path.join(process.cwd(), 'lib/api/v1/supabase-store.ts'), 'utf8');
    assert.match(store, /listProfitMapLoads/);
    assert.match(store, /eq\('tenant_id', tenantId\)/);
    const sidebar = readFileSync(path.join(process.cwd(), 'components/layouts/sidebar.tsx'), 'utf8');
    assert.match(sidebar, /href="\/profit-map"/);
    const page = readFileSync(path.join(process.cwd(), 'app/(defaults)/profit-map/page.tsx'), 'utf8');
    assert.doesNotMatch(page, /Landstar|BCODash/);
});
