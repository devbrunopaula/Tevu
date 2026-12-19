import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Provider } from 'react-redux';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime.js';
import LoginForm from '../components/auth/login-form';
import ComponentsUsersAccountSettingsTabs from '../components/users/account-settings/components-users-account-settings-tabs';
import { setLocale } from '../i18n';
import { decideAccess, isPublicPath } from '../lib/auth/access';
import { challengeFromClientData } from '../lib/auth/passkey-client-data';
import { formatPasskeyDate, friendlyPasskeyName } from '../lib/auth/passkey-name';
import { PASSKEY_BUTTON_CLASS, SIGN_IN_LANGUAGE_BUTTON_CLASS, SIGN_IN_PANEL_LOGO_CLASS } from '../lib/auth/passkey-styles';
import { webAuthnRelyingParty } from '../lib/auth/webauthn-origin';
import { profileFromRow } from '../lib/account/load-profile';
import { EMPTY_SUBSCRIPTION } from '../lib/billing/subscription';
import store from '../store';

const root = process.cwd();

function read(relativePath: string) {
    return readFileSync(path.join(root, relativePath), 'utf8');
}

function headers(input: Record<string, string>) {
    const lowered = new Map(Object.entries(input).map(([key, value]) => [key.toLowerCase(), value]));
    return { get: (name: string) => lowered.get(name.toLowerCase()) ?? null };
}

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

test('rpID and origin follow the forwarded host on dev, production, previews, and localhost', () => {
    assert.deepEqual(webAuthnRelyingParty(headers({ 'x-forwarded-host': 'dev.tevu.app', 'x-forwarded-proto': 'https', origin: 'https://dev.tevu.app' })), {
        rpID: 'dev.tevu.app',
        origin: 'https://dev.tevu.app',
    });
    assert.deepEqual(webAuthnRelyingParty(headers({ host: 'tevu.app', 'x-forwarded-host': 'tevu.app', 'x-forwarded-proto': 'https', origin: 'https://tevu.app' })), {
        rpID: 'tevu.app',
        origin: 'https://tevu.app',
    });
    assert.deepEqual(
        webAuthnRelyingParty(
            headers({
                'x-forwarded-host': 'tevu-git-passkey-sign-in-team.vercel.app, internal',
                'x-forwarded-proto': 'https,http',
                origin: 'https://tevu-git-passkey-sign-in-team.vercel.app',
            }),
        ),
        { rpID: 'tevu-git-passkey-sign-in-team.vercel.app', origin: 'https://tevu-git-passkey-sign-in-team.vercel.app' },
    );
    assert.deepEqual(webAuthnRelyingParty(headers({ host: 'localhost:3000', origin: 'http://localhost:3000' })), {
        rpID: 'localhost',
        origin: 'http://localhost:3000',
    });
    assert.deepEqual(webAuthnRelyingParty(headers({ host: 'localhost:3000' })), {
        rpID: 'localhost',
        origin: 'http://localhost:3000',
    });
    assert.deepEqual(webAuthnRelyingParty(headers({ 'x-forwarded-host': 'TEVU.APP:443', 'x-forwarded-proto': 'https', origin: 'http://evil.example' })), {
        rpID: 'tevu.app',
        origin: 'https://tevu.app',
    });
    assert.deepEqual(webAuthnRelyingParty(headers({ host: '127.0.0.1:3000' })), {
        rpID: '127.0.0.1',
        origin: 'http://127.0.0.1:3000',
    });
    assert.throws(() => webAuthnRelyingParty(headers({})), /invalid host/);
    assert.throws(() => webAuthnRelyingParty(headers({ host: 'tevu.app/login' })), /invalid host/);
});

