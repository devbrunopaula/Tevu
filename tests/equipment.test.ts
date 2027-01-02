import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import {
    handleCreateDvir,
    handleCreateEquipment,
    handleCreateMaintenance,
    handleCreatePmSchedule,
    handleUploadMaintenanceInvoice,
    handleGetEquipment,
    handleListEquipment,
    handlePatchDvir,
    handlePatchPmSchedule,
} from '../lib/api/v1/equipment-handlers';
import { MemoryEquipmentStore } from '../lib/api/v1/equipment-memory-store';
import { generateApiKey, newId } from '../lib/api/v1/keys';
import { MemoryApiStore } from '../lib/api/v1/memory-store';
import { openApiDocument } from '../lib/api/v1/openapi';
import type { ApiKeyRecord, ApiScope } from '../lib/api/v1/types';
import { canAccessPath, visibleNavHrefs } from '../lib/auth/access';
import { canManageEquipmentFleet, canModifyPmSchedules } from '../lib/equipment/access';
import { dvirStatusFromDefects, emptyDvirChecklist } from '../lib/equipment/dvir';
import { equipmentKpis, formatUsdFromCents } from '../lib/equipment/kpis';
import { completePmSchedule, nextDueFromInterval, pmReadiness } from '../lib/equipment/pm';
import { buildEquipmentInvoicePath, isEquipmentInvoicePath } from '../lib/equipment/storage';
import { FIXTURE_DVIRS, FIXTURE_LOGS, FIXTURE_SCHEDULES, FIXTURE_TODAY, FIXTURE_UNITS } from '../lib/equipment/fixture';

const root = process.cwd();
const tenantA = '00000000-0000-4000-8000-0000000000b1';
const tenantB = '00000000-0000-4000-8000-0000000000b2';
const now = new Date('2026-12-24T15:00:00.000Z');

function read(relativePath: string) {
    return readFileSync(path.join(root, relativePath), 'utf8');
}

test('PM next due uses interval miles and days, and due-soon windows', () => {
    const next = nextDueFromInterval({
        intervalMiles: 25000,
        intervalDays: 90,
        lastPerformedOdometer: 100000,
        lastPerformedOn: '2026-10-01',
        currentOdometer: 100000,
        today: '2026-12-24',
    });
    assert.equal(next.nextDueOdometer, 125000);
    assert.equal(next.nextDueOn, '2026-12-30');
    assert.equal(
        pmReadiness({ nextDueOdometer: 125000, nextDueOn: '2026-12-30', dueSoonMiles: 2500, dueSoonDays: 30, isActive: true }, 123000, '2026-12-24'),
        'due_soon',
    );
    assert.equal(
        pmReadiness({ nextDueOdometer: 125000, nextDueOn: '2027-06-01', dueSoonMiles: 2500, dueSoonDays: 30, isActive: true }, 125000, '2026-12-24'),
        'overdue',
    );
    const completed = completePmSchedule(
        {
            id: 's1',
            tenantId: tenantA,
            unitId: 'u1',
            serviceName: 'PM-A Oil & Filters',
            intervalMiles: 25000,
            intervalDays: null,
            dueSoonMiles: 2500,
            dueSoonDays: 30,
            lastPerformedOdometer: 100000,
            lastPerformedOn: '2026-01-01',
            nextDueOdometer: 125000,
            nextDueOn: null,
            isActive: true,
            isDemo: false,
            createdAt: now.toISOString(),
            updatedAt: now.toISOString(),
        },
        { odometer: 126000, performedOn: '2026-12-24' },
    );
    assert.equal(completed.nextDueOdometer, 151000);
});

