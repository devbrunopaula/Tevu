import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { createCompanyKey, mutateAdminControl, readAdminControl, revokeCompanyKey } from '../lib/api/control';
import { handleCreateDocument, handleCreateLoad, handleGetLoad, handleListDocuments, handleListLoads, handlePatchLoad } from '../lib/api/v1/handlers';
import { generateApiKey, hashApiKey, newId } from '../lib/api/v1/keys';
import { MemoryApiStore } from '../lib/api/v1/memory-store';
import { GET as apiV1Status } from '../app/api/v1/route';
import { GET as openApiJson } from '../app/api/v1/openapi.json/route';
import { buildApiStatusPayload } from '../lib/api/v1/status';
import { openApiDocument, openApiServerUrl } from '../lib/api/v1/openapi';
import { permissionBadges } from '../lib/api/v1/present';
import type { ApiKeyRecord, ApiScope } from '../lib/api/v1/types';
import { PUBLIC_API_BASE_URL } from '../lib/api/v1/types';
import { canAccessPath, decideAccess, isPublicPath } from '../lib/auth/access';

const tenantA = '00000000-0000-4000-8000-0000000000b1';
const tenantB = '00000000-0000-4000-8000-0000000000b2';
const now = new Date('2026-12-20T15:00:00.000Z');

function store() {
    const memory = new MemoryApiStore();
    memory.addCompany(tenantA, 'North Freight', 'fleet');
    memory.addCompany(tenantB, 'South Freight', 'enterprise');
    return memory;
}

async function addKey(memory: MemoryApiStore, tenantId: string, scopes: ApiScope[], patch: Partial<ApiKeyRecord> = {}) {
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
        ...patch,
    };
    await memory.insertKey(record, '00000000-0000-4000-8000-0000000000a1');
    return generated.plaintext;
}

function authed(url: string, token: string, init: RequestInit = {}) {
    const headers = new Headers(init.headers);
    headers.set('authorization', `Bearer ${token}`);
    return new Request(url, { ...init, headers });
}

async function bodyOf(response: Response) {
    return response.text();
}

test('an API key cannot read or write another company loads or documents', async () => {
    const memory = store();
    const secretA = await addKey(memory, tenantA, ['loads:read', 'loads:write', 'documents:read', 'documents:write']);
    await memory.createLoad(tenantA, newId(), { loadNumber: 'A-100', status: 'booked' }, now);
    const secretLoad = await memory.createLoad(tenantB, newId(), { loadNumber: 'SECRET-B-99', status: 'picked_up', linehaulCents: 999 }, now);
    await memory.createDocument(
        {
            id: newId(),
            tenantId: tenantB,
            loadId: secretLoad.id,
            docType: 'bol',
            fileName: 'secret-bol.pdf',
            mimeType: 'application/pdf',
            fileSizeBytes: 12,
            storagePath: `${tenantB}/api-documents/secret-bol.pdf`,
            createdAt: now.toISOString(),
        },
        new Uint8Array([1, 2, 3]),
    );

    const list = await handleListLoads(authed('https://tevu.app/api/v1/loads', secretA), memory, now);
    const listText = await bodyOf(list);
    assert.equal(list.status, 200);
    assert.match(listText, /A-100/);
    assert.doesNotMatch(listText, /SECRET-B-99/);
    assert.equal(JSON.parse(listText).total, 1);

    const read = await handleGetLoad(authed(`https://tevu.app/api/v1/loads/${secretLoad.id}`, secretA), memory, secretLoad.id, now);
    const readText = await bodyOf(read);
    assert.equal(read.status, 404);
    assert.doesNotMatch(readText, /SECRET-B-99/);
    assert.doesNotMatch(readText, /999/);

    const patch = await handlePatchLoad(
        authed(`https://tevu.app/api/v1/loads/${secretLoad.id}`, secretA, { method: 'PATCH', body: JSON.stringify({ status: 'delivered' }) }),
        memory,
        secretLoad.id,
        now,
    );
    assert.equal(patch.status, 404);
    assert.equal((await memory.getLoad(tenantB, secretLoad.id))?.status, 'picked_up');

    const docs = await handleListDocuments(authed(`https://tevu.app/api/v1/loads/${secretLoad.id}/documents`, secretA), memory, secretLoad.id, now);
    const docsText = await bodyOf(docs);
    assert.equal(docs.status, 404);
    assert.doesNotMatch(docsText, /secret-bol/);

    const upload = await handleCreateDocument(
        authed(`https://tevu.app/api/v1/loads/${secretLoad.id}/documents`, secretA, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ file_name: 'pod.pdf', mime_type: 'application/pdf', doc_type: 'pod', content_base64: Buffer.from('pod').toString('base64') }),
        }),
        memory,
        secretLoad.id,
        now,
    );
    assert.equal(upload.status, 404);
    assert.equal((await memory.listDocuments(tenantB, secretLoad.id)).length, 1);

    const created = await handleCreateLoad(
        authed('https://tevu.app/api/v1/loads', secretA, {
            method: 'POST',
            body: JSON.stringify({ load_number: 'A-200', tenant_id: tenantB }),
        }),
        memory,
        now,
    );
    assert.equal(created.status, 400);
    assert.equal(memory.loads.filter((load) => load.tenantId === tenantB).length, 1);

    const own = await handleCreateLoad(
        authed('https://tevu.app/api/v1/loads', secretA, { method: 'POST', body: JSON.stringify({ load_number: 'A-200', status: 'booked' }) }),
        memory,
        now,
    );
    assert.equal(own.status, 201);
    const ownBody = await own.json();
    assert.equal(ownBody.data.load_number, 'A-200');
    assert.equal(memory.loads.find((load) => load.loadNumber === 'A-200')?.tenantId, tenantA);
});

