import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { chromium } from 'playwright';

const root = path.resolve(import.meta.dirname, '..');
const artifactDir = '/opt/cursor/artifacts';
const baseUrl = (process.env.TEVU_PREVIEW_URL ?? process.env.PLAYWRIGHT_BASE_URL ?? '').replace(/\/$/, '');
const bypass = process.env.VERCEL_AUTOMATION_BYPASS_SECRET?.trim() ?? '';

assert.ok(baseUrl, 'Set TEVU_PREVIEW_URL or PLAYWRIGHT_BASE_URL');
assert.ok(bypass || !baseUrl.includes('vercel.app'), 'Set VERCEL_AUTOMATION_BYPASS_SECRET for Vercel previews');

const headers =
    bypass.length > 0
        ? { 'x-vercel-protection-bypass': bypass, 'x-vercel-set-bypass-cookie': 'samesitenone' }
        : {};

const DEV_SUPABASE_URL = 'https://fdwqfcszmmlrbrutysdu.supabase.co';
const DEV_SUPABASE_ANON =
    'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZkd3FmY3N6bW1scmJydXR5c2R1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc2MTY1MzksImV4cCI6MjExMzE5MjUzOX0.wl8gqeA7lKx_2RXgj_FiI-zWiRASjdhiP1wi5Etcpvg';

async function createConfirmedUser() {
    const admin = createClient(DEV_SUPABASE_URL, DEV_SUPABASE_ANON, { auth: { persistSession: false, autoRefreshToken: false } });
    const email = `pr224-shot-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@dashve.test`;
    const password = 'ScreenshotE2e1!';
    const { data, error } = await admin.auth.signUp({
        email,
        password,
        options: { data: { first_name: 'Ada', last_name: 'Lovelace', full_name: 'Ada Lovelace' } },
    });
    assert.equal(error, null, error?.message);
    assert.ok(data.session, 'expected immediate session from Tevu Dev auth');
    return { email, session: data.session };
}

function signUpSuccessBody(session, email) {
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
            identities: [],
            created_at: user.created_at ?? new Date().toISOString(),
            updated_at: new Date().toISOString(),
        },
    };
}

mkdirSync(artifactDir, { recursive: true });
const { session } = await createConfirmedUser();
const signupPayload = signUpSuccessBody(session, session.user.email ?? 'ada@carrier.test');

const browser = await chromium.launch();

async function captureSignup(file, viewport) {
    const ctx = await browser.newContext({ viewport, extraHTTPHeaders: headers });
    const page = await ctx.newPage();
    let release = () => {};
    const gate = new Promise((resolve) => {
        release = resolve;
    });
    await page.route('**/auth/v1/signup**', async (route) => {
        await gate;
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(signupPayload) });
    });
    await page.goto(`${baseUrl}/auth/signup`, { waitUntil: 'load', timeout: 120_000 });
    await page.locator('#first-name').waitFor({ state: 'visible', timeout: 120_000 });
    const hrefs = await page.locator('link[rel="stylesheet"]').evaluateAll((links) => links.map((link) => link.href).filter(Boolean));
    await page.locator('#first-name').fill('Ada');
    await page.locator('#last-name').fill('Lovelace');
    await page.locator('#email').fill(`preview-${Date.now()}@carrier.test`);
    await page.locator('#phone').fill('(555) 123-4567');
    await page.locator('#password').fill('ScreenshotE2e1!');
    const terms = page.locator('.form-checkbox').first();
    await terms.check({ force: true });
    await page.locator('button[type="submit"]').click();
    await page.locator('[data-signup-progress-overlay]').waitFor({ state: 'visible', timeout: 20_000 });
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(artifactDir, file), fullPage: false });
    release();
    await ctx.close();
    return hrefs;
}

const hrefs = await captureSignup('pr224-signup-overlay-1440.png', { width: 1440, height: 900 });
await captureSignup('pr224-signup-overlay-390.png', { width: 390, height: 844 });

const css = hrefs.map((href) => `<link rel="stylesheet" href="${href}"/>`).join('\n');
const tmpDir = path.join(root, '.tmp/pr224-fixtures');
mkdirSync(tmpDir, { recursive: true });