test('DVIR defects flip status and fixture KPIs match the fleet board', () => {
    const checklist = emptyDvirChecklist();
    assert.equal(dvirStatusFromDefects(checklist), 'pass');
    checklist[0]!.checked = true;
    assert.equal(dvirStatusFromDefects(checklist), 'defects_found');
    const kpis = equipmentKpis({ units: FIXTURE_UNITS, logs: FIXTURE_LOGS, schedules: FIXTURE_SCHEDULES, dvirs: FIXTURE_DVIRS, today: FIXTURE_TODAY });
    assert.equal(kpis.truckCount, 3);
    assert.equal(kpis.trailerCount, 2);
    assert.equal(kpis.openRepairs, 1);
    assert.match(kpis.openRepairHint, /Unit #108/);
    assert.equal(formatUsdFromCents(kpis.ytdCostCents), '$18,420');
    assert.equal(canManageEquipmentFleet('driver'), false);
    assert.equal(canModifyPmSchedules('dispatcher'), true);
    assert.equal(canAccessPath('driver', '/equipment'), true);
    assert.equal(visibleNavHrefs('tenant_owner').includes('/equipment'), true);
});

test('invoice storage paths stay tenant scoped', () => {
    const tenantId = '44444444-4444-4444-8444-444444444444';
    const pathName = buildEquipmentInvoicePath(tenantId, 'Brake Job.PDF', '55555555-5555-4555-8555-555555555555');
    assert.equal(pathName.startsWith(`${tenantId}/equipment/`), true);
    assert.equal(isEquipmentInvoicePath(tenantId, pathName), true);
    assert.equal(isEquipmentInvoicePath(tenantId, 'other/equipment/file.pdf'), false);
});

test('equipment UI copy, toasts, and version ship together', () => {
    const board = read('components/equipment/equipment-board.tsx');
    assert.match(board, /Equipment & Maintenance/);
    assert.match(board, /Upload Invoice/);
    assert.match(board, /\+ Add Unit/);
    assert.match(board, /Trucks & Trailers/);
    assert.match(board, /Maint Log/);
    assert.match(board, /Fleet Assets & PM Readiness/);
    assert.match(board, /Search unit #, VIN, make/);
    assert.match(board, /Columns ▾/);
    assert.match(board, /Reset Defaults/);
    assert.match(board, /Log Repair \/ Invoice/);
    assert.match(board, /Start DVIR/);
    assert.match(board, /toast\.success/);
    assert.match(board, /pt-\[10px\]/);
    assert.match(board, /mt-\[10px\]/);
    assert.doesNotMatch(board, /style=\{\{/);
    assert.match(read('components/layouts/sidebar.tsx'), /href: '\/equipment'/);
    assert.doesNotMatch(read('components/layouts/sidebar.tsx'), /href: '\/maintenance'/);
    assert.match(read('app/(defaults)/maintenance/page.tsx'), /redirect\('\/equipment'\)/);
    assert.match(read('lib/app-version.ts'), /1\.10\.0/);
    assert.match(read('lib/api/v1/docs-content.ts'), /equipment\.pm_due/);
    assert.match(read('lib/api/v1/docs-content.ts'), /equipment\.dvir_defect_reported/);
    assert.match(read('lib/api/v1/docs-content.ts'), /equipment\.repair_logged/);
    assert.equal((openApiDocument.paths['/equipment'].get as { 'x-status'?: string })['x-status'], 'live');
});

async function addKey(memory: MemoryApiStore, tenantId: string, scopes: ApiScope[]) {
    const generated = generateApiKey();
    const record: ApiKeyRecord = {
        id: newId(),
        tenantId,
        name: 'Equipment',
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

test('public equipment API is tenant scoped', async () => {
    const auth = new MemoryApiStore();
    auth.addCompany(tenantA, 'North Freight', 'fleet');
    auth.addCompany(tenantB, 'South Freight', 'enterprise');
    const store = new MemoryEquipmentStore();
    const secretA = await addKey(auth, tenantA, ['equipment:read', 'equipment:write']);
    const secretB = await addKey(auth, tenantB, ['equipment:read', 'equipment:write']);
    const readOnly = await addKey(auth, tenantA, ['equipment:read']);

    const created = await handleCreateEquipment(
        authed('https://tevu.app/api/v1/equipment', secretA, {
            method: 'POST',
            body: JSON.stringify({ unit_number: '101', unit_type: 'tractor', make: 'Freightliner', current_odometer: 1000 }),
        }),
        auth,
        store,
        now,
    );
    assert.equal(created.status, 201);
    const createdBody = (await created.json()) as { data: { id: string } };

    const listedB = await handleListEquipment(authed('https://tevu.app/api/v1/equipment', secretB), auth, store, now);
    const listedBBody = (await listedB.json()) as { data: unknown[] };
    assert.equal(listedBBody.data.length, 0);

    const stolen = await handleGetEquipment(authed(`https://tevu.app/api/v1/equipment/${createdBody.data.id}`, secretB), auth, store, createdBody.data.id, now);
    assert.equal(stolen.status, 404);

    const forbidden = await handleCreateEquipment(
        authed('https://tevu.app/api/v1/equipment', readOnly, {
            method: 'POST',
            body: JSON.stringify({ unit_number: '102', unit_type: 'tractor' }),
        }),
        auth,
        store,
        now,
    );
    assert.equal(forbidden.status, 403);

    const repair = await handleCreateMaintenance(
        authed('https://tevu.app/api/v1/equipment/maintenance', secretA, {
            method: 'POST',
            body: JSON.stringify({ unit_id: createdBody.data.id, category: 'repair', title: 'Brake job', cost_cents: 186000, status: 'in_shop' }),
        }),
        auth,
        store,
        now,
    );
    assert.equal(repair.status, 201);
    const repairBody = (await repair.json()) as { data: { id: string } };
    const uploaded = await handleUploadMaintenanceInvoice(
        authed(`https://tevu.app/api/v1/equipment/maintenance/${repairBody.data.id}/invoice`, secretA, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ file_name: 'brake-job.pdf', mime_type: 'application/pdf', content_base64: Buffer.from('%PDF-1.4').toString('base64') }),
        }),
        auth,
        store,
        repairBody.data.id,
        now,
    );
    assert.equal(uploaded.status, 200);
    const uploadedBody = (await uploaded.json()) as { data: { has_invoice: boolean } };
    assert.equal(uploadedBody.data.has_invoice, true);
    const stolenInvoice = await handleUploadMaintenanceInvoice(
        authed(`https://tevu.app/api/v1/equipment/maintenance/${repairBody.data.id}/invoice`, secretB, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ file_name: 'stolen.pdf', mime_type: 'application/pdf', content_base64: Buffer.from('%PDF-1.4').toString('base64') }),
        }),
        auth,
        store,
        repairBody.data.id,
        now,
    );
    assert.equal(stolenInvoice.status, 404);

    const pm = await handleCreatePmSchedule(
        authed('https://tevu.app/api/v1/equipment/pm-schedules', secretA, {
            method: 'POST',
            body: JSON.stringify({ unit_id: createdBody.data.id, service_name: 'PM-A Oil & Filters', interval_miles: 25000 }),
        }),
        auth,
        store,
        now,
    );
    assert.equal(pm.status, 201);
    const pmBody = (await pm.json()) as { data: { id: string; next_due_odometer: number } };
    assert.equal(pmBody.data.next_due_odometer, 26000);

    const completed = await handlePatchPmSchedule(
        authed(`https://tevu.app/api/v1/equipment/pm-schedules/${pmBody.data.id}`, secretA, {
            method: 'PATCH',
            body: JSON.stringify({ completed: true, odometer: 26000, performed_on: '2026-12-24' }),
        }),
        auth,
        store,
        pmBody.data.id,
        now,
    );
    assert.equal(completed.status, 200);

    const dvir = await handleCreateDvir(
        authed('https://tevu.app/api/v1/equipment/dvirs', secretA, {
            method: 'POST',
            body: JSON.stringify({
                unit_id: createdBody.data.id,
                inspection_type: 'pre_trip',
                defects: [{ id: 'brakes', label: 'Brakes', checked: true }],
            }),
        }),
        auth,
        store,
        now,
    );
    assert.equal(dvir.status, 201);
    const dvirBody = (await dvir.json()) as { data: { id: string; status: string } };
    assert.equal(dvirBody.data.status, 'defects_found');

    const resolved = await handlePatchDvir(authed(`https://tevu.app/api/v1/equipment/dvirs/${dvirBody.data.id}`, secretA, { method: 'PATCH', body: '{}' }), auth, store, dvirBody.data.id, now);
    assert.equal(resolved.status, 200);
});

test('equipment migration is idempotent and isolates tenants', async () => {
    const db = new PGlite({ extensions: { pgcrypto } });
    try {
        await db.exec(read('supabase/tests/bootstrap_auth_stub.sql'));
        await db.exec(read('supabase/migrations/20261217183000_create_tenants.sql'));
        await db.exec(read('supabase/migrations/20261218043000_create_user_access.sql'));
        await db.exec(read('supabase/migrations/20271226120000_create_equipment_maintenance.sql'));
        await db.exec(read('supabase/migrations/20271226120000_create_equipment_maintenance.sql'));
        await db.exec(read('supabase/tests/rls_equipment.sql'));
        const forced = await db.query<{ n: number }>(
            `SELECT count(*)::int AS n
             FROM pg_catalog.pg_class AS relation
             JOIN pg_catalog.pg_namespace AS namespace ON namespace.oid = relation.relnamespace
             WHERE namespace.nspname = 'public'
               AND relation.relname IN ('equipment_units', 'equipment_maintenance_logs', 'equipment_pm_schedules', 'equipment_dvirs')
               AND relation.relrowsecurity
               AND relation.relforcerowsecurity`,
        );
        assert.equal(forced.rows[0]?.n, 4);
    } finally {
        await db.close();
    }
});