test('revoked, expired, invalid, and wrong-scope keys are rejected', async () => {
    const memory = store();
    const good = await addKey(memory, tenantA, ['loads:read']);
    const revoked = await addKey(memory, tenantA, ['loads:read', 'loads:write'], { revokedAt: now.toISOString() });
    const expired = await addKey(memory, tenantA, ['loads:read'], { expiresAt: '2026-12-01T00:00:00.000Z' });
    await memory.createLoad(tenantA, newId(), { loadNumber: 'A-1' }, now);

    const revokedResponse = await handleListLoads(authed('https://tevu.app/api/v1/loads', revoked), memory, now);
    assert.equal(revokedResponse.status, 401);
    assert.equal((await revokedResponse.json()).error.code, 'revoked');

    const expiredResponse = await handleListLoads(authed('https://tevu.app/api/v1/loads', expired), memory, now);
    assert.equal(expiredResponse.status, 401);
    assert.equal((await expiredResponse.json()).error.code, 'expired');

    const invalid = await handleListLoads(authed('https://tevu.app/api/v1/loads', 'tv_live_deadbeef'), memory, now);
    assert.equal(invalid.status, 401);
    assert.equal((await invalid.json()).error.code, 'unauthorized');

    const missing = await handleListLoads(new Request('https://tevu.app/api/v1/loads'), memory, now);
    assert.equal(missing.status, 401);

    const before = memory.loads.length;
    const wrongScope = await handleCreateLoad(
        authed('https://tevu.app/api/v1/loads', good, { method: 'POST', body: JSON.stringify({ load_number: 'NOPE' }) }),
        memory,
        now,
    );
    assert.equal(wrongScope.status, 403);
    assert.equal((await wrongScope.json()).error.code, 'forbidden');
    assert.equal(memory.loads.length, before);

    const allowed = await handleListLoads(authed('https://tevu.app/api/v1/loads', good), memory, now);
    assert.equal(allowed.status, 200);
});

