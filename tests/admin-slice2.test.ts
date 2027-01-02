import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { platformHasPermission } from '../lib/admin/permissions';

const root = process.cwd();

function read(relativePath: string) {
    return readFileSync(path.join(root, relativePath), 'utf8');
}

test('slice 2 billing permissions match the owner matrix', () => {
    assert.equal(platformHasPermission('owner', 'billing.refund'), true);
    assert.equal(platformHasPermission('billing', 'billing.refund'), true);
    assert.equal(platformHasPermission('billing', 'billing.edit'), true);
    assert.equal(platformHasPermission('manager', 'billing.edit'), true);
    assert.equal(platformHasPermission('manager', 'billing.refund'), false);
    assert.equal(platformHasPermission('support', 'billing.view'), true);
    assert.equal(platformHasPermission('support', 'billing.edit'), false);
    assert.equal(platformHasPermission('readonly', 'billing.edit'), false);
    assert.equal(platformHasPermission('manager', 'settings.manage'), false);
    assert.equal(platformHasPermission('owner', 'settings.manage'), true);
});

test('slice 2 pages, coming soon placeholders, and admin API docs are wired', () => {
    assert.match(read('lib/app-version.ts'), /1\.13\.0/);
    assert.match(read('app/(admin)/admin/plans/page.tsx'), /PlansPanel/);
    assert.match(read('app/(admin)/admin/billing/page.tsx'), /BillingRevenue/);
    assert.match(read('app/(admin)/admin/health/page.tsx'), /Platform Health/);
    assert.match(read('app/(admin)/admin/settings/page.tsx'), /SettingsPanel/);
    assert.match(read('app/(admin)/admin/notifications/page.tsx'), /NotificationsPanel/);
    assert.match(read('app/(admin)/admin/bruno-ai/page.tsx'), /Coming soon|ComingSoon/);
    assert.match(read('app/(admin)/admin/api/page.tsx'), /ComingSoon/);
    assert.match(read('components/admin/account-detail.tsx'), /AccountBillingPanel/);
    assert.match(read('lib/admin/billing-actions.ts'), /billing.refund/);
    assert.match(read('app/api/v1/admin/[resource]/route.ts'), /loadPlatformStaff/);
    assert.match(read('lib/api/v1/openapi-paths.ts'), /\/admin\/\{resource\}/);
    assert.match(read('lib/api/v1/docs-content.ts'), /\/admin\/\{resource\}/);
    assert.match(read('lib/billing/admin.ts'), /stripeBillingReadError/);
    assert.match(read('lib/admin/platform.ts'), /stripeBillingReadError/);
    assert.match(read('lib/admin/billing-actions.ts'), /stripeBillingReadError/);
    assert.match(read('supabase/migrations/20270103196000_admin_console_slice2.sql'), /signup_approval_required/);
    assert.match(read('supabase/migrations/20270103196000_admin_console_slice2.sql'), /CREATE TABLE IF NOT EXISTS public.api_scopes/);
    assert.doesNotMatch(read('supabase/migrations/20270103196000_admin_console_slice2.sql'), /ADD CONSTRAINT api_keys_scopes_check/);
    assert.doesNotMatch(read('components/admin/account-detail.tsx'), /Delete account/);
    assert.match(read('lib/auth/account.ts'), /pendingApproval/);
    assert.match(read('middleware.ts'), /\/pending-approval/);
    const billingPanel = read('components/admin/account-billing-panel.tsx');
    assert.match(billingPanel, /Cancel\/Reactivate/);
    assert.match(billingPanel, /Invoices & credits/);
    assert.match(billingPanel, /No card on file|cardLabel/);
    assert.match(billingPanel, /disabled=\{!canEdit \|\| !canReactivate\}/);
    assert.match(billingPanel, /disabled=\{!canEdit \|\| !hasCard\}/);
    assert.match(billingPanel, /Credit amount/);
    assert.match(billingPanel, />\$</);
    assert.match(billingPanel, /AdminNote/);
    assert.doesNotMatch(billingPanel, /text-danger/);
    assert.match(read('components/admin/billing-revenue.tsx'), /AdminNote/);
    assert.doesNotMatch(read('components/admin/billing-revenue.tsx'), /stripeError \? <p className="text-sm text-danger"/);
    assert.match(read('components/admin/account-detail.tsx'), /Deactivate account/);
    assert.match(read('components/admin/account-detail.tsx'), /toast\.success/);
});
