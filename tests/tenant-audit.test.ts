import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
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
    assert.match(read('supabase/migrations/20280101140000_tenant_audit_log.sql'), /audit:read/);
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
    assert.match(read('supabase/migrations/20280101150000_activity_actor_snapshot.sql'), /actor_name text/);
    assert.match(read('supabase/migrations/20280101150000_activity_actor_snapshot.sql'), /actor snapshot is required/);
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
    assert.match(read('supabase/migrations/20280101160000_tenant_timezone.sql'), /America\/New_York/);
});
