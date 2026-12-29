import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Provider } from 'react-redux';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime.js';
import { PathnameContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime.js';
import Sidebar, { initialSidebarMenu } from '../components/layouts/sidebar';
import { canAccessPath, type AccountSummary } from '../lib/auth/access';
import { legacyAccountSettingsHref } from '../lib/settings/navigation';
import { setLocale } from '../i18n';
import store from '../store';

const owner: AccountSummary = {
    name: 'Ada Owner',
    email: 'ada@tevu.app',
    role: 'tenant_owner',
    roleLabel: 'BCO Tenant Owner',
    avatarUrl: null,
};

const driver: AccountSummary = {
    name: 'Dee Driver',
    email: 'dee@tevu.app',
    role: 'driver',
    roleLabel: 'Driver',
    avatarUrl: null,
};

const admin: AccountSummary = {
    name: 'Pat Admin',
    email: 'pat@tevu.app',
    role: 'platform_super_admin',
    roleLabel: 'Platform Super Admin',
    avatarUrl: null,
};

const router = {
    back() {},
    forward() {},
    refresh() {},
    push() {},
    replace() {},
    prefetch() {},
};

function reduxStore() {
    return 'getState' in store ? store : (store as { default: typeof store }).default;
}

function renderAt(pathname: string, account: AccountSummary) {
    const node: ReactNode = createElement(Sidebar, { account });
    return renderToStaticMarkup(
        createElement(
            PathnameContext.Provider,
            { value: pathname },
            createElement(AppRouterContext.Provider, { value: router as never }, createElement(Provider, { store: reduxStore() } as never, node)),
        ),
    );
}

test('legacy account settings URLs map onto the settings pages', () => {
    assert.equal(legacyAccountSettingsHref(''), '/settings/account');
    assert.equal(legacyAccountSettingsHref('?tab=company'), '/settings/account?tab=company');
    assert.equal(legacyAccountSettingsHref('?tab=subscription&billing=success'), '/settings/account?tab=subscription&billing=success');
    assert.equal(legacyAccountSettingsHref('?tab=preferences&edit=general'), '/settings/account?tab=preferences&edit=general');
    assert.equal(legacyAccountSettingsHref('?tab=security'), '/settings/security');
    assert.equal(legacyAccountSettingsHref('?tab=security&edit=1'), '/settings/security?edit=1');
    assert.equal(legacyAccountSettingsHref('?tab=api'), '/settings/api');
    assert.equal(legacyAccountSettingsHref('?tab=API'), '/settings/api');
    assert.equal(initialSidebarMenu('/settings/import'), 'settings');
    assert.equal(initialSidebarMenu('/loads'), 'loads');
});

test('settings routes keep drivers on account and security only', () => {
    for (const path of ['/settings/account', '/settings/security']) {
        assert.equal(canAccessPath('driver', path), true, path);
        assert.equal(canAccessPath('tenant_owner', path), true, path);
    }
    for (const path of ['/settings/costs', '/settings/import', '/settings/integrations', '/settings/marketplace', '/settings/api']) {
        assert.equal(canAccessPath('driver', path), false, path);
        assert.equal(canAccessPath('dispatcher', path), true, path);
        assert.equal(canAccessPath('tenant_owner', path), true, path);
    }
});

test('the user section lists profile, settings pages, and API docs', () => {
    setLocale('en');
    const html = renderAt('/settings/import', owner);
    const userAt = html.indexOf('>User<');
    const profileAt = html.indexOf('>Profile<');
    const settingsAt = html.indexOf('>Settings<');
    const accountAt = html.indexOf('>Account<');
    const costsAt = html.indexOf('>Costs<');
    const importAt = html.indexOf('>Import<');
    const integrationsAt = html.indexOf('>Integrations<');
    const marketplaceAt = html.indexOf('>Marketplace<');
    const apiAt = html.indexOf('>API<');
    const securityAt = html.indexOf('>Security<');
    const contactsAt = html.indexOf('>Contacts<');
    const docsAt = html.indexOf('>API Docs<');
    assert.ok(userAt > -1 && profileAt > userAt && settingsAt > profileAt, 'Profile sits above Settings');
    assert.ok(accountAt > settingsAt && costsAt > accountAt && importAt > costsAt, 'settings pages stay in order');
    assert.ok(integrationsAt > importAt && marketplaceAt > integrationsAt && apiAt > marketplaceAt && securityAt > apiAt && contactsAt > securityAt && docsAt > contactsAt, 'Contacts sits under User after Settings and before API Docs');
    assert.match(html, /href="\/docs"/);
    assert.match(html, /href="\/contacts"/);
    const importAnchor = html.match(/<a[^>]*href="\/settings\/import"[^>]*>/)?.[0] ?? '';
    assert.match(importAnchor, /\bactive\b/);
    assert.equal(html.includes('href="/admin/api"'), false);
    assert.equal(html.includes('href="/admin/bruno-ai"'), false);
    assert.equal(html.includes('href="/freight-intel/calculator"'), true);

    const driverHtml = renderAt('/settings/account', driver);
    assert.match(driverHtml, /href="\/settings\/account"/);
    assert.match(driverHtml, /href="\/settings\/security"/);
    assert.equal(driverHtml.includes('href="/settings/costs"'), false);
    assert.equal(driverHtml.includes('href="/settings/api"'), false);
    assert.match(driverHtml, /href="\/docs"/);

    const adminHtml = renderAt('/admin/api', admin);
    assert.match(adminHtml, /href="\/admin\/api"/);
    assert.match(adminHtml, /href="\/admin\/bruno-ai"/);
    assert.equal(adminHtml.includes('href="/bco-driver-test"'), false);
});

function customerCopy(source: string): string {
    return Array.from(source.matchAll(/`(?:\\.|[^`\\])*`|'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"/g))
        .map((match) => match[0])
        .join('\n');
}

test('settings pages avoid internal jargon and keep the API docs link', () => {
    const files = [
        'app/(defaults)/settings/account/page.tsx',
        'app/(defaults)/settings/costs/page.tsx',
        'app/(defaults)/settings/import/page.tsx',
        'app/(defaults)/settings/integrations/page.tsx',
        'app/(defaults)/settings/security/page.tsx',
        'components/settings/integrations-settings.tsx',
        'components/settings/csv-pdf-import-settings-card.tsx',
        'components/settings/settings-page-intro.tsx',
    ];
    const banned = /\b(tenant|RLS|Postgres|PostgreSQL|Landstar)\b/i;
    for (const file of files) {
        const source = readFileSync(path.join(process.cwd(), file), 'utf8');
        assert.equal(banned.test(customerCopy(source)), false, file);
    }
    assert.match(readFileSync(path.join(process.cwd(), 'components/api/api-keys-screen.tsx'), 'utf8'), /View API Docs/);
    assert.match(readFileSync(path.join(process.cwd(), 'app/(defaults)/settings/page.tsx'), 'utf8'), /redirect\('\/settings\/account'\)/);
    assert.match(readFileSync(path.join(process.cwd(), 'components/users/account-settings/company-tab-panel.tsx'), 'utf8'), /data-company-open-slot/);
    assert.doesNotMatch(readFileSync(path.join(process.cwd(), 'components/users/account-settings/company-tab-panel.tsx'), 'utf8'), /RateConfirmationForwardingCard/);
});
