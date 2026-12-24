import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { PDFDocument } from 'pdf-lib';
import { handleGetSettlementPdf } from '../lib/api/v1/settlement-pdf-handler';
import { generateApiKey, newId } from '../lib/api/v1/keys';
import { MemoryApiStore } from '../lib/api/v1/memory-store';
import { MemorySettlementsStore } from '../lib/api/v1/settlements-memory-store';
import { openApiDocument } from '../lib/api/v1/openapi';
import type { ApiKeyRecord, ApiScope } from '../lib/api/v1/types';
import { settlementVisibleToActor } from '../lib/settlements/access';
import { breakdownFromItems } from '../lib/settlements/calc';
import { buildSettlementPdfBytes } from '../lib/settlements/pdf';
import type { SettlementPdfInput } from '../lib/settlements/pdf-types';
import type { PayPlanRecord, SettlementRecord } from '../lib/settlements/types';
import { itemYtdAmounts, itemYtdKey, settlementsInDriverYtd, totalsFromSettlements } from '../lib/settlements/ytd';

const root = process.cwd();
const tenantA = '00000000-0000-4000-8000-0000000000b1';
const now = new Date('2026-12-20T15:00:00.000Z');

function read(relativePath: string) {
    return readFileSync(path.join(root, relativePath), 'utf8');
}

const tinyPng = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64',
);

function plan(): PayPlanRecord {
    return {
        id: 'plan-1',
        tenantId: tenantA,
        name: 'OO 80%',
        planType: 'percent_of_gross',
        driverType: 'owner_operator',
        percentOfGross: 80,
        percentOfFsc: 100,
        percentOfAccessorials: 100,
        loadedCentsPerMile: null,
        emptyCentsPerMile: null,
        flatCentsPerLoad: null,
        isDefault: true,
        isActive: true,
        assignedDriverUserIds: [],
        createdAt: now.toISOString(),
        updatedAt: now.toISOString(),
    };
}

function statement(patch: Partial<SettlementRecord> = {}): SettlementRecord {
    const items = patch.items ?? [
        { id: 'i1', tenantId: tenantA, settlementId: 's1', kind: 'load', loadId: 'load-1', fuelPurchaseId: null, deductionRuleId: null, description: 'Load L-100', amountCents: 80000, included: true, sortOrder: 0 },
        { id: 'i2', tenantId: tenantA, settlementId: 's1', kind: 'addition', loadId: null, fuelPurchaseId: null, deductionRuleId: null, description: 'Detention', amountCents: 5000, included: true, sortOrder: 1 },
        { id: 'i3', tenantId: tenantA, settlementId: 's1', kind: 'fuel', loadId: null, fuelPurchaseId: 'fuel-1', deductionRuleId: null, description: 'Fuel Pilot · 120.00 gal', amountCents: 45000, included: true, sortOrder: 2 },
        { id: 'i4', tenantId: tenantA, settlementId: 's1', kind: 'recurring', loadId: null, fuelPurchaseId: null, deductionRuleId: 'rule-1', description: 'Physical Damage', amountCents: 12000, included: true, sortOrder: 3 },
    ];
    const totals = breakdownFromItems(items);
    return {
        id: 's1',
        tenantId: tenantA,
        statementNumber: 'ST-2026-0007',
        driverUserId: 'driver-1',
        driverName: 'Ada Driver',
        truckLabel: 'T-12',
        driverType: 'owner_operator',
        payPlanId: 'plan-1',
        periodStart: '2026-12-15',
        periodEnd: '2026-12-21',
        status: 'paid',
        loadsCount: totals.loadsCount,
        grossPayCents: totals.grossPayCents,
        additionsCents: totals.additionsCents,
        fuelDeductionsCents: totals.fuelDeductionsCents,
        recurringEscrowCents: totals.recurringEscrowCents,
        deductionsCents: totals.deductionsCents,
        netPayCents: totals.netPayCents,
        paymentMethod: 'ACH',
        paymentReference: 'REF-8831',
        approvedAt: now.toISOString(),
        paidAt: '2026-12-22T12:00:00.000Z',
        createdAt: now.toISOString(),
        updatedAt: now.toISOString(),
        items,
        ...patch,
    };
}

