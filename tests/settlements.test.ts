import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { createCompanyKey } from '../lib/api/control';
import { handleCreateDeduction, handleCreatePayPlan, handleCreateSettlement, handleGetSettlement, handleListSettlements, handlePatchSettlement } from '../lib/api/v1/settlement-handlers';
import { generateApiKey, newId } from '../lib/api/v1/keys';
import { MemoryApiStore } from '../lib/api/v1/memory-store';
import { MemorySettlementsStore } from '../lib/api/v1/settlements-memory-store';
import { openApiDocument } from '../lib/api/v1/openapi';
import type { ApiKeyRecord, ApiScope } from '../lib/api/v1/types';
import { canAccessPath, visibleNavHrefs } from '../lib/auth/access';
import { canManageSettlements, filterSettlementsForActor, settlementVisibleToActor } from '../lib/settlements/access';
import {
    applicableDeductionRules,
    breakdownFromItems,
    buildDraftItems,
    filterEligibleFuel,
    filterEligibleLoads,
    loadGrossPayCents,
    statementsToCsv,
} from '../lib/settlements/calc';
import { canTransition, nextStatus } from '../lib/settlements/status';
import type { DeductionRuleRecord, EligibleFuelStop, EligibleLoad, PayPlanRecord, SettlementRecord } from '../lib/settlements/types';

const root = process.cwd();
const tenantA = '00000000-0000-4000-8000-0000000000b1';
const tenantB = '00000000-0000-4000-8000-0000000000b2';
const now = new Date('2026-12-20T15:00:00.000Z');

function read(relativePath: string) {
    return readFileSync(path.join(root, relativePath), 'utf8');
}

function plan(patch: Partial<PayPlanRecord> = {}): PayPlanRecord {
    return {
        id: 'plan-1',
        tenantId: tenantA,
        name: 'OO 80',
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
        ...patch,
    };
}

function load(patch: Partial<EligibleLoad> = {}): EligibleLoad {
    return {
        id: 'load-1',
        loadNumber: 'L-100',
        driverName: 'Ada Driver',
        truckNumber: 'T-12',
        deliveryDate: '2026-12-18',
        deliveredAt: '2026-12-18T16:00:00.000Z',
        loadedMiles: 400,
        deadheadMiles: 40,
        linehaulCents: 100000,
        fscCents: 10000,
        accessorialsCents: 5000,
        status: 'delivered',
        ...patch,
    };
}

test('percent of gross pays linehaul share plus optional FSC and accessorials', () => {
    assert.equal(loadGrossPayCents(load(), plan()), 80000 + 10000 + 5000);
    assert.equal(loadGrossPayCents(load(), plan({ percentOfGross: 65, percentOfFsc: 0, percentOfAccessorials: 0 })), 65000);
});

test('per mile and flat plans calculate loaded, empty, and flat pay', () => {
    assert.equal(loadGrossPayCents(load(), plan({ planType: 'per_mile', loadedCentsPerMile: 65, emptyCentsPerMile: 45 })), 400 * 65 + 40 * 45);
    assert.equal(loadGrossPayCents(load(), plan({ planType: 'flat_per_load', flatCentsPerLoad: 25000 })), 25000);
});

test('eligible loads are delivered, in period, and scoped by driver or truck', () => {
    const rows = [
        load(),
        load({ id: 'load-2', driverName: 'Other Driver', truckNumber: 'T-99' }),
        load({ id: 'load-3', status: 'in_route' }),
        load({ id: 'load-4', deliveryDate: '2026-11-01', deliveredAt: '2026-11-01T00:00:00.000Z' }),
    ];
    const byDriver = filterEligibleLoads(rows, { driverName: 'Ada Driver', truckLabel: 'T-12', viewMode: 'driver', periodStart: '2026-12-15', periodEnd: '2026-12-21' });
    const byTruck = filterEligibleLoads(rows, { driverName: 'Ada Driver', truckLabel: 'T-12', viewMode: 'truck', periodStart: '2026-12-15', periodEnd: '2026-12-21' });
    assert.deepEqual(
        byDriver.map((row) => row.id),
        ['load-1'],
    );
    assert.deepEqual(
        byTruck.map((row) => row.id),
        ['load-1'],
    );
});

