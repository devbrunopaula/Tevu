import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { platformHasPermission, PLATFORM_STAFF_ROLES } from '../lib/admin/permissions';
import { fingerprintError, redactErrorText, shortErrorId } from '../lib/errors/redact';

const root = process.cwd();

function read(relativePath: string) {
    return readFileSync(path.join(root, relativePath), 'utf8');
}

test('permission matrix matches the owner brief', () => {
    assert.equal(platformHasPermission('owner', 'staff.manage'), true);
    assert.equal(platformHasPermission('owner', 'accounts.anonymize'), true);
    assert.equal(platformHasPermission('manager', 'accounts.create'), true);
    assert.equal(platformHasPermission('manager', 'accounts.deactivate'), true);
    assert.equal(platformHasPermission('manager', 'staff.manage'), false);
    assert.equal(platformHasPermission('support', 'accounts.deactivate'), false);
    assert.equal(platformHasPermission('support', 'accounts.create'), false);
    assert.equal(platformHasPermission('support', 'accounts.notes'), true);
    assert.equal(platformHasPermission('support', 'errors.view'), true);
    assert.equal(platformHasPermission('support', 'errors.stack'), false);
    assert.equal(platformHasPermission('billing', 'billing.view'), true);
    assert.equal(platformHasPermission('billing', 'accounts.create'), false);
    assert.equal(platformHasPermission('billing', 'accounts.deactivate'), false);
    assert.equal(platformHasPermission('readonly', 'accounts.view'), true);
    assert.equal(platformHasPermission('readonly', 'accounts.notes'), false);
    assert.equal(platformHasPermission(null, 'accounts.view'), false);
    assert.deepEqual([...PLATFORM_STAFF_ROLES], ['owner', 'manager', 'support', 'billing', 'readonly']);
});

test('admin actions check permissions on the server and never delete an account', () => {
    const actions = read('lib/admin/actions.ts');
    assert.match(actions, /requirePlatformPermission\('accounts.deactivate'\)/);
    assert.match(actions, /requirePlatformPermission\('accounts.create'\)/);
    assert.match(actions, /requirePlatformPermission\('accounts.change_plan'\)/);
    assert.match(actions, /requirePlatformPermission\('staff.manage'\)/);
    assert.doesNotMatch(actions, /delete from public\.tenants|admin_delete|\.delete\(/i);
    const route = read('app/api/admin/accounts/[id]/route.ts');
    assert.match(route, /status: 405/);
    assert.match(route, /cannot be deleted/);
    const ui = read('components/admin/account-detail.tsx');
    assert.doesNotMatch(ui, /Delete account/);
    assert.match(ui, /Deactivate/);
});

test('self-serve signup is marked and appears as a new account source', () => {
    const migration = read('supabase/migrations/20270103190000_admin_console_foundations.sql');
    assert.match(migration, /signup_source/);
    assert.match(migration, /'self_serve'/);
    assert.match(migration, /account.created_self_serve/);
    assert.match(read('components/admin/accounts-table.tsx'), /NEW/);
});

test('error redaction strips emails, phones, and secrets', () => {
    const redacted = redactErrorText('Contact ada@example.com or 415-555-0100 password=hunter2');
    assert.equal(redacted?.includes('ada@example.com'), false);
    assert.equal(redacted?.includes('415-555-0100'), false);
    assert.equal(redacted?.includes('hunter2'), false);
    assert.match(redacted ?? '', /redacted-email/);
    assert.equal(fingerprintError({ name: 'Error', route: '/loads', message: 'boom' }), fingerprintError({ name: 'Error', route: '/loads', message: 'boom' }));
    assert.equal(shortErrorId('abcd1234-ffff').length, 8);
});

test('error capture route derives tenant from auth and ignores client tenant ids', () => {
    const route = read('app/api/errors/route.ts');
    assert.match(route, /access.tenant\?\.id/);
    assert.match(route, /access.user\?\.id/);
    assert.doesNotMatch(route, /body\.tenantId/);
    assert.match(read('lib/errors/log.ts'), /p_tenant_id: input.tenantId/);
});

test('admin console shell is standalone and version is 1.12.0', () => {
    assert.match(read('lib/app-version.ts'), /APP_VERSION = '1.12.0'/);
    assert.match(read('app/(admin)/layout.tsx'), /AdminShell/);
    assert.match(read('components/admin/admin-shell.tsx'), /ADMIN CONSOLE/);
    assert.match(read('components/admin/admin-shell.tsx'), /Error Log/);
    assert.match(read('components/admin/error-log-table.tsx'), /No errors recorded\./);
    assert.match(read('components/admin/error-log-table.tsx'), /Errors appear here automatically\. Customers see an Error ID on the error page\./);
    assert.match(read('lib/auth/access.ts'), /Account Owner/);
    assert.doesNotMatch(read('components/admin/admin-shell.tsx'), /Landstar/);
});