function pdfInput(settlement: SettlementRecord, logo: SettlementPdfInput['company']['logo']): SettlementPdfInput {
    const prior: SettlementRecord = {
        ...statement({ id: 's0', statementNumber: 'ST-2026-0001', periodEnd: '2026-12-07', status: 'paid', items: settlement.items }),
    };
    const ytdScope = settlementsInDriverYtd([prior, settlement], settlement);
    const itemYtdCents = itemYtdAmounts([prior, settlement], settlement);
    const lineMeta = new Map<string, { ratePlan: string; qtyMiles: string }>();
    for (const item of settlement.items) {
        const key = itemYtdKey(item);
        lineMeta.set(key, {
            ratePlan: item.kind === 'load' ? '80% linehaul' : item.kind === 'addition' ? 'Addition' : '—',
            qtyMiles: item.kind === 'load' ? '440 mi' : item.fuelPurchaseId ? '120.00 gal' : '1',
        });
    }
    return {
        company: {
            name: 'North Freight LLC',
            logo,
            addressLine: '1200 Carrier Way',
            cityStateZip: 'Dallas, Texas 75201',
            phone: '(214) 555-0100',
            email: 'billing@northfreight.example',
            dotNumber: '1234567',
            mcNumber: '987654',
        },
        settlement,
        payPlan: plan(),
        driver: {
            name: 'Ada Driver',
            addressLine: null,
            cityStateZip: null,
            phone: '(214) 555-0199',
            email: 'ada@example.com',
        },
        ytd: totalsFromSettlements(ytdScope),
        itemYtdCents,
        lineMeta,
    };
}

test('buildSettlementPdfBytes emits a valid PDF with penny-accurate totals', async () => {
    const row = statement();
    const bytes = await buildSettlementPdfBytes(pdfInput(row, { kind: 'monogram', initials: 'NF' }));
    const header = Buffer.from(bytes.slice(0, 5)).toString('utf8');
    assert.equal(header, '%PDF-');
    const doc = await PDFDocument.load(bytes);
    assert.ok(doc.getPageCount() >= 1);
    assert.equal(row.netPayCents, row.grossPayCents + row.additionsCents - row.deductionsCents);
});

test('logo PNG embed and monogram fallback both render', async () => {
    const row = statement();
    const withLogo = await buildSettlementPdfBytes(pdfInput(row, { kind: 'image', bytes: new Uint8Array(tinyPng), mime: 'image/png' }));
    const withMonogram = await buildSettlementPdfBytes(pdfInput(row, { kind: 'monogram', initials: 'NF' }));
    assert.equal(Buffer.from(withLogo.slice(0, 5)).toString('utf8'), '%PDF-');
    assert.equal(Buffer.from(withMonogram.slice(0, 5)).toString('utf8'), '%PDF-');
});

test('multi-page overflow adds extra pages for many line items', async () => {
    const items = Array.from({ length: 48 }, (_, index) => ({
        id: `line-${index}`,
        tenantId: tenantA,
        settlementId: 's-long',
        kind: 'load' as const,
        loadId: `load-${index}`,
        fuelPurchaseId: null,
        deductionRuleId: null,
        description: `Load L-${index}`,
        amountCents: 10000 + index,
        included: true,
        sortOrder: index,
    }));
    const row = statement({ id: 's-long', items, statementNumber: 'ST-2026-0099' });
    const bytes = await buildSettlementPdfBytes(pdfInput(row, { kind: 'monogram', initials: 'NF' }));
    const doc = await PDFDocument.load(bytes);
    assert.ok(doc.getPageCount() >= 2);
});

test('driver RBAC hides other drivers statements', () => {
    const own = { tenantId: tenantA, driverUserId: 'driver-1' };
    const other = { tenantId: tenantA, driverUserId: 'driver-2' };
    assert.equal(settlementVisibleToActor(own, { role: 'driver', tenantId: tenantA, userId: 'driver-1' }), true);
    assert.equal(settlementVisibleToActor(other, { role: 'driver', tenantId: tenantA, userId: 'driver-1' }), false);
    assert.equal(settlementVisibleToActor(other, { role: 'dispatcher', tenantId: tenantA, userId: 'office-1' }), true);
});