test('a new passkey gets a device label from the User-Agent', () => {
    assert.equal(friendlyPasskeyName('Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X)'), 'iPhone — Face ID');
    assert.equal(friendlyPasskeyName('Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15'), 'iPad — Face ID');
    assert.equal(friendlyPasskeyName('Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5)'), 'Mac — Touch ID');
    assert.equal(friendlyPasskeyName('Mozilla/5.0 (Linux; Android 14; Pixel 8)'), 'Android — Passkey');
    assert.equal(friendlyPasskeyName('Mozilla/5.0 (Windows NT 10.0; Win64; x64)'), 'Windows — Passkey');
    assert.equal(friendlyPasskeyName('Mozilla/5.0 (X11; Linux x86_64)'), 'Passkey');
    assert.equal(friendlyPasskeyName(null), 'Passkey');
    assert.equal(formatPasskeyDate('2026-12-19T15:00:00.000Z', 'en-US'), 'Dec 19, 2026');
});

test('client data yields the challenge the server stored', () => {
    const challenge = 'abcXYZ_challenge-1';
    const clientData = Buffer.from(JSON.stringify({ type: 'webauthn.get', challenge, origin: 'https://tevu.app' }), 'utf8').toString('base64url');
    assert.equal(challengeFromClientData(clientData), challenge);
    assert.equal(challengeFromClientData('not-base64url!!!'), null);
});

test('passkey sign-in is public and registration stays behind a session', () => {
    assert.equal(isPublicPath('/api/auth/passkey/authenticate/options'), true);
    assert.equal(isPublicPath('/api/auth/passkey/authenticate/verify'), true);
    assert.equal(decideAccess({ authenticated: false, role: null, pathname: '/api/auth/passkey/authenticate/options' }).allow, true);
    assert.equal(decideAccess({ authenticated: false, role: null, pathname: '/api/auth/passkey/register/options' }).allow, false);
    assert.equal(decideAccess({ authenticated: true, role: 'driver', pathname: '/api/auth/passkey/list' }).allow, true);
    assert.equal(isPublicPath('/api/auth/passkey/register/verify'), false);
});

test('the migration forces row level security on passkeys and challenges', () => {
    const sql = read('supabase/migrations/20261224120000_create_user_passkeys.sql');
    assert.equal(sql.match(/ENABLE ROW LEVEL SECURITY/g)?.length, 2);
    assert.equal(sql.match(/FORCE ROW LEVEL SECURITY/g)?.length, 2);
    assert.match(sql, /CREATE POLICY user_passkeys_select_own/);
    assert.match(sql, /CREATE POLICY user_passkeys_delete_own/);
    assert.doesNotMatch(sql, /CREATE POLICY user_passkeys_insert/);
    assert.doesNotMatch(sql, /CREATE POLICY user_passkeys_update/);
    assert.doesNotMatch(sql, /CREATE POLICY webauthn_challenges/);
    assert.match(sql, /user_passkeys_user_id_idx/);
    assert.match(sql, /user_passkeys_tenant_id_idx/);
    assert.match(sql, /credential_id text NOT NULL UNIQUE/);
    assert.match(sql, /flow IN \('register', 'authenticate'\)/);
});

