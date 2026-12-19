import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Provider } from 'react-redux';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime.js';
import { ChangePasswordCard } from '../components/users/account-settings/change-password-card';
import ComponentsUsersAccountSettingsTabs from '../components/users/account-settings/components-users-account-settings-tabs';
import { profileFromRow } from '../lib/account/load-profile';
import { passwordMeetsRules, passwordRuleState } from '../lib/auth/password-rules';
import { sessionDeviceSubtitle, sessionDeviceTitle } from '../lib/auth/session-device';
import { EMPTY_SUBSCRIPTION } from '../lib/billing/subscription';
import { setLocale } from '../i18n';
import store from '../store';

const read = (file: string) => readFileSync(path.join(process.cwd(), file), 'utf8');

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

function render(node: ReactNode) {
    return renderToStaticMarkup(createElement(AppRouterContext.Provider, { value: router as never }, createElement(Provider, { store: reduxStore() } as never, node)));
}

function sampleProfile() {
    return profileFromRow(
        '00000000-0000-4000-8000-0000000000a1',
        {
            full_name: 'Ada Owner',
            display_name: 'Ada',
            email: 'ada@tevu.app',
            phone: '5551234567',
            address: '1 Main',
            city: 'Austin',
            zip_code: '78701',
            country: 'United States',
            company_name: 'Ada Freight',
            unit_number: '12',
            trailer_number: '9',
            language: 'en',
            theme: 'light',
        } as Parameters<typeof profileFromRow>[1],
        { name: 'Ada Owner', email: 'ada@tevu.app', theme: 'light', avatarUrl: null, hideLeftNav: false, language: 'en' },
        null,
    );
}

test('password rules match the security card requirements', () => {
    const weak = passwordRuleState('short');
    assert.equal(weak.minLength, false);
    assert.equal(passwordRuleState('abcdefgh').minLength, true);
    assert.equal(passwordRuleState('Abcdefg1').caseAndNumber, true);
    assert.equal(passwordRuleState('Abcdefg1').special, false);
    assert.equal(passwordMeetsRules('Abcdefg1!'), true);
});

test('session device labels parse common user-agents', () => {
    const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X)';
    assert.equal(sessionDeviceTitle(iphone, false), 'iPhone');
    assert.equal(sessionDeviceTitle(iphone, true), 'iPhone (Home Screen App)');
    assert.match(sessionDeviceSubtitle(iphone, true), /Current session|Safari/);
});

test('security tab renders all four cards', () => {
    setLocale('en');
    const html = render(
        createElement(ComponentsUsersAccountSettingsTabs, {
            account: { name: 'Ada', email: 'ada@tevu.app', role: 'tenant_owner', roleLabel: 'BCO Tenant Owner', avatarUrl: null },
            profile: sampleProfile(),
            initialTab: 'security',
            initialEditing: false,
            titleKey: 'settings',
            subscription: EMPTY_SUBSCRIPTION,
        }),
    );
    assert.match(html, /Change Password/);
    assert.match(html, /Face ID &amp; Passkeys/);
    assert.match(html, /Active Session/);
    assert.match(html, /Two-Factor Authentication/);
    assert.match(html, /Coming Soon/);
    assert.match(html, /Password must contain:/);
    assert.match(html, /Only one device can be signed in at a time/);
    assert.match(html, /Sign out of this device/);
    assert.match(read('components/users/account-settings/security-tab-panel.tsx'), /lg:grid-cols-2/);
});

test('change password card wires verify-then-update flow', () => {
    const source = read('components/users/account-settings/change-password-card.tsx');
    assert.match(source, /signInWithPassword/);
    assert.match(source, /updateUser\(\{ password/);
    const html = renderToStaticMarkup(createElement(ChangePasswordCard, { email: 'ada@tevu.app' }));
    assert.match(html, /Update password/);
    assert.match(html, /Current Password/);
});

test('preferences no longer includes passkeys; security tab does', () => {
    setLocale('en');
    const profile = sampleProfile();
    const preferences = render(
        createElement(ComponentsUsersAccountSettingsTabs, {
            account: { name: 'Ada', email: 'ada@tevu.app', role: 'tenant_owner', roleLabel: 'BCO Tenant Owner', avatarUrl: null },
            profile,
            initialTab: 'preferences',
            initialEditing: false,
            titleKey: 'settings',
            subscription: EMPTY_SUBSCRIPTION,
        }),
    );
    assert.equal(preferences.includes('Face ID &amp; Passkeys'), false);
    assert.equal(preferences.includes('Set up Face ID / Passkey'), false);

    const security = render(
        createElement(ComponentsUsersAccountSettingsTabs, {
            account: { name: 'Ada', email: 'ada@tevu.app', role: 'tenant_owner', roleLabel: 'BCO Tenant Owner', avatarUrl: null },
            profile,
            initialTab: 'security',
            initialEditing: false,
            titleKey: 'settings',
            subscription: EMPTY_SUBSCRIPTION,
        }),
    );
    assert.match(security, /Face ID &amp; Passkeys/);
    assert.match(security, /Set up Face ID \/ Passkey/);
    assert.equal(read('components/users/account-settings/components-users-account-settings-tabs.tsx').includes('<PasskeySettings'), false);
    assert.match(read('components/users/account-settings/components-users-account-settings-tabs.tsx'), /SecurityTabPanel/);
});