test('rate limiting returns 429 and standard rate-limit headers', async () => {
    const memory = store();
    const secret = await addKey(memory, tenantA, ['loads:read'], { rateLimitPerMinute: 2 });
    const call = () => handleListLoads(authed('https://tevu.app/api/v1/loads', secret), memory, now);
    const first = await call();
    assert.equal(first.status, 200);
    assert.equal(first.headers.get('ratelimit-limit'), '2');
    assert.equal(first.headers.get('ratelimit-remaining'), '1');
    const second = await call();
    assert.equal(second.status, 200);
    assert.equal(second.headers.get('ratelimit-remaining'), '0');
    const third = await call();
    const thirdBody = await third.json();
    assert.equal(third.status, 429);
    assert.equal(thirdBody.error.code, 'rate_limited');
    assert.equal(third.headers.get('ratelimit-limit'), '2');
    assert.equal(third.headers.get('ratelimit-remaining'), '0');
    assert.ok(Number(third.headers.get('retry-after')) >= 1);
    assert.ok(Number(third.headers.get('ratelimit-reset')) >= 1);
});

test('global pause, company pause, and plan access are enforced', async () => {
    const memory = store();
    const secret = await addKey(memory, tenantA, ['loads:read', 'loads:write']);
    memory.trafficPaused = true;
    const paused = await handleListLoads(authed('https://tevu.app/api/v1/loads', secret), memory, now);
    assert.equal(paused.status, 503);
    assert.equal((await paused.json()).error.code, 'api_paused');

    memory.trafficPaused = false;
    memory.pausedCompanies.add(tenantA);
    const company = await handleListLoads(authed('https://tevu.app/api/v1/loads', secret), memory, now);
    assert.equal(company.status, 403);
    assert.equal((await company.json()).error.code, 'company_paused');

    memory.pausedCompanies.delete(tenantA);
    const fleet = memory.plans.find((plan) => plan.planTier === 'fleet');
    if (!fleet) throw new Error('missing fleet plan');
    fleet.apiEnabled = false;
    const plan = await handleListLoads(authed('https://tevu.app/api/v1/loads', secret), memory, now);
    assert.equal(plan.status, 403);
    assert.equal((await plan.json()).error.code, 'plan_required');
});

test('plaintext keys are hashed and admin controls reject non-admins', async () => {
    const memory = store();
    const created = await createCompanyKey(
        memory,
        { role: 'tenant_owner', userId: '00000000-0000-4000-8000-0000000000a1', tenantId: tenantA },
        { name: 'QuickBooks Sync', scopes: ['loads:read', 'loads:write'], expires_in: 'never' },
        now,
    );
    assert.equal(created.status, 201);
    const payload = await created.json();
    assert.match(payload.secret, /^tv_live_[0-9a-f]{32}$/);
    assert.equal(payload.data.prefixLabel.startsWith(payload.secret.slice(0, 12)), true);
    assert.equal(memory.keys[0]?.keyHash, hashApiKey(payload.secret));
    assert.equal(JSON.stringify(memory.keys).includes(payload.secret), false);

    const dispatcher = await createCompanyKey(memory, { role: 'dispatcher', userId: 'user', tenantId: tenantA }, { name: 'Nope', scopes: ['loads:read'] }, now);
    assert.equal(dispatcher.status, 403);

    for (const role of ['tenant_owner', 'dispatcher', 'driver'] as const) {
        const response = await readAdminControl(memory, { role, userId: 'user', tenantId: tenantA }, now);
        assert.equal(response.status, 403);
        const denied = await mutateAdminControl(memory, { role, userId: 'user', tenantId: tenantA }, { action: 'set_traffic_paused', traffic_paused: true }, now);
        assert.equal(denied.status, 403);
    }
    const anonymous = await readAdminControl(memory, { role: null, userId: null, tenantId: null }, now);
    assert.equal(anonymous.status, 401);

    const admin = await mutateAdminControl(memory, { role: 'platform_super_admin', userId: 'admin', tenantId: null }, { action: 'set_traffic_paused', traffic_paused: true }, now);
    assert.equal(admin.status, 200);
    const afterPause = await handleListLoads(authed('https://tevu.app/api/v1/loads', payload.secret), memory, now);
    assert.equal(afterPause.status, 503);

    await mutateAdminControl(memory, { role: 'platform_super_admin', userId: 'admin', tenantId: null }, { action: 'set_traffic_paused', traffic_paused: false }, now);
    const revoked = await mutateAdminControl(memory, { role: 'platform_super_admin', userId: 'admin', tenantId: null }, { action: 'revoke_company_keys', company_id: tenantA }, now);
    assert.equal(revoked.status, 200);
    const afterRevoke = await handleListLoads(authed('https://tevu.app/api/v1/loads', payload.secret), memory, now);
    assert.equal(afterRevoke.status, 401);

    const missingCompany = await revokeCompanyKey(memory, { role: 'tenant_owner', userId: 'owner', tenantId: tenantB }, memory.keys[0]?.id ?? newId(), now);
    assert.equal(missingCompany.status, 404);
});

