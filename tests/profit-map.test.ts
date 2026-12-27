import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { AgentProfitMapScreen } from '../components/profit-map/agent-profit-map-screen';
import { ProfitMapScreen } from '../components/profit-map/profit-map-screen';
import { COST_PROFILE_DEFAULTS } from '../lib/cost-profile/defaults';
import { handleGetProfitMap } from '../lib/api/v1/handlers';
import { generateApiKey, newId } from '../lib/api/v1/keys';
import { MemoryApiStore } from '../lib/api/v1/memory-store';
import type { ApiKeyRecord, ApiScope } from '../lib/api/v1/types';
import { canAccessPath } from '../lib/auth/access';
import { collectAgents, resolveAgentIdentity } from '../lib/profit-map/agents';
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
    assert.match(store, /listProfitMapContacts/);
    assert.match(store, /listProfitMapProfileEquipment/);
    assert.match(store, /eq\('tenant_id', tenantId\)/);
    const sidebar = readFileSync(path.join(process.cwd(), 'components/layouts/sidebar.tsx'), 'utf8');
    assert.match(sidebar, /freight-intel/);
    const page = readFileSync(path.join(process.cwd(), 'app/(defaults)/profit-map/page.tsx'), 'utf8');
    assert.doesNotMatch(page, /Landstar|BCODash/);
    assert.match(page, /view === 'agents'|searchParams\?\.view === 'agents'/);
    assert.match(queries, /broker_or_agent/);
    assert.match(queries, /from\('contacts'\)/);
    assert.match(queries, /from\('equipment_units'\)/);
});

test('agent identity comes from booking agents on company loads and matching contacts', () => {
    const contacts = [{ id: 'c1', fullName: 'M. Rivera', company: 'Apex Freight', contactType: 'broker' }];
    const identity = resolveAgentIdentity({ brokerOrAgent: 'Apex Freight — M. Rivera', agentCode: 'APX' }, contacts);
    assert.equal(identity.label, 'Apex Freight (M. Rivera)');
    assert.equal(identity.shortLabel, 'Apex Freight');
    const fromContact = resolveAgentIdentity({ brokerOrAgent: 'Apex Freight', agentCode: null }, contacts);
    assert.equal(fromContact.label, 'Apex Freight (M. Rivera)');
    const agents = collectAgents(
        [
            load({ id: '1', tenantId: tenantA, brokerOrAgent: 'Apex Freight — M. Rivera' }),
            load({ id: '2', tenantId: tenantA, brokerOrAgent: 'Gulf Coast Logistics — A. Chen' }),
        ],
        contacts,
    );
    assert.equal(agents.length, 2);
    assert.equal(agents.some((agent) => agent.label === 'Apex Freight (M. Rivera)'), true);
});

test('agent profit map ranks agents, scopes one agent, and keeps tenant isolation', () => {
    const loads = [
        load({ id: '1', tenantId: tenantA, brokerOrAgent: 'Apex Freight — M. Rivera', rpm: 4.12, bcoGrossCents: 180000, loadNumber: '48217' }),
        load({ id: '2', tenantId: tenantA, brokerOrAgent: 'Apex Freight — M. Rivera', originCity: 'Miami', destinationCity: 'Atlanta', destinationState: 'GA', rpm: 4.08, bcoGrossCents: 160000, loadNumber: '47903' }),
        load({ id: '3', tenantId: tenantA, brokerOrAgent: 'Gulf Coast Logistics — A. Chen', originCity: 'Jacksonville', destinationCity: 'Charlotte', destinationState: 'NC', rpm: 3.51, bcoGrossCents: 90000, loadNumber: '47566' }),
        load({ id: '4', tenantId: tenantA, brokerOrAgent: 'Metro Dispatch — K. Brooks', originCity: 'Newark', originState: 'NJ', destinationCity: 'Boston', destinationState: 'MA', rpm: 1.94, bcoGrossCents: 40000, loadNumber: '47001' }),
        load({ id: '5', tenantId: tenantB, brokerOrAgent: 'South Only — Z. Other', originState: 'TX', rpm: 9.5, bcoGrossCents: 8800000 }),
    ];
    const scoped = loads.filter((row) => row.tenantId === tenantA);
    const allAgents = buildProfitMapSnapshot({
        companyName: 'North Freight',
        loads: scoped,
        query: parseProfitMapQuery({ view: 'agents', state: 'FL', range: 'all' }),
        tiers: DEFAULT_PROFIT_MAP_TIERS,
        equipmentTypes: ['Dry Van', 'Reefer'],
        now,
    });
    assert.equal(allAgents.query.view, 'agents');
    assert.equal(allAgents.agents.length, 3);
    assert.equal(allAgents.inspector?.agents[0]?.label, 'Apex Freight (M. Rivera)');
    assert.equal(allAgents.inspector?.agents.length, 2);
    assert.equal(allAgents.states.some((state) => state.code === 'TX'), false);

    const apexKey = allAgents.agents.find((agent) => agent.shortLabel === 'Apex Freight')?.key ?? null;
    const selected = buildProfitMapSnapshot({
        companyName: 'North Freight',
        loads: scoped,
        query: parseProfitMapQuery({ view: 'agents', state: 'FL', range: 'all', agent: apexKey }),
        tiers: DEFAULT_PROFIT_MAP_TIERS,
        equipmentTypes: ['Dry Van', 'Reefer'],
        now,
    });
    assert.equal(selected.selectedAgent?.shortLabel, 'Apex Freight');
    assert.equal(selected.kpis.loadsTotal, 2);
    assert.equal(selected.inspector?.agentLoads.length, 2);
    assert.equal(selected.states.some((state) => state.code === 'NJ'), false);
    assert.equal(selected.inspector?.agentLoads[0]?.loadNumber, '48217');
});

