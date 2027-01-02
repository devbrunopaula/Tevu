import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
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

mkdirSync(artifactDir, { recursive: true });
const browser = await chromium.launch();

async function signupOverlayShot(file, viewport) {
    const ctx = await browser.newContext({ viewport, extraHTTPHeaders: headers });
    const page = await ctx.newPage();
    const stamp = Date.now();
    await page.goto(`${baseUrl}/auth/signup`, { waitUntil: 'load', timeout: 120_000 });
    await page.locator('#first-name').waitFor({ state: 'visible', timeout: 120_000 });
    await page.locator('#first-name').fill('Ada');
    await page.locator('#last-name').fill('Lovelace');
    await page.locator('#email').fill(`preview-overlay-${stamp}@dashve.test`);
    await page.locator('#phone').fill('(555) 123-4567');
    await page.locator('#password').fill('ScreenshotE2e1!');
    await page.locator('.form-checkbox').first().check({ force: true });
    await page.locator('button[type="submit"]').click();
    await page.locator('[data-signup-progress-overlay]').waitFor({ state: 'visible', timeout: 30_000 });
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(artifactDir, file), fullPage: false });
    await ctx.close();
}

async function freshSignupAndWorkspace(page, stamp) {
    const email = `pr224-shell-${stamp}@dashve.test`;
    await page.goto(`${baseUrl}/auth/signup`, { waitUntil: 'load', timeout: 120_000 });
    await page.locator('#first-name').waitFor({ state: 'visible', timeout: 120_000 });
    await page.locator('#first-name').fill('Preview');
    await page.locator('#last-name').fill('Owner');
    await page.locator('#email').fill(email);
    await page.locator('#phone').fill('(555) 987-6543');
    await page.locator('#password').fill('ScreenshotE2e1!');
    await page.locator('.form-checkbox').first().check({ force: true });
    await page.locator('button[type="submit"]').click();
    await page.waitForURL((url) => !url.pathname.includes('/auth/signup'), { timeout: 120_000 });

    await page.waitForURL(/\/onboarding/, { timeout: 120_000 });
    const slug = `p${String(stamp).slice(-8)}`;
    await page.locator('#company-legal-name').fill(`PR224 Preview ${stamp}`);
    await page.locator('#workspace-url').fill(slug);
    await page.getByText('Available', { exact: true }).waitFor({ timeout: 30_000 });
    await page.locator('form button[type="submit"]').click();
    await page.waitForURL(/\/onboarding\/setup/, { timeout: 120_000 });
}

async function fillCompanyStep(page) {
    await page.locator('#company-address').waitFor({ state: 'visible', timeout: 60_000 });
    await page.locator('#company-address').fill('200 Market St');
    await page.locator('#company-city').fill('Houston');
    const stateSelect = page.locator('#company-state');
    const options = await stateSelect.locator('option').allTextContents();
    const texas = options.find((o) => /texas/i.test(o)) ?? 'Texas';
    await stateSelect.selectOption({ label: texas }).catch(async () => stateSelect.selectOption({ value: 'TX' }));
    await page.locator('#company-zip').fill('77002');
}

async function fillTruckStep(page) {
    await page.locator('#truck-unit').waitFor({ state: 'visible', timeout: 60_000 });
    await page.locator('#truck-unit').fill('T-104');
    const dryVan = page.getByRole('button', { name: /dry van/i }).first();
    if (await dryVan.count()) {
        await dryVan.click();
    }
}

async function finishOnboardingWizard(page) {
    await fillCompanyStep(page);
    await page.getByRole('button', { name: /Continue →/ }).click();
    await page.locator('[data-setup-wizard-saving]').waitFor({ state: 'hidden', timeout: 60_000 });
    await fillTruckStep(page);
    await page.getByRole('button', { name: /Continue →/ }).click();
    await page.locator('[data-setup-wizard-saving]').waitFor({ state: 'hidden', timeout: 60_000 });
    await page.getByRole('button', { name: /Skip for now/i }).click().catch(() => undefined);
    await page.getByRole('button', { name: /Continue to Launch/ }).click();
    await page.waitForURL(/\/onboarding\/launch/, { timeout: 120_000 });
    await page.getByRole('button', { name: /Enter Tevu Dashboard/ }).click();
    await page.waitForURL((url) => url.pathname === '/' || url.pathname.startsWith('/fleet'), { timeout: 120_000 });
    await page.locator('[data-testid="app-sidebar"]').waitFor({ state: 'visible', timeout: 60_000 });
}

async function captureWizardOnDashboard(page, loadingFile, backFile) {
    await page.goto(`${baseUrl}/?setup=1`, { waitUntil: 'domcontentloaded' });
    await page.locator('#company-address').waitFor({ state: 'visible', timeout: 60_000 });
    await page.locator('#company-zip').fill('77003');
    await page.getByRole('button', { name: /Continue →/ }).click();
    await page.locator('[data-setup-wizard-saving]').waitFor({ state: 'visible', timeout: 15_000 });
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(artifactDir, loadingFile), fullPage: false });
    await page.locator('[data-setup-wizard-saving]').waitFor({ state: 'hidden', timeout: 60_000 });

    await fillTruckStep(page);
    await page.getByRole('button', { name: /← Back|Back/ }).first().click();
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(artifactDir, backFile), fullPage: false });
}

async function captureInAppShell(viewport, options) {
    const ctx = await browser.newContext({ viewport, extraHTTPHeaders: headers });
    const page = await ctx.newPage();
    const stamp = Date.now();
    await freshSignupAndWorkspace(page, stamp);
    await finishOnboardingWizard(page);

    await page.locator('[data-setup-checklist-banner]').waitFor({ state: 'visible', timeout: 60_000 });
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(artifactDir, options.bannerFile), fullPage: false });

    if (options.captureWizard) {
        await captureWizardOnDashboard(page, options.loadingFile, options.backFile);
    }

    const main = page.locator('.main-content').first();
    if (await main.count()) {
        await main.evaluate((el) => {
            el.scrollTop = 480;
            el.dispatchEvent(new Event('scroll', { bubbles: true }));
        });
        await page.waitForTimeout(400);
        await page.screenshot({ path: path.join(artifactDir, 'pr224-sidebar-collapsed-scroll-1440.png'), fullPage: false });
    }

    await page.locator('[data-topbar-item="alerts"]').first().click().catch(() => undefined);
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(artifactDir, 'pr224-bell-notifications.png'), fullPage: false });

    await ctx.close();
}

await signupOverlayShot('pr224-signup-overlay-1440.png', { width: 1440, height: 900 });
await signupOverlayShot('pr224-signup-overlay-390.png', { width: 390, height: 844 });

await captureInAppShell(
    { width: 1440, height: 900 },
    {
        bannerFile: 'pr224-finish-setup-banner-1440.png',
        captureWizard: true,
        loadingFile: 'pr224-wizard-loading-1440.png',
        backFile: 'pr224-wizard-back-prefilled-1440.png',
    },
);

await captureInAppShell(
    { width: 390, height: 844 },
    {
        bannerFile: 'pr224-finish-setup-banner-390.png',
        captureWizard: true,
        loadingFile: 'pr224-wizard-loading-390.png',
        backFile: 'pr224-wizard-back-prefilled-1440.png',
    },
);

await browser.close();
console.log(`PR #224 screenshots written to ${artifactDir} (preview ${baseUrl})`);