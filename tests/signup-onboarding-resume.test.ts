import assert from 'node:assert/strict';
import { mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import {
    emailConfirmationFailureLoginPath,
    isEmailConfirmationCallbackNext,
    resolveAuthCallbackFailureRedirect,
    resolveAuthCallbackSuccessRedirect,
} from '../lib/auth/auth-callback';
import { EMAIL_CONFIRM_CALLBACK_NEXT_PATH, emailConfirmationCallbackUrl } from '../lib/auth/confirm-email-auto-redirect';
import { focusSignupEmailInput, readSignupDraft, writeSignupDraft, SIGNUP_DRAFT_SESSION_KEY } from '../lib/auth/signup-draft';
import {
    resolveAuthenticatedEntryPath,
    resolveOnboardingResumePath,
    SIGNUP_CONFIRM_ERROR_EXPIRED,
    withEmailConfirmedQuery,
} from '../lib/auth/onboarding-resume';

const root = process.cwd();

function read(relativePath: string) {
    return readFileSync(path.join(root, relativePath), 'utf8');
}

function memoryStorage(): Storage {
    const map = new Map<string, string>();
    return {
        get length() {
            return map.size;
        },
        clear() {
            map.clear();
        },
        getItem(key: string) {
            return map.get(key) ?? null;
        },
        setItem(key: string, value: string) {
            map.set(key, value);
        },
        removeItem(key: string) {
            map.delete(key);
        },
        key(index: number) {
            return Array.from(map.keys())[index] ?? null;
        },
    };
}

test('onboarding resume path picks first incomplete step', () => {
    assert.equal(
        resolveOnboardingResumePath({ role: 'unassigned', emailVerified: true, onboardingLaunchCompleted: false }),
        '/onboarding',
    );
    assert.equal(
        resolveOnboardingResumePath({ role: 'tenant_owner', emailVerified: true, onboardingLaunchCompleted: false }),
        '/onboarding/launch',
    );
    assert.equal(
        resolveOnboardingResumePath({ role: 'tenant_owner', emailVerified: true, onboardingLaunchCompleted: true }),
        '/',
    );
    assert.equal(resolveOnboardingResumePath({ role: 'platform_super_admin', emailVerified: true, onboardingLaunchCompleted: true }), '/admin');
});

test('authenticated entry uses resume instead of generic home', () => {
    assert.equal(
        resolveAuthenticatedEntryPath({
            nextPath: '/',
            role: 'unassigned',
            emailVerified: true,
            onboardingLaunchCompleted: false,
        }),
        '/onboarding',
    );
    assert.equal(
        resolveAuthenticatedEntryPath({
            nextPath: null,
            role: 'tenant_owner',
            emailVerified: true,
            onboardingLaunchCompleted: false,
        }),
        '/onboarding/launch',
    );
    assert.equal(
        resolveAuthenticatedEntryPath({
            nextPath: '/loads',
            role: 'tenant_owner',
            emailVerified: true,
            onboardingLaunchCompleted: true,
        }),
        '/loads',
    );
});

test('signup draft round-trip omits password', () => {
    const storage = memoryStorage();
    writeSignupDraft(storage, {
        firstName: 'Ada',
        lastName: 'Lovelace',
        email: 'ada@carrier.com',
        phone: '(555) 123-4567',
        termsAccepted: true,
    });
    assert.equal(storage.getItem(SIGNUP_DRAFT_SESSION_KEY)?.includes('password'), false);
    const draft = readSignupDraft(storage);
    assert.equal(draft?.firstName, 'Ada');
    assert.equal(draft?.email, 'ada@carrier.com');
});

test('email confirmation callback wiring', () => {
    assert.equal(isEmailConfirmationCallbackNext('/onboarding'), true);
    assert.match(emailConfirmationCallbackUrl('https://tevu.test'), /next=%2Fonboarding/);
    assert.equal(EMAIL_CONFIRM_CALLBACK_NEXT_PATH, '/onboarding');
    assert.equal(resolveAuthCallbackSuccessRedirect('/onboarding'), '/onboarding');
    assert.match(withEmailConfirmedQuery('/onboarding'), /emailConfirmed=1/);
    assert.match(emailConfirmationFailureLoginPath(), /error=expired_link/);
    assert.equal(
        resolveAuthCallbackFailureRedirect('/onboarding', { attemptedEmailConfirmation: true }).includes(SIGNUP_CONFIRM_ERROR_EXPIRED),
        true,
    );
    assert.match(read('app/(auth)/auth/callback/route.ts'), /resolvePostEmailConfirmRedirect/);
    assert.match(read('components/auth/signup-form.tsx'), /SignupProgressOverlay/);
    assert.match(read('components/auth/signup-form.tsx'), /SIGNUP_PROGRESS_TOAST_ID/);
    assert.match(read('components/auth/login-form.tsx'), /resolveClientSignInRedirect/);
    assert.match(read('components/onboarding/workspace-onboarding-form.tsx'), /SignupFlowProgress step=\{2\}/);
});

test('playwright: signup progress overlay loading and success', async () => {
    const { chromium } = await import('playwright');
    const { createElement } = await import('react');
    const { renderToStaticMarkup } = await import('react-dom/server');
    const { SignupProgressOverlay } = await import('../components/auth/signup-progress-overlay');
    const artifactDir = '/opt/cursor/artifacts';
    mkdirSync(artifactDir, { recursive: true });
    const browser = await chromium.launch();
    try {
        for (const { name, stage, message, dark } of [
            { name: 'signup-overlay-loading-1440', stage: 'creating' as const, message: 'Creating your account…', dark: false, width: 1440, height: 900 },
            { name: 'signup-overlay-loading-mobile-390', stage: 'creating' as const, message: 'Creating your account…', dark: true, width: 390, height: 844 },
            { name: 'signup-overlay-success-1440', stage: 'complete' as const, message: 'All set!', dark: false, width: 1440, height: 900 },
        ]) {
            const overlay = renderToStaticMarkup(createElement(SignupProgressOverlay, { stage, statusMessage: message }));
            const page = await browser.newPage({ viewport: { width: name.includes('390') ? 390 : 1440, height: name.includes('390') ? 844 : 900 }, colorScheme: dark ? 'dark' : 'light' });
            await page.setContent(`<body class="${dark ? 'dark' : ''}">${overlay}</body>`);
            await page.screenshot({ path: path.join(artifactDir, `${name}.png`), fullPage: false });
            await page.close();
        }
    } finally {
        await browser.close();
    }
});

test('signup form focuses email after fix-email return', () => {
    assert.match(read('components/auth/signup-form.tsx'), /focusSignupEmailInput/);
    assert.match(read('components/auth/confirm-email-screen.tsx'), /fixEmail=1/);
    assert.doesNotMatch(read('lib/auth/signup-draft.ts'), /password:/);
});