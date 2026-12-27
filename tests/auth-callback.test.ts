import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import {
    emailConfirmationFailureLoginPath,
    genericAuthCallbackFailureLoginPath,
    isEmailConfirmationCallbackNext,
    isLoginEmailConfirmedParam,
    parseEmailOtpCallbackType,
    resolveAuthCallbackFailureRedirect,
    resolveAuthCallbackSuccessRedirect,
} from '../lib/auth/auth-callback';
import { decideAccess } from '../lib/auth/access';
import { ONBOARDING_AFTER_EMAIL_CONFIRM_PATH, postEmailConfirmationLandingPath } from '../lib/auth/confirm-email-auto-redirect';
import { isEmailVerified } from '../lib/auth/verified-email';

const root = process.cwd();

function read(relativePath: string) {
    return readFileSync(path.join(root, relativePath), 'utf8');
}

test('auth callback redirect helpers for email confirmation flow', () => {
    assert.equal(postEmailConfirmationLandingPath(), '/auth/signup/confirm-email?confirmed=1');
    assert.equal(isEmailConfirmationCallbackNext('/onboarding'), true);
    assert.equal(isEmailConfirmationCallbackNext('/auth/signup/confirm-email?confirmed=1'), true);
    assert.equal(isEmailConfirmationCallbackNext('/auth/login'), false);

    assert.equal(resolveAuthCallbackSuccessRedirect('/onboarding'), postEmailConfirmationLandingPath());
    assert.equal(resolveAuthCallbackSuccessRedirect('/auth/signup/confirm-email?confirmed=1'), postEmailConfirmationLandingPath());
    assert.equal(resolveAuthCallbackSuccessRedirect('/loads'), '/loads');

    assert.match(emailConfirmationFailureLoginPath(), /confirmed=1/);
    assert.match(emailConfirmationFailureLoginPath(), /next=%2Fonboarding/);
    assert.equal(genericAuthCallbackFailureLoginPath(), '/auth/login?error=auth_callback');

    assert.equal(
        resolveAuthCallbackFailureRedirect('/onboarding', { attemptedEmailConfirmation: false }),
        emailConfirmationFailureLoginPath(),
    );
    assert.equal(
        resolveAuthCallbackFailureRedirect('/loads', { attemptedEmailConfirmation: true }),
        emailConfirmationFailureLoginPath(),
    );
    assert.equal(
        resolveAuthCallbackFailureRedirect('/loads', { attemptedEmailConfirmation: false }),
        genericAuthCallbackFailureLoginPath(),
    );

    assert.equal(parseEmailOtpCallbackType('signup'), 'signup');
    assert.equal(parseEmailOtpCallbackType('email'), 'email');
    assert.equal(parseEmailOtpCallbackType('nope'), null);
    assert.equal(isLoginEmailConfirmedParam('1'), true);
});

test('verified unassigned users reach confirm-email and onboarding without login redirect', () => {
    const email = 'new@carrier.com';
    for (const pathname of ['/auth/signup/confirm-email?confirmed=1', '/onboarding', ONBOARDING_AFTER_EMAIL_CONFIRM_PATH]) {
        const decision = decideAccess({
            authenticated: true,
            role: 'unassigned',
            pathname,
            emailVerified: true,
            userEmail: email,
        });
        assert.equal(decision.allow, true, pathname);
    }

    const unverifiedOnboarding = decideAccess({
        authenticated: true,
        role: 'unassigned',
        pathname: '/onboarding',
        emailVerified: false,
        userEmail: email,
    });
    assert.equal(unverifiedOnboarding.allow, false);
    assert.ok(isEmailVerified({ email_confirmed_at: '2026-01-01T00:00:00Z' }));
});

test('auth callback route exchanges code or token_hash and attaches cookies to redirect', () => {
    const route = read('app/(auth)/auth/callback/route.ts');
    assert.match(route, /exchangeCodeForSession/);
    assert.match(route, /verifyOtp/);
    assert.match(route, /createSupabaseRouteHandlerClient/);
    assert.match(route, /attachCookies/);
    assert.match(route, /stampSignInSessionWithWriter/);
    assert.match(route, /resolveAuthCallbackSuccessRedirect/);

    const handler = read('lib/supabase/route-handler.ts');
    assert.match(handler, /attachCookies/);
    assert.match(handler, /setAll/);
});