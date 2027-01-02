import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Provider } from 'react-redux';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime.js';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import LoginForm from '../components/auth/login-form';
import { decideAccess, isPublicPath } from '../lib/auth/access';
import {
    authCookieNamesToClear,
    decideActiveSession,
    decideDisplacedSession,
    isAuthVerificationUnavailable,
    isManualSignOutMarker,
    isOtherDeviceSignOut,
    isSingleSessionDisabled,
    nonceMatches,
    otherDeviceSignInLocation,
    readNonce,
    sessionClaimsFromAccessToken,
    shouldEnforceActiveSession,
} from '../lib/auth/active-session';
import { SessionStampError, stampSignInSessionWithWriter } from '../lib/auth/active-session-server';
import { activeSessionAllows } from '../lib/auth/session-check';
import { hasSupabaseAuthCookie } from '../lib/auth/session-hint';
import store from '../store';

const root = process.cwd();
const nonceA = 'a'.repeat(43);
const nonceB = 'b'.repeat(43);

async function withEnv<T>(values: Record<string, string | undefined>, fn: () => Promise<T> | T): Promise<T> {
    const previous = new Map<string, string | undefined>();
    for (const [name, value] of Object.entries(values)) {
        previous.set(name, process.env[name]);
        if (value === undefined) {
            delete process.env[name];
        } else {
            process.env[name] = value;
        }
    }
    try {
        return await fn();
    } finally {
        previous.forEach((value, name) => {
            if (value === undefined) {
                delete process.env[name];
            } else {
                process.env[name] = value;
            }
        });
    }
}

function read(relativePath: string) {
    return readFileSync(path.join(root, relativePath), 'utf8');
}