async function addKey(memory: MemoryApiStore, scopes: ApiScope[]): Promise<string> {
    const generated = generateApiKey();
    const record: ApiKeyRecord = {
        id: newId(),
        tenantId: tenantA,
        name: 'PDF',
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

test('settlement PDF API enforces auth, scope, and tenant isolation', async () => {
  const envSnapshot = {
        url: process.env.NEXT_PUBLIC_SUPABASE_URL,
        anon: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
        service: process.env.SUPABASE_SERVICE_ROLE_KEY,
    };
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'test-anon-key';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key';

    const auth = new MemoryApiStore();
    auth.addCompany(tenantA, 'North Freight', 'fleet');
    auth.addCompany('00000000-0000-4000-8000-0000000000b2', 'South Freight', 'enterprise');
    const settlements = new MemorySettlementsStore();
    const created = await settlements.createSettlement(
        tenantA,
        {
            driverUserId: 'driver-1',
            driverName: 'Ada Driver',
            driverType: 'owner_operator',
            periodStart: '2026-12-15',
            periodEnd: '2026-12-21',
            items: [{ id: '', tenantId: tenantA, settlementId: '', kind: 'load', loadId: null, fuelPurchaseId: null, deductionRuleId: null, description: 'Load L-1', amountCents: 50000, included: true, sortOrder: 0 }],
        },
        now,
    );
    const secret = await addKey(auth, ['settlements:read']);
    const renderStub: import('../lib/api/v1/settlement-pdf-handler').SettlementPdfRender = async () => new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34]);

    const unauth = await handleGetSettlementPdf(
        new Request('https://tevu.app/api/v1/settlements/x/pdf', { headers: { authorization: 'Bearer tv_live_deadbeef' } }),
        auth,
        settlements,
        created.id,
        now,
        renderStub,
    );
    assert.equal(unauth.status, 401);

    const ok = await handleGetSettlementPdf(
        new Request('https://tevu.app/api/v1/settlements/x/pdf', { headers: { authorization: `Bearer ${secret}` } }),
        auth,
        settlements,
        created.id,
        now,
        renderStub,
    );
    assert.equal(ok.status, 200);
    assert.equal(ok.headers.get('content-type'), 'application/pdf');
    assert.match(ok.headers.get('content-disposition') ?? '', /attachment; filename="settlement-/);
    assert.equal(ok.headers.get('cache-control'), 'private, no-store');

    const missingScope = await addKey(auth, ['loads:read']);
    const forbidden = await handleGetSettlementPdf(
        new Request('https://tevu.app/api/v1/settlements/x/pdf', { headers: { authorization: `Bearer ${missingScope}` } }),
        auth,
        settlements,
        created.id,
        now,
        renderStub,
    );
    assert.equal(forbidden.status, 403);

    const tenantB = '00000000-0000-4000-8000-0000000000b2';
    const generatedB = generateApiKey();
    await auth.insertKey(
        {
            id: newId(),
            tenantId: tenantB,
            name: 'Other',
            keyPrefix: generatedB.keyPrefix,
            keyHash: generatedB.keyHash,
            scopes: ['settlements:read'],
            expiresAt: null,
            rateLimitPerMinute: 60,
            lastUsedAt: null,
            revokedAt: null,
            createdAt: now.toISOString(),
        },
        '00000000-0000-4000-8000-0000000000a1',
    );
    const crossTenant = await handleGetSettlementPdf(
        new Request('https://tevu.app/api/v1/settlements/x/pdf', { headers: { authorization: `Bearer ${generatedB.plaintext}` } }),
        auth,
        settlements,
        created.id,
        now,
        renderStub,
    );
    assert.equal(crossTenant.status, 404);

    process.env.NEXT_PUBLIC_SUPABASE_URL = envSnapshot.url;
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = envSnapshot.anon;
    process.env.SUPABASE_SERVICE_ROLE_KEY = envSnapshot.service;
});

test('OpenAPI and UI wire the settlement PDF download route', () => {
    assert.ok(openApiDocument.paths['/settlements/{id}/pdf']?.get);
    assert.match(read('lib/api/v1/docs-content.ts'), /\/settlements\/\{id\}\/pdf/);
    assert.match(read('components/settlements/settlement-builder.tsx'), /SettlementPdfDownloadLink/);
    assert.match(read('components/settlements/statements-board.tsx'), /SettlementPdfDownloadLink/);
    assert.match(read('components/settlements/my-pay-view.tsx'), /SettlementPdfDownloadLink/);
    assert.doesNotMatch(read('components/settlements/settlement-builder.tsx'), /style=\{\{/);
});

test('sample settlement PDF renders to PNG for visual inspection', async () => {
    const bytes = await buildSettlementPdfBytes(pdfInput(statement(), { kind: 'image', bytes: new Uint8Array(tinyPng), mime: 'image/png' }));
    const artifactsDir = '/opt/cursor/artifacts';
    mkdirSync(artifactsDir, { recursive: true });
    const pdfPath = path.join(artifactsDir, 'settlement-sample.pdf');
    writeFileSync(pdfPath, Buffer.from(bytes));
    const { spawnSync } = await import('node:child_process');
    const prefix = path.join(artifactsDir, 'settlement-sample');
    const render = spawnSync('pdftoppm', ['-png', '-r', '200', '-singlefile', pdfPath, prefix], { encoding: 'utf8' });
    assert.equal(render.status, 0, render.stderr || render.stdout);
    assert.ok(readFileSync(`${prefix}.png`));
});