test('OpenAPI uses the Tevu app base URL and routes stay public for API keys', () => {
    assert.equal(openApiDocument.servers[0]?.url, PUBLIC_API_BASE_URL);
    assert.equal(PUBLIC_API_BASE_URL, 'https://tevu.app/api/v1');
    assert.match(readFileSync(path.join(process.cwd(), 'components/api/api-docs.tsx'), 'utf8'), /ScalarApiReference/);
    assert.match(readFileSync(path.join(process.cwd(), 'components/api/docs/scalar-api-reference.tsx'), 'utf8'), /url: '\/api\/v1\/openapi.json'/);
    assert.equal(openApiDocument.openapi, '3.1.0');
    assert.ok(openApiDocument.paths['/']);
    assert.ok(openApiDocument.paths['/openapi.json']);
    assert.ok(openApiDocument.paths['/loads']);
    assert.ok(openApiDocument.paths['/loads/{id}/documents']);
    assert.ok(openApiDocument.paths['/cost-profile']);
    assert.ok(openApiDocument.paths['/fuel/entries']);
    assert.equal((openApiDocument.paths['/loads'].get as { 'x-status'?: string })['x-status'], 'live');
    assert.equal((openApiDocument.paths['/fuel/entries'].get as { 'x-status'?: string })['x-status'], 'planned');
    assert.equal(isPublicPath('/api/v1/loads'), true);
    assert.equal(isPublicPath('/api/v1/openapi.json'), true);
    assert.equal(isPublicPath('/docs'), true);
    assert.equal(decideAccess({ authenticated: false, role: null, pathname: '/api/v1/loads' }).allow, true);
    assert.equal(decideAccess({ authenticated: false, role: null, pathname: '/docs' }).allow, true);
    assert.equal(canAccessPath('driver', '/admin/api'), false);
    assert.equal(canAccessPath('tenant_owner', '/admin/api'), false);
    assert.equal(canAccessPath('platform_super_admin', '/admin/api'), true);
    assert.equal(canAccessPath('tenant_owner', '/admin/bruno-ai'), false);
    assert.equal(canAccessPath('platform_super_admin', '/admin/bruno-ai'), true);
    assert.equal(canAccessPath('platform_super_admin', '/api/admin/bruno'), true);
    assert.equal(canAccessPath('dispatcher', '/api/admin/api'), false);
    assert.equal(canAccessPath('tenant_owner', '/api/admin/api'), false);
    assert.equal(canAccessPath('platform_super_admin', '/api/admin/api'), true);
    assert.equal(canAccessPath('dispatcher', '/api/settings/api-keys'), false);
    assert.equal(canAccessPath('tenant_owner', '/api/settings/api-keys'), true);
    assert.equal(canAccessPath('tenant_owner', '/settings/api'), true);
    assert.equal(canAccessPath('driver', '/settings/api'), false);
    assert.deepEqual(
        permissionBadges(['loads:read', 'loads:write', 'documents:read', 'documents:write'], false).map((badge) => badge.label),
        ['Loads: Read & Write', 'Documents: Read & Write'],
    );
});

