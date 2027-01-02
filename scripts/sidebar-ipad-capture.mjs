import assert from 'node:assert/strict';
import { mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const artifactDir = '/opt/cursor/artifacts';
const baseUrl = (process.env.TEVU_PREVIEW_URL ?? '').replace(/\/$/, '');
const bypass = process.env.VERCEL_AUTOMATION_BYPASS_SECRET?.trim() ?? '';

assert.ok(baseUrl, 'Set TEVU_PREVIEW_URL');
assert.ok(bypass, 'Set VERCEL_AUTOMATION_BYPASS_SECRET');

const headers = {
    'x-vercel-protection-bypass': bypass,
    'x-vercel-set-bypass-cookie': 'samesitenone',
};

mkdirSync(artifactDir, { recursive: true });
const statePath = path.join(artifactDir, '.sidebar-capture-auth.json');

async function signupAndOpenSettings(page, stamp) {
    await page.goto(`${baseUrl}/auth/signup`, { waitUntil: 'load', timeout: 120_000 });
    await page.locator('#first-name').fill('Side');
    await page.locator('#last-name').fill('Bar');
    await page.locator('#email').fill(`sidebar-cap-${stamp}@dashve.test`);
    await page.locator('#phone').fill('(555) 888-9999');
    await page.locator('#password').fill('ScreenshotE2e1!');
    await page.locator('.form-checkbox').first().check({ force: true });
    await page.locator('button[type="submit"]').click();
    await page.waitForURL(/\/onboarding/, { timeout: 120_000 });
    await page.locator('#company-legal-name').fill(`Sidebar Cap ${stamp}`);
    await page.locator('#workspace-url').fill(`sb${String(stamp).slice(-7)}`);
    await page.getByText('Available', { exact: true }).waitFor({ timeout: 30_000 });
    await page.locator('form button[type=submit]').click();
    await page.waitForURL(/\/onboarding\/setup/, { timeout: 120_000 });
    await page.locator('#company-address').fill('200 Market St');
    await page.locator('#company-city').fill('Houston');
    await page.locator('#company-zip').fill('77002');
    await page.locator('#company-state').selectOption({ label: 'Texas' });
    await page.getByRole('button', { name: 'Continue →', exact: true }).click();
    await page.locator('[data-setup-wizard-saving]').waitFor({ state: 'hidden', timeout: 60_000 });
    await page.locator('#truck-unit').fill('T-1');
    await page.locator('#revenue-share').fill('80');
    await page.getByRole('button', { name: /dry van/i }).first().click().catch(() => undefined);
    await page.getByRole('button', { name: 'Continue →', exact: true }).click();
    await page.locator('[data-setup-wizard-saving]').waitFor({ state: 'hidden', timeout: 60_000 });
    await page.getByRole('button', { name: /Skip for now/i }).click().catch(() => undefined);
    await page.getByRole('button', { name: /Continue to Launch/i }).click();
    await page.waitForURL(/\/onboarding\/launch/, { timeout: 120_000 });
    await page.getByRole('button', { name: /Enter Tevu Dashboard/i }).click();
    await page.waitForURL((url) => url.pathname === '/' || url.pathname.startsWith('/fleet'), { timeout: 120_000 });
    await page.goto(`${baseUrl}/settings`, { waitUntil: 'domcontentloaded' });
    await page.locator('[data-testid="app-sidebar"]').waitFor({ state: 'visible', timeout: 60_000 });
    await page.locator('[data-menu="settings"] > button.nav-link').first().click();
    await page.waitForTimeout(400);
}

const shots = [
    { name: 'sidebar-settings-ipad-1024-light', width: 1024, height: 768, dark: false },
    { name: 'sidebar-settings-ipad-1024-dark', width: 1024, height: 768, dark: true },
    { name: 'sidebar-settings-ipad-1180-light', width: 1180, height: 820, dark: false },
    { name: 'sidebar-settings-ipad-1180-dark', width: 1180, height: 820, dark: true },
    { name: 'sidebar-settings-1440-light', width: 1440, height: 900, dark: false },
    { name: 'sidebar-settings-1440-dark', width: 1440, height: 900, dark: true },
];

const browser = await chromium.launch();
const stamp = Date.now();
rmSync(statePath, { force: true });

{
    const ctx = await browser.newContext({ extraHTTPHeaders: headers, viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    await signupAndOpenSettings(page, stamp);
    await ctx.storageState({ path: statePath });
    await ctx.close();
}

for (const shot of shots) {
    const ctx = await browser.newContext({
        viewport: { width: shot.width, height: shot.height },
        colorScheme: shot.dark ? 'dark' : 'light',
        extraHTTPHeaders: headers,
        hasTouch: true,
        storageState: statePath,
    });
    const page = await ctx.newPage();
    await page.goto(`${baseUrl}/settings`, { waitUntil: 'domcontentloaded' });
    await page.locator('[data-testid="app-sidebar"]').waitFor({ state: 'visible', timeout: 60_000 });
    await page.locator('[data-menu="settings"] > button.nav-link').first().click().catch(() => undefined);
    await page.waitForTimeout(300);
    const navScroll = page.locator('[data-sidebar-nav-scroll]');
    await page.screenshot({ path: path.join(artifactDir, `${shot.name}-top.png`) });
    await navScroll.evaluate((el) => {
        el.scrollTop = Math.floor(el.scrollHeight * 0.5);
    });
    await page.waitForTimeout(350);
    await page.screenshot({ path: path.join(artifactDir, `${shot.name}-mid-scroll.png`) });
    await navScroll.evaluate((el) => {
        el.scrollTop = el.scrollHeight;
    });
    await page.waitForTimeout(350);
    await page.screenshot({ path: path.join(artifactDir, `${shot.name}-bottom.png`) });
    await ctx.close();
}

await browser.close();
console.log(`Sidebar iPad captures written to ${artifactDir} (${baseUrl})`);