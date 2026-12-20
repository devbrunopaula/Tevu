import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { decideAccess } from '../lib/auth/access';
import { formatUsPhoneInput, isCompleteUsPhone, stripUsPhoneDigits } from '../lib/auth/us-phone';
import { isValidEmailFormat } from '../lib/auth/email-format';
import {
    CONFIRM_EMAIL_REDIRECT_DELAY_MS,
    CONFIRM_EMAIL_VERIFICATION_POLL_MS,
    ONBOARDING_AFTER_EMAIL_CONFIRM_PATH,
    emailConfirmationCallbackUrl,
    isEmailConfirmRedirectParam,
    postEmailConfirmationLandingPath,
} from '../lib/auth/confirm-email-auto-redirect';
import { confirmEmailRedirect, isEmailVerificationGatedPath, requireVerifiedEmailUser } from '../lib/auth/verified-email';
import ConfirmEmailScreen from '../components/auth/confirm-email-screen';
import { setLocale } from '../i18n';

const root = process.cwd();

function read(relativePath: string) {
    return readFileSync(path.join(root, relativePath), 'utf8');
}

test('US phone formatting and validation', () => {
    assert.equal(formatUsPhoneInput('5551234567'), '(555) 123-4567');
    assert.equal(formatUsPhoneInput('(555) 123-45'), '(555) 123-45');
    assert.equal(isCompleteUsPhone('(555) 123-4567'), true);
    assert.equal(isCompleteUsPhone('(555) 123-456'), false);
    assert.equal(stripUsPhoneDigits('1-555-123-4567'), '5551234567');
});

test('email format validation', () => {
    assert.equal(isValidEmailFormat('owner@carrier.com'), true);
    assert.equal(isValidEmailFormat('bad@domain'), false);
    assert.equal(isValidEmailFormat(''), false);
});

test('signup form wiring and fields', () => {
    const form = read('components/auth/signup-form.tsx');
    assert.match(form, /grid-cols-2 gap-3/);
    assert.match(form, /first_name/);
    assert.match(form, /last_name/);
    assert.match(form, /AuthPasswordField/);
    assert.match(form, /formatUsPhoneInput/);
    assert.match(form, /termsAccepted/);
    assert.match(form, /signUp/);
    assert.match(form, /identities\?\.length === 0/);
    assert.match(form, /An account with this email already exists/);
    assert.match(form, /confirm-email/);
    assert.doesNotMatch(form, /passkey/i);
    assert.doesNotMatch(form, /or_divider/i);
    assert.match(read('components/auth/auth-field.tsx'), /AuthPasswordField/);
    assert.match(read('components/auth/auth-field.tsx'), /IconEye/);
});

test('confirm email screen copy and resend handler', () => {
    setLocale('en');
    const html = renderToStaticMarkup(createElement(ConfirmEmailScreen, { initialEmail: 'ada@example.com' }));
    assert.match(html, /ada@example\.com/);
    assert.match(html, /Verify your email to continue creating your company\./);
    assert.match(html, /Link expires in 24 hours/);
    assert.match(html, /Resend confirmation email/);
    const source = read('components/auth/confirm-email-screen.tsx');
    assert.match(source, /auth\.resend/);
    assert.match(source, /type: 'signup'/);
});

test('email confirmation auto-redirect helpers and wiring', () => {
    assert.equal(postEmailConfirmationLandingPath(), '/auth/signup/confirm-email?confirmed=1');
    assert.equal(isEmailConfirmRedirectParam('1'), true);
    assert.equal(isEmailConfirmRedirectParam('true'), true);
    assert.equal(isEmailConfirmRedirectParam(''), false);
    assert.match(emailConfirmationCallbackUrl('https://tevu.test'), /next=%2Fauth%2Fsignup%2Fconfirm-email%3Fconfirmed%3D1/);
    assert.equal(CONFIRM_EMAIL_REDIRECT_DELAY_MS, 1500);
    assert.equal(CONFIRM_EMAIL_VERIFICATION_POLL_MS, 3500);
    assert.equal(ONBOARDING_AFTER_EMAIL_CONFIRM_PATH, '/onboarding');

    const screen = read('components/auth/confirm-email-screen.tsx');
    assert.match(screen, /onAuthStateChange/);
    assert.match(screen, /visibilitychange/);
    assert.match(screen, /CONFIRM_EMAIL_VERIFICATION_POLL_MS/);
    assert.match(screen, /CONFIRM_EMAIL_REDIRECT_DELAY_MS/);
    assert.match(screen, /confirm_email_redirecting/);
    assert.match(screen, /window\.location\.assign\(ONBOARDING_AFTER_EMAIL_CONFIRM_PATH\)/);

    const confirmedPage = read('app/(auth)/auth/signup/confirm-email/page.tsx');
    assert.match(confirmedPage, /isEmailConfirmRedirectParam/);
    assert.match(read('components/auth/signup-form.tsx'), /emailConfirmationCallbackUrl/);
    assert.match(read('app/(auth)/auth/callback/route.ts'), /verifyOtp/);

    const redirectingHtml = renderToStaticMarkup(createElement(ConfirmEmailScreen, { initialEmail: 'ada@example.com', initialConfirmed: true }));
    assert.match(redirectingHtml, /Email confirmed, redirecting/);
});

test('email verification gate blocks onboarding for unverified users', () => {
    assert.equal(isEmailVerificationGatedPath('/onboarding'), true);
    const unverifiedOnboarding = decideAccess({
        authenticated: true,
        role: 'unassigned',
        pathname: '/onboarding',
        emailVerified: false,
        userEmail: 'new@example.com',
    });
    assert.equal(unverifiedOnboarding.allow, false);
    if (!unverifiedOnboarding.allow) {
        assert.equal(unverifiedOnboarding.redirectTo, confirmEmailRedirect('new@example.com'));
    }

    const verifiedOnboarding = decideAccess({
        authenticated: true,
        role: 'unassigned',
        pathname: '/onboarding',
        emailVerified: true,
    });
    assert.equal(verifiedOnboarding.allow, true);

    const apiGate = requireVerifiedEmailUser({ email_confirmed_at: null, email: 'a@b.co' });
    assert.equal(apiGate.ok, false);
    if (!apiGate.ok) {
        assert.equal(apiGate.status, 403);
    }
    assert.equal(requireVerifiedEmailUser({ email_confirmed_at: '2026-01-01T00:00:00Z' }).ok, true);
});

test('confirm email route is public before sign-in', () => {
    assert.equal(decideAccess({ authenticated: false, role: null, pathname: '/auth/signup/confirm-email' }).allow, true);
});

test('onboarding page checks email confirmation on the server', () => {
    assert.match(read('app/(onboarding)/onboarding/page.tsx'), /isEmailVerified/);
    assert.match(read('middleware.ts'), /emailVerified/);
});