function customerCopy(source: string): string {
    return Array.from(source.matchAll(/`(?:\\.|[^`\\])*`|'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"/g)).map((match) => match[0]).join('\n');
}

test('GET /api/v1 returns discovery JSON', async () => {
    const payload = buildApiStatusPayload(new Request('https://dev.tevu.app/api/v1'));
    assert.equal(payload.name, 'Tevu Public API');
    assert.equal(payload.status, 'operational');
    assert.equal(payload.base_url, 'https://dev.tevu.app/api/v1');
    assert.match(payload.live_endpoints.join(','), /\/loads/);

    const response = await apiV1Status(new Request('https://dev.tevu.app/api/v1'));
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.openapi_url, 'https://dev.tevu.app/api/v1/openapi.json');
    assert.equal(isPublicPath('/api/v1'), true);
    assert.equal(decideAccess({ authenticated: false, role: null, pathname: '/api/v1' }).allow, true);
});

test('OpenAPI server URL follows the request origin', async () => {
    assert.equal(openApiServerUrl(new Request('https://dev.tevu.app/api/v1/openapi.json')), 'https://dev.tevu.app/api/v1');
    assert.equal(openApiServerUrl(new Request('https://tevu.app/docs')), 'https://tevu.app/api/v1');
    assert.equal(openApiServerUrl(new Request('https://tevu-git-preview.vercel.app/api/v1/openapi.json')), 'https://tevu-git-preview.vercel.app/api/v1');
    assert.equal(openApiServerUrl({ url: 'not a url' }), PUBLIC_API_BASE_URL);

    const response = await openApiJson(new Request('https://dev.tevu.app/api/v1/openapi.json'));
    const body = (await response.json()) as { servers: Array<{ url: string }>; paths: Record<string, unknown> };
    assert.equal(body.servers[0]?.url, 'https://dev.tevu.app/api/v1');
    assert.ok(body.paths['/loads']);
    assert.equal(openApiDocument.servers[0]?.url, 'https://tevu.app/api/v1');
});

test('customer and admin screens avoid internal jargon', () => {
    const files = [
        'components/api/api-keys-screen.tsx',
        'components/api/admin-api-screen.tsx',
        'components/api/api-docs.tsx',
        'components/api/docs/docs-portal.tsx',
        'app/(defaults)/settings/api/page.tsx',
        'app/(defaults)/admin/api/page.tsx',
        'components/admin/bruno-ai-screen.tsx',
        'components/admin/bruno-article-editor.tsx',
        'app/(defaults)/admin/bruno-ai/page.tsx',
        'app/docs/page.tsx',
    ];
    const banned = /\b(tenant|RLS|Row-Level Security|PostgreSQL|Landstar|multi-tenant)\b/i;
    for (const file of files) {
        const source = readFileSync(path.join(process.cwd(), file), 'utf8');
        assert.equal(banned.test(customerCopy(source)), false, file);
    }
    const store = readFileSync(path.join(process.cwd(), 'lib/api/v1/supabase-store.ts'), 'utf8');
    assert.match(store, /eq\('tenant_id', tenantId\)/);
    assert.match(readFileSync(path.join(process.cwd(), 'lib/api/v1-guard.ts'), 'utf8'), /guardApiRequest/);
    assert.match(readFileSync(path.join(process.cwd(), 'components/api/api-keys-screen.tsx'), 'utf8'), /TevuLoader/);
    assert.match(readFileSync(path.join(process.cwd(), 'components/api/admin-api-screen.tsx'), 'utf8'), /Pause All API Traffic/);
    assert.match(readFileSync(path.join(process.cwd(), 'components/api/admin-api-screen.tsx'), 'utf8'), /Error Rate/);
    assert.match(readFileSync(path.join(process.cwd(), 'lib/api/v1/supabase-store.ts'), 'utf8'), /id: record\.id/);
    assert.match(readFileSync(path.join(process.cwd(), 'supabase/migrations/20270101120500_fix_api_keys_insert_id_grant.sql'), 'utf8'), /GRANT INSERT \(id\) ON TABLE public\.api_keys TO authenticated;/);
    assert.match(readFileSync(path.join(process.cwd(), 'components/api/api-keys-screen.tsx'), 'utf8'), /href="\/docs"/);
});