test('agent profit map screen renders approved copy, filters, and ranking', () => {
    const loads = [
        load({ id: '1', tenantId: tenantA, brokerOrAgent: 'Apex Freight — M. Rivera', loadNumber: '48217', rpm: 4.12 }),
        load({ id: '2', tenantId: tenantA, brokerOrAgent: 'Gulf Coast Logistics — A. Chen', originCity: 'Miami', rpm: 3.88, loadNumber: '47903' }),
    ];
    const snapshot = buildProfitMapSnapshot({
        companyName: 'Varius Express Inc.',
        loads,
        query: parseProfitMapQuery({ view: 'agents', state: 'FL', range: 'all' }),
        tiers: DEFAULT_PROFIT_MAP_TIERS,
        equipmentTypes: ['Dry Van', 'Reefer'],
        now,
    });
    const html = renderToStaticMarkup(
        createElement(AgentProfitMapScreen, {
            initialSnapshot: snapshot,
            loads,
            contacts: [],
            costProfile: COST_PROFILE_DEFAULTS,
            costProfileSaved: false,
        }),
    );
    assert.match(html, /Agent Profit Map/);
    assert.match(html, /All Agents \(2\)/);
    assert.match(html, /All Equipment \(2\)/);
    assert.match(html, /Top Agents by Profit/);
    assert.match(html, /Apex Freight \(M. Rivera\)/);
    assert.match(html, /View All 2 Agents in Florida/);
    assert.match(html, /Fleet Avg RPM/);
    assert.match(html, /href="\/profit-map\?view=agents"/);
    assert.doesNotMatch(html, /Landstar|BCODash/);
    assert.doesNotMatch(html, /style=\{\{/);

    const selected = buildProfitMapSnapshot({
        companyName: 'Varius Express Inc.',
        loads,
        query: parseProfitMapQuery({ view: 'agents', state: 'FL', range: 'all', agent: snapshot.agents[0]?.key }),
        tiers: DEFAULT_PROFIT_MAP_TIERS,
        equipmentTypes: ['Dry Van', 'Reefer'],
        now,
    });
    const selectedHtml = renderToStaticMarkup(
        createElement(AgentProfitMapScreen, {
            initialSnapshot: selected,
            loads,
            contacts: [],
            costProfile: COST_PROFILE_DEFAULTS,
            costProfileSaved: false,
        }),
    );
    assert.match(selectedHtml, /Agent Avg RPM/);
    assert.match(selectedHtml, /Agent: Apex Freight|Agent: Gulf Coast Logistics/);
    assert.match(selectedHtml, /Loads in Florida/);
});

test('GET /api/v1/profit-map can scope to one booking agent', async () => {
    const memory = new MemoryApiStore();
    memory.addCompany(tenantA, 'North Freight', 'fleet');
    memory.profitMapLoads.push(
        load({ id: 'a1', tenantId: tenantA, originState: 'FL', rpm: 3.82, bcoGrossCents: 1482000, brokerOrAgent: 'Apex Freight — M. Rivera' }),
        load({ id: 'a2', tenantId: tenantA, originState: 'NJ', originCity: 'Newark', rpm: 1.94, bcoGrossCents: 40000, brokerOrAgent: 'Metro Dispatch — K. Brooks' }),
    );
    memory.profitMapContacts.push(
        { id: 'c1', tenantId: tenantA, fullName: 'M. Rivera', company: 'Apex Freight', contactType: 'broker' },
        { id: 'c2', tenantId: tenantB, fullName: 'Z. Other', company: 'South Only', contactType: 'broker' },
    );
    memory.profileEquipment.set(tenantA, ['Dry Van', 'Reefer']);
    const generated = generateApiKey();
    await memory.insertKey(
        {
            id: newId(),
            tenantId: tenantA,
            name: 'Dispatch',
            keyPrefix: generated.keyPrefix,
            keyHash: generated.keyHash,
            scopes: ['loads:read'],
            expiresAt: null,
            rateLimitPerMinute: 60,
            lastUsedAt: null,
            revokedAt: null,
            createdAt: now.toISOString(),
        },
        '00000000-0000-4000-8000-0000000000a1',
    );
    const listed = await handleGetProfitMap(
        new Request('https://tevu.app/api/v1/profit-map?view=agents&range=all', {
            headers: { authorization: `Bearer ${generated.plaintext}` },
        }),
        memory,
        now,
    );
    assert.equal(listed.status, 200);
    const listedBody = (await listed.json()) as {
        data: { agents: Array<{ key: string; label: string; shortLabel: string }>; kpis: { loadsTotal: number }; equipmentTypes: string[] };
    };
    assert.equal(listedBody.data.agents.length, 2);
    assert.equal(listedBody.data.agents.some((agent) => agent.label === 'Apex Freight (M. Rivera)'), true);
    assert.deepEqual(listedBody.data.equipmentTypes, ['Dry Van', 'Reefer']);
    const apex = listedBody.data.agents.find((agent) => agent.shortLabel === 'Apex Freight');
    assert.ok(apex);
    const scoped = await handleGetProfitMap(
        new Request(`https://tevu.app/api/v1/profit-map?view=agents&range=all&agent=${apex!.key}`, {
            headers: { authorization: `Bearer ${generated.plaintext}` },
        }),
        memory,
        now,
    );
    const scopedBody = (await scoped.json()) as { data: { kpis: { loadsTotal: number }; selectedAgent: { shortLabel: string } | null } };
    assert.equal(scopedBody.data.kpis.loadsTotal, 1);
    assert.equal(scopedBody.data.selectedAgent?.shortLabel, 'Apex Freight');
    assert.match(JSON.stringify(openApiDocument.paths['/profit-map']), /"agent"/);
});
