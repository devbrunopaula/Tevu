import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { activityActionLabel, activityDiffRows, activityRoleLabel, formatActivityTimestamp, formatActivityTimestampUtc, staffShortName, tenantActorLabel } from '../lib/activity/format';
import { visibleAccountSettingsTabs } from '../lib/billing/subscription';
import { API_SCOPES } from '../lib/api/v1/types';

const root = process.cwd();

function read(relativePath: string) {
    return readFileSync(path.join(root, relativePath), 'utf8');
}

test('audit log tab is limited to owners and office admins', () => {
    assert.equal(visibleAccountSettingsTabs('tenant_owner').includes('audit-log'), true);
    assert.equal(visibleAccountSettingsTabs('dispatcher').includes('audit-log'), true);
    assert.equal(visibleAccountSettingsTabs('driver').includes('audit-log'), false);
});

test('activity labels and diffs stay readable', () => {
    assert.equal(activityActionLabel('load.created'), 'Created');
    assert.equal(activityActionLabel('load.status_changed'), 'Updated');
    assert.deepEqual(activityDiffRows({ status: 'Booked' }, { status: 'In Transit' }), [{ field: 'Status', before: 'Booked', after: 'In Transit' }]);
});

test('public API exposes audit:read and the activity endpoint', () => {
    assert.equal(API_SCOPES.includes('audit:read'), true);
    assert.match(read('app/api/v1/activity/route.ts'), /audit:read/);
    assert.match(read('lib/api/v1/openapi-paths.ts'), /'\/activity'/);
    assert.match(read('lib/api/v1/docs-content.ts'), /audit:read/);
    assert.match(read('supabase/migrations/20270103172000_tenant_audit_log.sql'), /audit:read/);
    assert.match(read('supabase/migrations/20270103172000_tenant_audit_log.sql'), /CREATE TABLE IF NOT EXISTS public.api_scopes/);
    assert.match(read('supabase/migrations/20270103175000_api_scopes_audit_read.sql'), /ON CONFLICT \(scope\) DO NOTHING/);
    assert.doesNotMatch(read('supabase/migrations/20270103175000_api_scopes_audit_read.sql'), /ADD CONSTRAINT api_keys_scopes_check/);
    assert.doesNotMatch(read('supabase/migrations/20270103172000_tenant_audit_log.sql'), /ADD CONSTRAINT api_keys_scopes_check/);
});

test('audit scope migration keeps scopes already allowed by other pull requests', async () => {
    const db = new PGlite();
    try {
        await db.exec(`
          CREATE TABLE public.api_keys (
            id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
            scopes text[] NOT NULL,
            CONSTRAINT api_keys_scopes_check CHECK (
              cardinality(scopes) BETWEEN 1 AND 21
              AND scopes <@ ARRAY[
                'loads:read', 'loads:write', 'documents:read', 'documents:write',
                'costs:read', 'costs:write', 'settlements:read', 'settlements:write',
                'equipment:read', 'equipment:write', 'ifta:read', 'eld:write',
                'telematics:write', 'freight_intel:read', 'freight_intel:write',
                'integrations:read', 'reports:read', 'billing:read',
                'contacts:read', 'contacts:write'
              ]::text[]
            )
          );
        `);
        await db.exec(read('supabase/migrations/20270103175000_api_scopes_audit_read.sql'));
        const constraint = await db.query<{ def: string }>(
            `SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conname = 'api_keys_scopes_check'`,
        );
        assert.equal(constraint.rows.length, 0);
        const scopes = await db.query<{ scope: string }>(`SELECT scope FROM public.api_scopes`);
        const allowed = scopes.rows.map((row) => row.scope);
        assert.equal(allowed.includes('audit:read'), true);
        assert.equal(allowed.includes('billing:read'), true);
        assert.equal(allowed.includes('contacts:read'), true);
        assert.equal(allowed.includes('contacts:write'), true);
        await db.exec(`INSERT INTO public.api_keys (scopes) VALUES (ARRAY['billing:read', 'contacts:write', 'audit:read'])`);
    } finally {
        await db.close();
    }
});

test('actor labels identify the person and staff stay masked for tenants', () => {
    assert.equal(staffShortName('Bruno Paula'), 'Bruno P.');
    assert.equal(tenantActorLabel('user', 'Bruno Paula', 'tenant_owner'), 'Bruno Paula · Account Owner');
    assert.equal(activityRoleLabel('user', 'tenant_owner'), 'Account Owner');
    assert.equal(tenantActorLabel('staff', 'Bruno Paula', 'support'), 'Tevu Support · Bruno P.');
    const helper = read('lib/activity/log.ts');
    assert.match(helper, /resolveSessionActor/);
    assert.doesNotMatch(helper, /input\.actorId|input\.actorName|input\.actorEmail/);
    assert.match(read('lib/activity/record-settings.ts'), /requireAccess/);
    assert.doesNotMatch(read('lib/activity/record-settings.ts'), /actorId|actorName/);
    assert.match(read('supabase/migrations/20270103173000_activity_actor_snapshot.sql'), /actor_name text/);
    assert.match(read('supabase/migrations/20270103173000_activity_actor_snapshot.sql'), /actor snapshot is required/);
});

test('key tenant actions write activity through the shared helper', () => {
    assert.match(read('app/(defaults)/loads/actions.ts'), /recordTenantActivity/);
    assert.match(read('app/(defaults)/fuel/actions.ts'), /fuel.created/);
    assert.match(read('app/api/team/invites/route.ts'), /user.invited/);
    assert.match(read('app/api/onboarding/truck-setup/route.ts'), /settings.updated/);
    assert.match(read('app/api/integrations/motive/callback/route.ts'), /integration.connected/);
    assert.match(read('app/api/integrations/quickbooks/callback/route.ts'), /integration.connected/);
    assert.match(read('lib/api/v1/handlers.ts'), /recordApiKeyActivity/);
    assert.match(read('components/users/account-settings/audit-log-panel.tsx'), /Activity is kept for your account/);
    assert.match(read('components/users/account-settings/audit-log-panel.tsx'), /actor_email/);
    assert.match(read('components/users/account-settings/audit-log-panel.tsx'), /ip_address/);
    assert.match(read('components/admin/audit-table.tsx'), /Filter by user/);
    assert.match(read('components/admin/account-detail.tsx'), /actor_name/);
    assert.match(read('components/admin/audit-table.tsx'), /account_name/);
    assert.match(read('components/admin/audit-table.tsx'), /Request ID/);
    assert.match(read('components/admin/audit-table.tsx'), /\/admin\/accounts\//);
    assert.doesNotMatch(read('components/admin/audit-table.tsx'), /row\.target \?\? row\.tenant_id/);
    assert.equal(formatActivityTimestamp('2027-01-01T23:58:00.000Z', 'America/New_York').includes('6:58'), true);
    assert.match(formatActivityTimestampUtc('2027-01-01T23:58:00.000Z'), /UTC/);
    assert.match(read('supabase/migrations/20270103174000_tenant_timezone.sql'), /America\/New_York/);
});