test('fuel, escrow, and recurring deductions roll into net pay', () => {
    const fuel: EligibleFuelStop[] = [
        {
            id: 'fuel-1',
            purchasedAt: '2026-12-18T12:00:00.000Z',
            gallons: 100,
            totalCents: 40000,
            pricePerGallon: 4,
            vendor: 'Pilot',
            paymentMethod: 'Fleet card',
            vehicleExternalId: 'T-12',
            deductedSettlementId: null,
            deductedStatementNumber: null,
        },
        {
            id: 'fuel-2',
            purchasedAt: '2026-12-18T12:00:00.000Z',
            gallons: 50,
            totalCents: 20000,
            pricePerGallon: 4,
            vendor: 'Pilot',
            paymentMethod: 'Fleet card',
            vehicleExternalId: 'T-12',
            deductedSettlementId: 'stmt-old',
            deductedStatementNumber: 'ST-2026-0000',
        },
    ];
    const rules: DeductionRuleRecord[] = [
        {
            id: 'rule-1',
            tenantId: tenantA,
            name: 'Insurance',
            category: 'insurance',
            frequency: 'weekly',
            amountCents: 15000,
            driverUserId: 'driver-1',
            driverName: 'Ada Driver',
            truckLabel: 'T-12',
            isActive: true,
            isEscrow: false,
            escrowBalanceCents: 0,
            escrowHistory: [],
            createdAt: now.toISOString(),
            updatedAt: now.toISOString(),
        },
        {
            id: 'rule-2',
            tenantId: tenantA,
            name: 'Maintenance Escrow',
            category: 'maintenance_escrow',
            frequency: 'per_settlement',
            amountCents: 5000,
            driverUserId: 'driver-1',
            driverName: 'Ada Driver',
            truckLabel: 'T-12',
            isActive: true,
            isEscrow: true,
            escrowBalanceCents: 20000,
            escrowHistory: [],
            createdAt: now.toISOString(),
            updatedAt: now.toISOString(),
        },
    ];
    const eligibleFuel = filterEligibleFuel(fuel, { truckLabel: 'T-12', periodStart: '2026-12-15', periodEnd: '2026-12-21' });
    assert.equal(eligibleFuel.length, 1);
    const applied = applicableDeductionRules(rules, {
        driverUserId: 'driver-1',
        driverName: 'Ada Driver',
        truckLabel: 'T-12',
        periodStart: '2026-12-15',
        periodEnd: '2026-12-21',
    });
    const items = buildDraftItems({ loads: [load()], plan: plan(), fuel: eligibleFuel, rules: applied });
    const withExtras = [
        ...items,
        { kind: 'addition' as const, amountCents: 7500, included: true },
        { kind: 'one_time_deduction' as const, amountCents: 2500, included: true },
        { kind: 'load' as const, amountCents: 99999, included: false },
    ];
    const totals = breakdownFromItems(withExtras);
    assert.equal(totals.grossPayCents, 95000);
    assert.equal(totals.additionsCents, 7500);
    assert.equal(totals.fuelDeductionsCents, 40000);
    assert.equal(totals.recurringEscrowCents, 20000);
    assert.equal(totals.deductionsCents, 62500);
    assert.equal(totals.netPayCents, 40000);
});

test('status transitions only allow draft to approved to paid', () => {
    assert.equal(canTransition('draft', 'approve'), true);
    assert.equal(canTransition('draft', 'mark_paid'), false);
    assert.equal(nextStatus('approved', 'mark_paid'), 'paid');
    assert.equal(nextStatus('paid', 'approve'), null);
    assert.equal(canTransition('approved', 'save_draft'), false);
});

test('drivers only see their own statements and office roles can manage settlements', () => {
    const rows: Array<Pick<SettlementRecord, 'tenantId' | 'driverUserId'>> = [
        { tenantId: tenantA, driverUserId: 'driver-1' },
        { tenantId: tenantA, driverUserId: 'driver-2' },
        { tenantId: tenantB, driverUserId: 'driver-1' },
    ];
    assert.equal(canManageSettlements('tenant_owner'), true);
    assert.equal(canManageSettlements('dispatcher'), true);
    assert.equal(canManageSettlements('driver'), false);
    assert.equal(canAccessPath('driver', '/settlements'), true);
    assert.equal(canAccessPath('dispatcher', '/settlements/new'), true);
    assert.deepEqual(visibleNavHrefs('driver').includes('/settlements'), true);
    const driverView = filterSettlementsForActor(rows, { role: 'driver', tenantId: tenantA, userId: 'driver-1' });
    assert.equal(driverView.length, 1);
    assert.equal(settlementVisibleToActor(rows[2]!, { role: 'tenant_owner', tenantId: tenantA, userId: 'owner' }), false);
});