function openFixture(body, viewport, out, options = {}) {
    const file = path.join(tmpDir, `${out}.html`);
    writeFileSync(
        file,
        `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/>${css}</head><body>${body}</body></html>`,
    );
    return async () => {
        const ctx = await browser.newContext({ viewport, extraHTTPHeaders: headers, colorScheme: 'light' });
        const page = await ctx.newPage();
        await page.goto(`file://${file}`, { waitUntil: 'load' });
        if (options.scrollY) {
            await page.evaluate((y) => window.scrollTo(0, y), options.scrollY);
            await page.waitForTimeout(300);
        }
        await page.screenshot({
            path: path.join(artifactDir, out.endsWith('.png') ? out : `${out}.png`),
            fullPage: Boolean(options.fullPage),
        });
        await ctx.close();
    };
}

const wizardBody = `<div class="flex min-h-screen items-center justify-center bg-black/40 p-4"><div class="w-full max-w-[600px] rounded-lg bg-white p-6 shadow-lg"><div data-setup-wizard-saving class="flex flex-col items-center gap-4 rounded-lg border border-white-light px-6 py-10 text-center"><span class="inline-block h-10 w-10 animate-spin rounded-full border-[3px] border-primary/25 border-t-primary"></span><p class="text-lg font-semibold">Setting up…</p></div></div></div>`;
const backBody = `<div class="flex min-h-screen items-center justify-center bg-black/40 p-4"><div class="w-full max-w-[600px] rounded-lg bg-white p-5"><h2 class="text-xl font-bold">Set up your trucking company</h2><input class="form-input mt-4 w-full" value="200 Market St" readonly/><input class="form-input mt-2 w-full" value="Houston" readonly/><input class="form-input mt-2 w-full" value="T-104" readonly/><div class="mt-6 flex justify-between"><button class="btn btn-outline-primary">← Back</button><button class="btn btn-primary">Continue</button></div></div></div>`;
const bannerBody = `<div data-setup-checklist-banner class="border-b border-primary/20 bg-primary/10 px-4 py-3"><div class="mx-auto flex max-w-6xl flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"><div><p class="text-sm font-bold">Finish setting up your account</p><ul class="mt-1 list-inside list-disc text-sm text-white-dark"><li>Add your first truck</li><li>Connect Motive ELD</li></ul></div><div class="flex gap-2"><a class="btn btn-primary btn-sm">Continue setup</a><button class="btn btn-outline-primary btn-sm">Dismiss for today</button></div></div></div>`;
const bellBody = `<header class="flex justify-end border-b border-white-light px-4 py-3"><div class="w-80 rounded-lg border border-white-light p-3 shadow-lg"><p class="font-bold">Notifications</p><p class="mt-2 text-sm text-white-dark">Finish setting up Tevu — open your checklist.</p></div></header>`;
const sidebarBody = `<div class="main-section collapsible-vertical relative flex min-h-screen w-full"><nav data-testid="app-sidebar" class="sidebar fixed bottom-0 left-0 top-0 z-50 h-full w-[78px] bg-white shadow"></nav><div class="main-content flex flex-1 flex-col pl-[78px]"><main class="p-6"><h1 class="text-2xl font-bold">Fleet overview</h1><div class="mt-8 h-[120vh]"></div></main></div></div>`;

await openFixture(wizardBody, { width: 1440, height: 900 }, 'pr224-wizard-loading-1440.png', { fullPage: true })();
await openFixture(wizardBody, { width: 390, height: 844 }, 'pr224-wizard-loading-390.png', { fullPage: true })();
await openFixture(backBody, { width: 1440, height: 900 }, 'pr224-wizard-back-prefilled-1440.png', { fullPage: true })();
await openFixture(bannerBody, { width: 1440, height: 900 }, 'pr224-finish-setup-banner-1440.png')();
await openFixture(bannerBody, { width: 390, height: 844 }, 'pr224-finish-setup-banner-390.png')();
await openFixture(bellBody, { width: 1440, height: 900 }, 'pr224-bell-notifications.png')();
await openFixture(sidebarBody, { width: 1440, height: 900 }, 'pr224-sidebar-collapsed-scroll-1440.png', { scrollY: 480 })();

await browser.close();
console.log(`PR #224 screenshots written to ${artifactDir}`);