function readSql(relativePath: string) {
    return readFileSync(path.join(root, relativePath), 'utf8');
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

function token(payload: Record<string, unknown>) {
    const encode = (value: Record<string, unknown>) => Buffer.from(JSON.stringify(value)).toString('base64url');
    return `${encode({ alg: 'none', typ: 'JWT' })}.${encode(payload)}.signature`;
}

test('a replaced session is rejected immediately on pages and APIs', () => {
    assert.equal(otherDeviceSignInLocation(), '/auth/boxed-signin?reason=signed_out_other_device');
    assert.equal(isOtherDeviceSignOut('signed_out_other_device'), true);
    assert.equal(readNonce(nonceB), nonceB);
    assert.equal(readNonce('short'), null);
    assert.equal(nonceMatches(nonceB, nonceB), true);
    assert.equal(nonceMatches(nonceA, nonceB), false);

    const deviceB = { authenticated: true, pathname: '/loads', cookieNonce: nonceB, storedNonce: nonceB };
    assert.deepEqual(decideActiveSession(deviceB), { type: 'allow' });
    assert.deepEqual(decideActiveSession({ ...deviceB, pathname: '/api/loads' }), { type: 'allow' });

    const deviceA = { authenticated: true, pathname: '/loads', cookieNonce: nonceA, storedNonce: nonceB };
    assert.deepEqual(decideActiveSession(deviceA), { type: 'redirect', location: '/auth/boxed-signin?reason=signed_out_other_device' });
    assert.deepEqual(decideActiveSession({ ...deviceA, pathname: '/api/loads' }), { type: 'unauthorized' });
    assert.deepEqual(decideActiveSession({ ...deviceA, pathname: '/api/auth/passkey/list' }), { type: 'unauthorized' });
    assert.deepEqual(decideActiveSession({ ...deviceA, cookieNonce: null }), { type: 'redirect', location: '/auth/boxed-signin?reason=signed_out_other_device' });
    assert.deepEqual(decideActiveSession({ ...deviceA, storedNonce: null }), { type: 'allow' });
    assert.deepEqual(
        decideActiveSession({ authenticated: true, pathname: '/onboarding', cookieNonce: nonceA, storedNonce: null }),
        { type: 'allow' },
    );
    assert.deepEqual(decideActiveSession({ ...deviceA, lookupFailed: true, cookieNonce: nonceB, storedNonce: nonceB }), {
        type: 'redirect',
        location: '/auth/boxed-signin?reason=signed_out_other_device',
    });

    assert.deepEqual(decideActiveSession({ ...deviceA, pathname: '/auth/boxed-signin?reason=signed_out_other_device' }), { type: 'continue-signed-out' });
    assert.deepEqual(decideActiveSession({ ...deviceA, pathname: '/auth/login' }), { type: 'continue-signed-out' });
    assert.deepEqual(decideActiveSession({ authenticated: false, pathname: '/loads', cookieNonce: nonceA, storedNonce: nonceB }), { type: 'allow' });

    const displaced = { pathname: '/loads', cookieNonce: nonceA, hasSupabaseAuthCookie: true };
    assert.deepEqual(decideDisplacedSession(displaced), { type: 'redirect', location: '/auth/boxed-signin?reason=signed_out_other_device' });
    assert.deepEqual(decideDisplacedSession({ ...displaced, pathname: '/api/loads' }), { type: 'unauthorized' });
    assert.deepEqual(decideDisplacedSession({ ...displaced, hasSupabaseAuthCookie: false }), { type: 'allow' });
    assert.deepEqual(decideDisplacedSession({ ...displaced, cookieNonce: null }), { type: 'allow' });
    assert.deepEqual(decideDisplacedSession({ ...displaced, pathname: '/auth/login' }), { type: 'continue-signed-out' });
    assert.deepEqual(decideDisplacedSession({ ...displaced, manualSignOut: true }), { type: 'allow' });
    assert.deepEqual(decideDisplacedSession({ ...displaced, authVerificationUnavailable: true }), { type: 'allow' });
    assert.equal(isManualSignOutMarker('1'), true);
    assert.equal(isManualSignOutMarker('0'), false);
    assert.equal(isAuthVerificationUnavailable({ status: 503 }), true);
    assert.equal(isAuthVerificationUnavailable({ status: 500 }), true);
    assert.equal(isAuthVerificationUnavailable({ status: 401 }), false);
    assert.equal(isAuthVerificationUnavailable({ status: 403 }), false);
    assert.equal(isAuthVerificationUnavailable({}), true);
    assert.equal(isAuthVerificationUnavailable(null), false);
    assert.equal(hasSupabaseAuthCookie([{ name: 'sb-example-auth-token', value: 'x' }], 'https://example.supabase.co'), true);
    assert.equal(hasSupabaseAuthCookie([], 'https://example.supabase.co'), false);
    assert.equal(shouldEnforceActiveSession('/api/auth/session'), false);
    assert.equal(shouldEnforceActiveSession('/api/auth/passkey/authenticate/verify'), false);
    assert.equal(shouldEnforceActiveSession('/api/stripe/webhook'), false);
    assert.equal(shouldEnforceActiveSession('/loads'), true);
    assert.equal(isPublicPath('/api/auth/session'), true);
    assert.equal(isPublicPath('/auth/boxed-signin'), true);

    const signedInEntry = decideAccess({ authenticated: true, role: 'driver', pathname: '/auth/boxed-signin' });
    assert.equal(signedInEntry.allow, false);
    if (!signedInEntry.allow) {
        assert.equal(signedInEntry.redirectTo, '/');
    }
    assert.equal(decideAccess({ authenticated: false, role: null, pathname: '/auth/boxed-signin' }).allow, true);
    assert.equal(decideAccess({ authenticated: true, role: 'unassigned', pathname: '/api/auth/session' }).allow, true);

    assert.deepEqual(authCookieNamesToClear(['theme', 'sb-example-auth-token', 'sb-example-auth-token.0', 'tevu_active_session', 'i18nextLng']), [
        'sb-example-auth-token',
        'sb-example-auth-token.0',
        'tevu_active_session',
    ]);
});

test('the access token session id is what the stamp compares', () => {
    const userId = '00000000-0000-4000-8000-0000000000a1';
    const sessionId = '00000000-0000-4000-8000-0000000000c2';
    assert.deepEqual(sessionClaimsFromAccessToken(token({ sub: userId, session_id: sessionId })), { userId, sessionId });
    assert.equal(sessionClaimsFromAccessToken(token({ sub: userId })), null);
    assert.equal(sessionClaimsFromAccessToken('not-a-token'), null);
});

test('password and passkey sign-in both stamp the active session and revoke the others', () => {
    const form = read('components/auth/login-form.tsx');
    const passwordAt = form.indexOf('signInWithPassword');
    const stampAt = form.indexOf('await registerActiveSessionFromBrowser()');
    const acceptedAt = form.indexOf('setAccepted(true)');
    assert.ok(passwordAt > -1 && stampAt > passwordAt && acceptedAt > stampAt);
    assert.match(form, /signOut\(\{ scope: 'local' \}\)/);
    assert.match(read('app/api/auth/session/route.ts'), /stampSignInSession/);
    assert.match(read('lib/auth/register-active-session-client.ts'), /registerActiveSessionFromBrowser/);
    assert.match(read('components/auth/signup-form.tsx'), /registerActiveSessionFromBrowser/);

    const passkeys = read('lib/auth/passkeys.ts');
    const establishedAt = passkeys.indexOf('const supabase = await establishSession(admin, row.user_id)');
    const passkeyStampAt = passkeys.indexOf('await stampSignInSession(supabase)');
    assert.ok(establishedAt > -1 && passkeyStampAt > establishedAt);
    assert.match(passkeys, /verifyOtp\(\{ token_hash: tokenHash, type: 'magiclink' \}\)/);

    const stamp = read('lib/auth/active-session-server.ts');
    assert.match(stamp, /isSingleSessionDisabled/);
    assert.match(stamp, /rotate_active_session/);
    assert.match(stamp, /signOut\(\{ scope: 'others' \}\)/);
    assert.match(read('lib/auth/session-check.ts'), /isSingleSessionDisabled/);
    const cookie = read('lib/auth/active-session.ts');
    assert.match(cookie, /httpOnly: true/);
    assert.match(cookie, /sameSite: 'lax'/);
    assert.match(read('middleware.ts'), /!isSingleSessionDisabled\(\) && shouldEnforceActiveSession/);
    assert.match(read('middleware.ts'), /decideActiveSession/);
    assert.match(read('middleware.ts'), /decideDisplacedSession/);
    assert.match(read('middleware.ts'), /MANUAL_SIGNOUT_COOKIE|manualSignOut/);
    assert.match(read('middleware.ts'), /authVerificationUnavailable/);
    assert.match(read('middleware.ts'), /clearReplacedSession/);
    assert.match(read('middleware.ts'), /signed_out_other_device|OTHER_DEVICE_REASON/);
    assert.doesNotMatch(read('middleware.ts'), /signOut\(\{ scope: 'global' \}\)/);

    const sessionRoute = read('app/api/auth/session/route.ts');
    assert.match(sessionRoute, /export async function GET/);
    assert.match(sessionRoute, /active: true/);
    assert.match(sessionRoute, /OTHER_DEVICE_REASON/);
    assert.match(sessionRoute, /export async function DELETE/);
    assert.match(sessionRoute, /MANUAL_SIGNOUT_COOKIE/);
    assert.match(sessionRoute, /authVerificationUnavailable/);
    assert.match(read('components/auth/sign-out-button.tsx'), /method: 'DELETE'/);
    assert.match(read('components/auth/sign-out-button.tsx'), /beginManualSignOut/);
    assert.match(read('app/(defaults)/layout.tsx'), /ActiveSessionGuard/);
    assert.match(read('components/auth/active-session-guard.tsx'), /window\.location\.replace/);
    assert.match(read('components/auth/active-session-guard.tsx'), /OTHER_DEVICE_REASON/);
    assert.match(read('components/auth/active-session-guard.tsx'), /isManualSignOutInProgress/);
});

test('manual sign-out and transient auth errors do not infer other-device displacement', () => {
    const displaced = { pathname: '/loads', cookieNonce: nonceA, hasSupabaseAuthCookie: true };
    assert.deepEqual(decideDisplacedSession(displaced), {
        type: 'redirect',
        location: '/auth/boxed-signin?reason=signed_out_other_device',
    });
    assert.deepEqual(decideDisplacedSession({ ...displaced, pathname: '/api/loads' }), { type: 'unauthorized' });

    assert.deepEqual(decideDisplacedSession({ ...displaced, manualSignOut: true }), { type: 'allow' });
    assert.deepEqual(decideDisplacedSession({ ...displaced, pathname: '/api/loads', manualSignOut: true }), { type: 'allow' });
    assert.deepEqual(decideDisplacedSession({ ...displaced, authVerificationUnavailable: true }), { type: 'allow' });
    assert.deepEqual(decideDisplacedSession({ ...displaced, pathname: '/api/loads', authVerificationUnavailable: true }), { type: 'allow' });

    assert.match(read('lib/auth/manual-signout-client.ts'), /beginManualSignOut/);
    assert.match(read('lib/auth/manual-signout-client.ts'), /MANUAL_SIGNOUT_COOKIE/);
});

test('the sign-in screen explains a sign-out caused by another device', () => {
    const english = JSON.parse(read('public/locales/en.json')) as Record<string, string>;
    assert.equal(english.signed_out_other_device, 'You were signed out because your account was signed in on another device.');
    const page = read('app/(auth)/auth/login/page.tsx');
    assert.match(page, /signedOutElsewhere=\{singleParam\(searchParams\.reason\) === 'signed_out_other_device'\}/);
    assert.match(read('app/(auth)/auth/boxed-signin/page.tsx'), /from '\.\.\/login\/page'/);

    const shown = render(createElement(LoginForm, { nextPath: null, callbackError: null, signedOutElsewhere: true }));
    assert.match(shown, /You were signed out because your account was signed in on another device\./);
    assert.match(shown, /Sign in with Face ID \/ Passkey/);
    assert.match(shown, /Forgot password\?/);

    const hidden = render(createElement(LoginForm, { nextPath: null, callbackError: null }));
    assert.equal(hidden.includes('signed in on another device'), false);
});

test('the other-device notice dismisses when the user types in the password or email field', () => {
    const form = read('components/auth/login-form.tsx');
    assert.match(form, /const \[dismissedNotice, setDismissedNotice\] = useState\(false\)/);
    assert.match(form, /signedOutElsewhere && !dismissedNotice/);

    const emailOnChange = form.match(/id="email"[\s\S]*?onChange=\{\(value\) => \{[\s\S]*?\}\}/);
    assert.ok(emailOnChange, 'email field onChange handler');
    assert.match(emailOnChange![0], /setDismissedNotice\(true\)/);

    const passwordOnChange = form.match(/id="password"[\s\S]*?onChange=\{\(value\) => \{[\s\S]*?\}\}/);
    assert.ok(passwordOnChange, 'password field onChange handler');
    assert.match(passwordOnChange![0], /setDismissedNotice\(true\)/);
});

test('TEVU_DISABLE_SINGLE_SESSION defaults off and only true disables enforcement', async () => {
    await withEnv({ TEVU_DISABLE_SINGLE_SESSION: undefined }, () => {
        assert.equal(isSingleSessionDisabled(), false);
    });
    await withEnv({ TEVU_DISABLE_SINGLE_SESSION: 'false' }, () => {
        assert.equal(isSingleSessionDisabled(), false);
    });
    await withEnv({ TEVU_DISABLE_SINGLE_SESSION: '1' }, () => {
        assert.equal(isSingleSessionDisabled(), false);
    });
    await withEnv({ TEVU_DISABLE_SINGLE_SESSION: 'true' }, () => {
        assert.equal(isSingleSessionDisabled(), true);
    });

    const deviceA = { authenticated: true, pathname: '/loads', cookieNonce: nonceA, storedNonce: nonceB };
    assert.deepEqual(decideActiveSession(deviceA), { type: 'redirect', location: '/auth/boxed-signin?reason=signed_out_other_device' });

    await withEnv({ TEVU_DISABLE_SINGLE_SESSION: 'true' }, async () => {
        const supabaseProbe = {
            from() {
                throw new Error('user_active_sessions should not be queried when disabled');
            },
        };
        assert.equal(await activeSessionAllows(supabaseProbe as never, '00000000-0000-4000-8000-000000000001'), true);

        let signOutCalled = false;
        const supabaseStamp = {
            auth: {
                getUser() {
                    throw new Error('getUser should not run when disabled');
                },
                getSession() {
                    throw new Error('getSession should not run when disabled');
                },
                signOut() {
                    signOutCalled = true;
                    return Promise.resolve();
                },
            },
            from() {
                throw new Error('from should not run when disabled');
            },
        };
        let cookieWritten = false;
        await stampSignInSessionWithWriter(
            supabaseStamp as never,
            () => {
                cookieWritten = true;
            },
            false,
        );
        assert.equal(signOutCalled, false);
        assert.equal(cookieWritten, false);
    });

    await withEnv({ TEVU_DISABLE_SINGLE_SESSION: undefined }, async () => {
        let getUserCalled = false;
        const supabaseStamp = {
            auth: {
                async getUser() {
                    getUserCalled = true;
                    return { data: { user: null }, error: { message: 'no user' } };
                },
            },
        };
        await assert.rejects(() => stampSignInSessionWithWriter(supabaseStamp as never, () => undefined, false), (error: unknown) => {
            return error instanceof SessionStampError && error.status === 401;
        });
        assert.equal(getUserCalled, true);
    });
});

test('RLS isolates active sessions and only the newest sign-in wins', async () => {
    const db = new PGlite({ extensions: { pgcrypto } });
    try {
        await db.exec(readSql('supabase/tests/bootstrap_auth_stub.sql'));
        await db.exec(readSql('supabase/migrations/20261217183000_create_tenants.sql'));
        await db.exec(readSql('supabase/migrations/20261218043000_create_user_access.sql'));
        await db.exec(readSql('supabase/migrations/20261225120000_create_user_active_sessions.sql'));
        await db.exec(readSql('supabase/tests/rls_user_active_sessions.sql'));

        const sessions = await db.query<{ n: number }>('SELECT count(*)::int AS n FROM public.user_active_sessions');
        assert.equal(sessions.rows[0]?.n, 0);
    } finally {
        await db.close();
    }
});