test('statements CSV includes money columns and status', () => {
    const csv = statementsToCsv([
        {
            statementNumber: 'ST-2026-0001',
            driverName: 'Ada Driver',
            truckLabel: 'T-12',
            driverType: 'owner_operator',
            periodStart: '2026-12-15',
            periodEnd: '2026-12-21',
            loadsCount: 2,
            grossPayCents: 95000,
            deductionsCents: 10000,
            netPayCents: 85000,
            status: 'approved',
        },
    ]);
    assert.match(csv, /ST-2026-0001/);
    assert.match(csv, /850.00/);
});

test('settlement screens keep Loads spacing, tabs, and skip the profit-mode toggle', () => {
    const page = read('app/(defaults)/settlements/page.tsx');
    const board = read('components/settlements/statements-board.tsx');
    const shell = read('components/settlements/settlements-shell.tsx');
    const builder = read('components/settlements/settlement-builder.tsx');
    assert.match(page, /MyPayView/);
    assert.match(board, /By Driver/);
    assert.match(board, /By Truck/);
    assert.match(board, /All Driver Types/);
    assert.match(board, /\+ Run Settlement/);
    assert.doesNotMatch(board, /Solo O\/O Profit Mode/);
    assert.match(shell, /← Back to Settlements/);
    assert.match(read('lib/settlements/navigation.ts'), /Deductions & Escrow/);
    assert.match(builder, /Save Draft/);
    assert.match(builder, /Approve Statement/);
    assert.match(builder, /Mark Paid/);
    assert.match(board, /settlements-mobile-cards/);
    assert.doesNotMatch(board, /style=\{\{/);
    assert.doesNotMatch(builder, /style=\{\{/);
    assert.match(read('lib/app-version.ts'), /1\.12\.0/);
    assert.match(read('components/dashboard/fleet-overview/fleet-pending-settlement.tsx'), /href="\/settlements"/);
    assert.match(read('components/layouts/sidebar.tsx'), /href: '\/settlements'/);
    assert.match(read('app/(defaults)/settlements/[id]/page.tsx'), /canManageSettlements/);
    assert.match(read('lib/api/v1/docs-content.ts'), /settlement\.created/);
    assert.match(read('lib/api/v1/docs-content.ts'), /settlement\.paid/);
});

async function addKey(memory: MemoryApiStore, tenantId: string, scopes: ApiScope[]) {
    const generated = generateApiKey();
    const record: ApiKeyRecord = {
        id: newId(),
        tenantId,
        name: 'Settlements',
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

function authed(url: string, token: string, init: RequestInit = {}) {
    const headers = new Headers(init.headers);
    headers.set('authorization', `Bearer ${token}`);
    return new Request(url, { ...init, headers });
}

test('public settlements API is tenant scoped and enforces status transitions', async () => {
    const auth = new MemoryApiStore();
    auth.addCompany(tenantA, 'North Freight', 'fleet');
    auth.addCompany(tenantB, 'South Freight', 'enterprise');
    const settlements = new MemorySettlementsStore();
    const secretA = await addKey(auth, tenantA, ['settlements:read', 'settlements:write']);
    const secretB = await addKey(auth, tenantB, ['settlements:read', 'settlements:write']);
    const readOnly = await addKey(auth, tenantA, ['settlements:read']);

    const created = await handleCreateSettlement(
        authed('https://tevu.app/api/v1/settlements', secretA, {
            method: 'POST',
            body: JSON.stringify({
                driver_name: 'Ada Driver',
                driver_type: 'owner_operator',
                period_start: '2026-12-15',
                period_end: '2026-12-21',
                items: [{ kind: 'load', description: 'Load L-100', amount_cents: 95000, included: true }],
            }),
        }),
        auth,
        settlements,
        now,
    );
    assert.equal(created.status, 201);
    const createdBody = (await created.json()) as { data: { id: string; net_pay_cents: number } };
    assert.equal(createdBody.data.net_pay_cents, 95000);

    const listedB = await handleListSettlements(authed('https://tevu.app/api/v1/settlements', secretB), auth, settlements, now);
    const listedBBody = (await listedB.json()) as { data: unknown[] };
    assert.equal(listedBBody.data.length, 0);

    const stolen = await handleGetSettlement(authed(`https://tevu.app/api/v1/settlements/${createdBody.data.id}`, secretB), auth, settlements, createdBody.data.id, now);
    assert.equal(stolen.status, 404);

    const forbidden = await handleCreateSettlement(
        authed('https://tevu.app/api/v1/settlements', readOnly, {
            method: 'POST',
            body: JSON.stringify({ driver_name: 'Ada Driver', driver_type: 'company_driver', period_start: '2026-12-15', period_end: '2026-12-21' }),
        }),
        auth,
        settlements,
        now,
    );
    assert.equal(forbidden.status, 403);

    const paidTooSoon = await handlePatchSettlement(
        authed(`https://tevu.app/api/v1/settlements/${createdBody.data.id}`, secretA, { method: 'PATCH', body: JSON.stringify({ status: 'paid', payment_method: 'ACH', payment_reference: '1' }) }),
        auth,
        settlements,
        createdBody.data.id,
        now,
    );
    assert.equal(paidTooSoon.status, 409);

    const approved = await handlePatchSettlement(
        authed(`https://tevu.app/api/v1/settlements/${createdBody.data.id}`, secretA, { method: 'PATCH', body: JSON.stringify({ status: 'approved' }) }),
        auth,
        settlements,
        createdBody.data.id,
        now,
    );
    assert.equal(approved.status, 200);

    const plan = await handleCreatePayPlan(
        authed('https://tevu.app/api/v1/settlements/pay-plans', secretA, {
            method: 'POST',
            body: JSON.stringify({ name: 'OO 80', plan_type: 'percent_of_gross', driver_type: 'owner_operator', percent_of_gross: 80 }),
        }),
        auth,
        settlements,
        now,
    );
    assert.equal(plan.status, 201);

    const deduction = await handleCreateDeduction(
        authed('https://tevu.app/api/v1/settlements/deductions', secretA, {
            method: 'POST',
            body: JSON.stringify({ name: 'Insurance', category: 'insurance', frequency: 'weekly', amount_cents: 15000 }),
        }),
        auth,
        settlements,
        now,
    );
    assert.equal(deduction.status, 201);

    assert.equal((openApiDocument.paths['/settlements'].get as { 'x-status'?: string })['x-status'], 'live');
    assert.ok(openApiDocument.paths['/settlements/{id}'].patch);
    void createCompanyKey;
});

test('settlement migration is idempotent and isolates tenants and drivers', async () => {
    const db = new PGlite({ extensions: { pgcrypto } });
    try {
        await db.exec(read('supabase/tests/bootstrap_auth_stub.sql'));
        await db.exec(read('supabase/migrations/20261217183000_create_tenants.sql'));
        await db.exec(read('supabase/migrations/20261218043000_create_user_access.sql'));
        await db.exec(read('supabase/migrations/20261218060000_create_loads_and_documents.sql'));
        await db.exec(read('supabase/migrations/20261218103000_dispatch_load_fields.sql'));
        await db.exec(read('supabase/migrations/20270202120000_create_fuel_purchases.sql'));
        await db.exec(read('supabase/migrations/20271225120000_create_driver_settlements.sql'));
        await db.exec(read('supabase/migrations/20271225120000_create_driver_settlements.sql'));
        await db.exec(read('supabase/tests/rls_settlements.sql'));
        const forced = await db.query<{ n: number }>(
            `SELECT count(*)::int AS n
             FROM pg_catalog.pg_class AS relation
             JOIN pg_catalog.pg_namespace AS namespace ON namespace.oid = relation.relnamespace
             WHERE namespace.nspname = 'public'
               AND relation.relname IN ('driver_pay_plans', 'settlement_deduction_rules', 'driver_settlements', 'driver_settlement_items')
               AND relation.relrowsecurity
               AND relation.relforcerowsecurity`,
        );
        assert.equal(forced.rows[0]?.n, 4);
    } finally {
        await db.close();
    }
});
