import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import {
    companyLogoObjectPath,
    isOwnCompanyLogoPath,
    validateCompanyEmail,
    validateCompanyPhone,
    validateCompanySettingsForm,
    canSeeCompanySettings,
} from '../lib/account/company-settings';
import { buildTruckSetupPatch } from '../lib/onboarding/truck-setup-patch';
import { visibleAccountSettingsTabs, resolveAccountSettingsTab } from '../lib/billing/subscription';

const TENANT = '00000000-0000-4000-8000-0000000000a1';
const OTHER = '00000000-0000-4000-8000-0000000000b2';

test('company contact validation accepts empty optional fields', () => {
    assert.equal(validateCompanyPhone(''), null);
    assert.equal(validateCompanyEmail(''), null);
    assert.equal(validateCompanyPhone('(555) 123-4567'), null);
    assert.equal(validateCompanyEmail('ops@example.com'), null);
    assert.match(validateCompanyPhone('123') ?? '', /10-digit/);
    assert.match(validateCompanyEmail('not-an-email') ?? '', /valid email/);
});

test('company logo paths stay inside the workspace folder', () => {
    assert.equal(companyLogoObjectPath(TENANT, 'image/png'), `${TENANT}/logo.png`);
    assert.equal(isOwnCompanyLogoPath(TENANT, `${TENANT}/logo.png`), true);
    assert.equal(isOwnCompanyLogoPath(TENANT, `${OTHER}/logo.png`), false);
    assert.equal(isOwnCompanyLogoPath(TENANT, `${TENANT}/../${OTHER}/logo.png`), false);
});

test('company settings form requires company name and truck fields', () => {
    const errors = validateCompanySettingsForm({
        companyName: '',
        companyAddress: '1 Main St',
        city: 'Dallas',
        baseState: 'Texas',
        zipCode: '75001',
        companyPhone: '',
        companyEmail: '',
        truckUnitNumber: '',
        revenueSharePercent: '65',
        equipmentChip: 'Dry Van',
        customEquipment: '',
        trailerMode: 'company_pool',
        trailerNumber: '',
    });
    assert.equal(errors.companyName, 'Enter your company name.');
    assert.equal(errors.truckUnitNumber, 'Enter your truck or unit number.');
});

test('API patch maps company phone and email', () => {
    const patch = buildTruckSetupPatch({ companyPhone: '(555) 123-4567', companyEmail: 'dispatch@example.com' });
    assert.equal(patch.error, null);
    assert.equal(patch.patch.company_phone, '(555) 123-4567');
    assert.equal(patch.patch.company_email, 'dispatch@example.com');
    const badPhone = buildTruckSetupPatch({ companyPhone: '12' });
    assert.ok(badPhone.error);
});

test('account tabs include company for owners only', () => {
    assert.equal(canSeeCompanySettings('tenant_owner'), true);
    assert.equal(canSeeCompanySettings('driver'), false);
    assert.deepEqual(visibleAccountSettingsTabs('tenant_owner'), ['personal', 'company', 'payment-details', 'subscription', 'preferences', 'security']);
    assert.deepEqual(visibleAccountSettingsTabs('driver'), ['personal', 'preferences', 'security']);
    assert.equal(resolveAccountSettingsTab('home', 'driver'), 'personal');
    assert.equal(resolveAccountSettingsTab('company', 'driver'), 'personal');
});

test('company tab UI wiring and quick setup polish', () => {
    const root = process.cwd();
    const settings = readFileSync(path.join(root, 'components/users/account-settings/components-users-account-settings-tabs.tsx'), 'utf8');
    const modal = readFileSync(path.join(root, 'components/dashboard/first-visit-setup-modal.tsx'), 'utf8');
    const header = readFileSync(path.join(root, 'components/layouts/header.tsx'), 'utf8');
    const migration = readFileSync(path.join(root, 'supabase/migrations/20261230120000_tenant_company_settings.sql'), 'utf8');

    assert.match(settings, /CompanyTabPanel/);
    assert.match(settings, /tabs === 'personal'/);
    assert.doesNotMatch(settings, /danger-zone/);
    assert.match(settings, /AccountAvatar name=\{card\.displayName \|\| profile\.email\} src=\{card\.avatarUrl\} className="h-28 w-28/);
    assert.doesNotMatch(settings, /dotSide=/);

    assert.doesNotMatch(modal, /static=\{pending\}/);
    assert.match(modal, /label="State"/);
    assert.match(modal, /btn-outline-primary btn-sm sm:hidden/);

    assert.match(header, /data-topbar-item="inbox"/);
    assert.match(header, /data-topbar-item="settings"/);
    assert.match(header, /IconSettings/);
    const inbox = header.indexOf('data-topbar-item="inbox"');
    const settingsItem = header.indexOf('data-topbar-item="settings"');
    const lock = header.indexOf('data-topbar-item="lock-screen"');
    assert.ok(inbox < settingsItem && settingsItem < lock);

    assert.match(migration, /company_phone text/);
    assert.match(migration, /update_workspace_company_name/);
});

test('subscription plan cards use three columns from md breakpoint', () => {
    const panel = readFileSync(path.join(process.cwd(), 'components/users/account-settings/subscription-panel.tsx'), 'utf8');
    assert.match(panel, /md:grid-cols-3 md:items-start md:gap-4 md:pt-4 lg:gap-6/);
    assert.match(panel, /md:-mt-4 lg:px-7 lg:pb-7 lg:pt-11/);
    assert.match(panel, /text-\[32px\][\s\S]*lg:text-\[40px\]/);
});