test('sign-in keeps the password form and adds the frosted Face ID button', () => {
    setLocale('en');
    const html = render(createElement(LoginForm, { nextPath: '/loads', callbackError: null }));
    assert.match(html, /id="email"/);
    assert.match(html, /id="password"/);
    assert.match(html, /Forgot password\?/);
    assert.match(html, />Sign in</);
    assert.match(html, /Sign in with Face ID \/ Passkey/);
    assert.match(html, /bg-white\/50/);
    assert.match(html, /dark:bg-white\/10/);
    assert.match(html, /backdrop-blur-md/);
    assert.match(html, /border-white\/50/);
    assert.match(html, /dark:border-white\/20/);
    assert.match(html, /shadow-\[0_10px_22px_rgba\(67,97,238,0\.24\),0_2px_4px_rgba\(15,23,42,0\.08\)\]/);
    assert.match(html, /min-h-\[44px\]/);
    assert.match(html, /text-primary/);
    assert.match(html, /uppercase/);
    for (const token of ['bg-white/50', 'dark:bg-white/10', 'backdrop-blur-md', 'border-white/50', 'dark:border-white/20', 'min-h-[44px]']) {
        assert.equal(PASSKEY_BUTTON_CLASS.includes(token), true, token);
        assert.equal(html.includes(token), true, token);
    }

    const form = read('components/auth/login-form.tsx');
    assert.match(form, /signInWithPassword/);
    assert.match(form, /href="\/auth\/forgot-password"/);
    assert.doesNotMatch(form, /router\.refresh\(|router\.push\(|router\.replace\(/);
    assert.match(form, /window\.location\.replace\(destination\)/);
    assert.match(form, /navigateAfterSignIn\(redirectTo\)/);
    const page = read('app/(auth)/auth/login/page.tsx');
    assert.match(page, /variant="sign-in"/);
    assert.match(page, /prefixKey="no_account"/);
    assert.match(page, /linkKey="sign_up"/);
    assert.match(page, /href="\/auth\/signup"/);
    const cover = read('components/auth/auth-cover.tsx');
    assert.match(cover, /absolute bottom-6 z-10 w-full text-center/);
    assert.match(cover, /© \{year\} Tevu\./);
    assert.match(cover, /SIGN_IN_PANEL_LOGO_CLASS/);
    assert.equal(SIGN_IN_PANEL_LOGO_CLASS.includes('h-[15.2rem]'), true);
    assert.match(cover, /h-\[15\.2rem\]|SIGN_IN_PANEL_LOGO_CLASS/);
    const language = read('components/language-dropdown.tsx');
    assert.match(language, /SIGN_IN_LANGUAGE_BUTTON_CLASS/);
    assert.match(SIGN_IN_LANGUAGE_BUTTON_CLASS, /h-\[34px\] w-\[34px\]/);
    assert.match(SIGN_IN_LANGUAGE_BUTTON_CLASS, /rounded-full/);
    assert.doesNotMatch(read('app/(auth)/auth/signup/page.tsx'), /variant="sign-in"/);
});

test('preferences keeps the existing sections and appends Face ID and passkeys after account data', () => {
    setLocale('en');
    const profile = profileFromRow(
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
    const html = render(
        createElement(ComponentsUsersAccountSettingsTabs, {
            account: { name: 'Ada', email: 'ada@tevu.app', role: 'tenant_owner', roleLabel: 'BCO Tenant Owner', avatarUrl: null },
            profile,
            initialTab: 'preferences',
            initialEditing: false,
            titleKey: 'settings',
            subscription: EMPTY_SUBSCRIPTION,
        }),
    );
    for (const label of ['Color Scheme', 'Layout &amp; Display', 'Interface', 'Notifications', 'Account Data', 'Download Data']) {
        assert.equal(html.includes(label), true, label);
    }
    const accountAt = html.indexOf('Account Data');
    const passkeyAt = html.indexOf('Face ID &amp; Passkeys');
    assert.ok(accountAt > -1 && passkeyAt > accountAt);
    assert.equal(html.includes('Sign in faster on this device or your iPhone Home Screen using Face ID, Touch ID, or a passkey.'), true);
    assert.equal(html.includes('Set up Face ID / Passkey'), true);
    assert.equal(html.includes('Saved passkeys'), true);
    const source = read('components/users/account-settings/components-users-account-settings-tabs.tsx');
    const accountHeading = source.indexOf("t('account_data')");
    const passkey = source.indexOf('<PasskeySettings />');
    assert.ok(accountHeading > -1 && passkey > accountHeading);
});

test('passkey verification opens a session the same way password sign-in does', () => {
    const source = read('lib/auth/passkeys.ts');
    assert.match(source, /rpName:\s*'Tevu'/);
    assert.match(source, /residentKey:\s*'preferred'/);
    assert.match(source, /userVerification:\s*'preferred'/);
    assert.match(source, /excludeCredentials/);
    assert.match(source, /generateLink\(\{ type: 'magiclink', email \}\)/);
    assert.match(source, /verifyOtp\(\{ token_hash: tokenHash, type: 'magiclink' \}\)/);
    assert.match(source, /createClient\(/);
    assert.match(source, /signInDestination\(/);
    assert.match(source, /last_used_at/);
    assert.match(source, /webAuthnRelyingParty/);
    assert.match(read('lib/auth/passkey-client.ts'), /startRegistration/);
    assert.match(read('lib/auth/passkey-client.ts'), /startAuthentication/);
});
