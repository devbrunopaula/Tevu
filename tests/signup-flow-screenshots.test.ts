import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { createClient, type Session } from '@supabase/supabase-js';

const root = process.cwd();
const artifactDir = '/opt/cursor/artifacts';

const DEV_SUPABASE_URL = 'https://fdwqfcszmmlrbrutysdu.supabase.co';
const DEV_SUPABASE_ANON =
    'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZkd3FmY3N6bW1scmJydXR5c2R1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc2MTY1MzksImV4cCI6MjExMzE5MjUzOX0.wl8gqeA7lKx_2RXgj_FiI-zWiRASjdhiP1wi5Etcpvg';

const SUPABASE_URL = (process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || DEV_SUPABASE_URL).replace(/\/$/, '');
const SUPABASE_ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() || DEV_SUPABASE_ANON;

function isSignUpAuthRequest(url: URL) {
    return url.href.includes('/auth/v1/signup');
}

async function waitForHttpOk(url: string, attempts = 60, intervalMs = 500): Promise<void> {
    for (let i = 0; i < attempts; i += 1) {
        try {
            const response = await fetch(url, { redirect: 'manual' });
            if (response.status < 500) {
                return;
            }
        } catch {
            // not ready
        }
        await new Promise((resolve) => setTimeout(resolve, intervalMs));
    }
    throw new Error(`Timed out waiting for ${url}`);
}

async function resolveAppBaseUrl(): Promise<{ baseUrl: string; stop?: () => Promise<void> }> {
    const external = process.env.PLAYWRIGHT_BASE_URL?.trim();
    if (external) {
        return { baseUrl: external.replace(/\/$/, '') };
    }

    const port = Number(process.env.PLAYWRIGHT_APP_PORT ?? '3999');
    const baseUrl = `http://127.0.0.1:${port}`;
    const child: ChildProcess = spawn('npm', ['run', 'start', '--', '-p', String(port)], {
        cwd: root,
        env: { ...process.env, PORT: String(port) },
        stdio: 'pipe',
    });

    await waitForHttpOk(`${baseUrl}/auth/signup`);

    return {
        baseUrl,
        stop: async () => {
            child.kill('SIGTERM');
            await new Promise<void>((resolve) => {
                child.once('exit', () => resolve());
                setTimeout(() => {
                    try {
                        child.kill('SIGKILL');
                    } catch {
                        // ignore
                    }
                    resolve();
                }, 5000);
            });
        },
    };
}

async function createConfirmedUser() {
    const admin = createClient(SUPABASE_URL, SUPABASE_ANON, { auth: { persistSession: false, autoRefreshToken: false } });
    const email = `e2e-signup-shot-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@dashve.test`;
    const password = 'ScreenshotE2e1!';
    const { data, error } = await admin.auth.signUp({
        email,
        password,
        options: {
            data: { first_name: 'Ada', last_name: 'Lovelace', full_name: 'Ada Lovelace' },
        },
    });
    assert.equal(error, null, error?.message);
    assert.ok(data.session, 'expected immediate session from Tevu Dev auth');
    return { email, password, session: data.session as Session };
}

function signUpSuccessBody(session: Session, email: string) {
    const user = session.user;
    return {
        access_token: session.access_token,
        token_type: 'bearer',
        expires_in: session.expires_in ?? 3600,
        expires_at: session.expires_at,
        refresh_token: session.refresh_token,
        user: {
            id: user.id,
            aud: 'authenticated',
            role: 'authenticated',
            email,
            email_confirmed_at: user.email_confirmed_at ?? new Date().toISOString(),
            phone: '',
            confirmed_at: user.email_confirmed_at ?? new Date().toISOString(),
            last_sign_in_at: new Date().toISOString(),
            app_metadata: user.app_metadata ?? { provider: 'email', providers: ['email'] },
            user_metadata: user.user_metadata ?? { first_name: 'Ada', last_name: 'Lovelace' },
            identities: user.identities?.length
                ? user.identities
                : [{ id: user.id, user_id: user.id, identity_data: { email, sub: user.id }, provider: 'email', created_at: new Date().toISOString(), last_sign_in_at: new Date().toISOString(), updated_at: new Date().toISOString() }],
            created_at: user.created_at ?? new Date().toISOString(),
            updated_at: new Date().toISOString(),
        },
    };
}

async function assertFieldValue(page: import('playwright').Page, selector: string, expected: string) {
    await page.waitForFunction(
        ([sel, value]) => (document.querySelector(sel) as HTMLInputElement | null)?.value === value,
        [selector, expected] as const,
    );
}

async function fillSignupForm(page: import('playwright').Page) {
    await page.locator('#first-name').waitFor({ state: 'attached', timeout: 60000 });
    await page.locator('#first-name').fill('Ada');
    await page.locator('#last-name').fill('Lovelace');
    await page.locator('#email').fill(`ada.lovelace+${Date.now()}@carrier.test`);
    await page.locator('#phone').fill('(555) 123-4567');
    await page.locator('#password').fill('ScreenshotE2e1!');
    await assertFieldValue(page, '#first-name', 'Ada');
    await assertFieldValue(page, '#last-name', 'Lovelace');
    await page.locator('.form-checkbox').evaluate((input) => {
        const el = input as HTMLInputElement;
        el.checked = true;
        el.dispatchEvent(new Event('change', { bubbles: true }));
    });
    const legalModal = page.locator('[role="dialog"]');
    if (await legalModal.isVisible().catch(() => false)) {
        await page.keyboard.press('Escape');
    }
}

test('playwright: signup form and progress screenshots against running app', async () => {
    mkdirSync(artifactDir, { recursive: true });
    const { existsSync } = await import('node:fs');
    const cssDir = path.join(root, '.next/static/css');
    assert.ok(existsSync(cssDir), 'run next build before signup-flow playwright screenshots');

    const { baseUrl, stop } = await resolveAppBaseUrl();
    const { chromium } = await import('playwright');
    const browser = await chromium.launch();

    try {
        const signupUrl = `${baseUrl}/auth/signup`;

        for (const { name, width, height, dark } of [
            { name: 'signup-form-error-1440', width: 1440, height: 900, dark: false },
            { name: 'signup-form-error-390', width: 390, height: 844, dark: false },
        ] as const) {
            const context = await browser.newContext({ viewport: { width, height }, colorScheme: dark ? 'dark' : 'light' });
            const page = await context.newPage();
            await page.route(isSignUpAuthRequest, async (route) => {
                await route.fulfill({
                    status: 422,
                    contentType: 'application/json',
                    body: JSON.stringify({
                        code: 'user_already_exists',
                        message: 'User already registered',
                    }),
                });
            });
            await page.goto(signupUrl, { waitUntil: 'load', timeout: 60000 });
            await fillSignupForm(page);
            await page.locator('button[type="submit"]').click();
            await page.locator('[data-signup-progress-overlay]').waitFor({ state: 'hidden', timeout: 10000 }).catch(() => undefined);
            await page.locator('#email[aria-invalid="true"]').waitFor({ state: 'attached', timeout: 10000 });
            assert.match(await page.locator('#first-name').inputValue(), /Ada/);
            assert.match(await page.locator('#last-name').inputValue(), /Lovelace/);
            assert.match(await page.locator('#phone').inputValue(), /555/);
            await page.screenshot({ path: path.join(artifactDir, `${name}.png`), fullPage: false });
            await context.close();
        }

        const { session } = await createConfirmedUser();
        const signupPayload = signUpSuccessBody(session, session.user.email ?? 'ada@carrier.test');

        for (const { name, width, height, dark, stage } of [
            { name: 'signup-overlay-loading-1440', width: 1440, height: 900, dark: false, stage: 'creating' as const },
            { name: 'signup-overlay-loading-mobile-390', width: 390, height: 844, dark: true, stage: 'creating' as const },
        ] as const) {
            const context = await browser.newContext({ viewport: { width, height }, colorScheme: dark ? 'dark' : 'light' });
            const page = await context.newPage();
            const gateControls: { release?: () => void } = {};
            const gate = new Promise<void>((resolve) => {
                gateControls.release = resolve;
            });
            await page.route(isSignUpAuthRequest, async (route) => {
                await gate;
                await route.fulfill({
                    status: 200,
                    contentType: 'application/json',
                    body: JSON.stringify(signupPayload),
                });
            });
            await page.goto(signupUrl, { waitUntil: 'load', timeout: 60000 });
            await fillSignupForm(page);
            const submit = page.locator('button[type="submit"]');
            await submit.click();
            const overlay = page.locator('[data-signup-progress-overlay]');
            await overlay.waitFor({ state: 'visible' });
            await page.locator('[data-signup-progress-stage="creating"]').waitFor({ state: 'attached' });
            await page.locator('[data-signup-progress-spinner]').waitFor({ state: 'visible' });
            await page.locator('.tevu-toast-item').first().waitFor({ state: 'visible', timeout: 5000 });
            const lockup = page.locator('[data-signup-progress-lockup] [data-tevu-lockup]').first();
            const box = await lockup.boundingBox();
            assert.ok(box && box.width >= 90 && box.width <= 175, `lockup width ${box?.width}px`);
            assert.ok(box.height > 0, 'lockup height');
            assert.ok(Math.abs(box.width / box.height - 579.184 / 238.067) < 0.35, `lockup aspect ${box.width}×${box.height}`);
            await page.screenshot({ path: path.join(artifactDir, `${name}.png`), fullPage: false });
            gateControls.release?.();
            await context.close();
        }

        {
            const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: 'light' });
            const page = await context.newPage();
            const fresh = await createConfirmedUser();
            const body = signUpSuccessBody(fresh.session, fresh.session.user.email ?? 'ada@carrier.test');
            await page.route(isSignUpAuthRequest, async (route) => {
                await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
            });
            await page.goto(signupUrl, { waitUntil: 'load', timeout: 60000 });
            await fillSignupForm(page);
            await page.locator('button[type="submit"]').click();
            await page.locator('[data-signup-progress-stage="complete"]').waitFor({ state: 'attached', timeout: 10000 });
            await page.locator('[data-signup-progress-success-icon]').waitFor({ state: 'visible' });
            await page.screenshot({ path: path.join(artifactDir, 'signup-overlay-success-1440.png'), fullPage: false });
            const loadingShot = path.join(artifactDir, 'signup-overlay-loading-1440.png');
            const successShot = path.join(artifactDir, 'signup-overlay-success-1440.png');
            const { readFileSync } = await import('node:fs');
            assert.notEqual(readFileSync(loadingShot).compare(readFileSync(successShot)), 0, 'loading and success 1440 shots must differ');
            await context.close();
        }

        for (const { name, width, height } of [
            { name: 'signup-onboarding-workspace-1440', width: 1440, height: 900 },
            { name: 'signup-onboarding-workspace-390', width: 390, height: 844 },
        ] as const) {
            const onboardUser = await createConfirmedUser();
            const context = await browser.newContext({ viewport: { width, height }, colorScheme: 'light' });
            const page = await context.newPage();
            await page.goto(`${baseUrl}/auth/login`, { waitUntil: 'load', timeout: 60000 });
            await page.locator('#email').fill(onboardUser.email);
            await page.locator('#password').fill(onboardUser.password);
            await page.locator('button[type="submit"]').click();
            await page.waitForURL(/\/onboarding/, { timeout: 20000 });
            await page.goto(`${baseUrl}/onboarding?emailConfirmed=1`, { waitUntil: 'load', timeout: 60000 });
            await page.locator('text=Workspace').first().waitFor({ state: 'visible', timeout: 15000 });
            await page.locator('.tevu-toast-item', { hasText: 'Email confirmed' }).first().waitFor({ state: 'visible', timeout: 10000 });
            await page.screenshot({ path: path.join(artifactDir, `${name}.png`), fullPage: false });
            await context.close();
        }
    } finally {
        await browser.close();
        await stop?.();
    }
});