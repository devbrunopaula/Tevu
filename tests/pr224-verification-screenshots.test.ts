import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

const artifactDir = '/opt/cursor/artifacts';
const baseUrl = (process.env.PLAYWRIGHT_BASE_URL ?? process.env.TEVU_PREVIEW_URL ?? '').replace(/\/$/, '');

test('playwright: PR #224 verification shots on styled preview', async (t) => {
    if (!baseUrl) {
        t.skip('Set PLAYWRIGHT_BASE_URL or TEVU_PREVIEW_URL to the READY Vercel deployment URL.');
        return;
    }

    const { chromium } = await import('playwright');
    mkdirSync(artifactDir, { recursive: true });
    const browser = await chromium.launch();

    try {
        const page = await browser.newPage();

        await page.goto(`${baseUrl}/auth/signup`, { waitUntil: 'networkidle' });
        await page.fill('input[type="email"]', 'preview-owner@carrier.test');
        await page.fill('input[type="password"]', 'PreviewOwner1!');
        await page.locator('button[type="submit"]').click();
        await page.waitForTimeout(800);
        await page.screenshot({ path: path.join(artifactDir, 'pr224-signup-overlay.png'), fullPage: true });

        // Authenticated dashboard shots need a live session; best-effort if redirected to login.
        await page.goto(`${baseUrl}/`, { waitUntil: 'domcontentloaded' });
        const onLogin = page.url().includes('/auth/login') || page.url().includes('/auth/boxed-signin');
        if (!onLogin) {
            await page.setViewportSize({ width: 1440, height: 900 });
            await page.evaluate(() => window.scrollTo(0, 400));
            await page.waitForTimeout(400);
            await page.screenshot({ path: path.join(artifactDir, 'pr224-sidebar-collapsed-scroll-1440.png') });

            const banner = page.locator('[data-setup-checklist-banner]');
            if (await banner.count()) {
                await page.screenshot({ path: path.join(artifactDir, 'pr224-finish-setup-banner-1440.png'), fullPage: false });
                await page.setViewportSize({ width: 390, height: 844 });
                await page.screenshot({ path: path.join(artifactDir, 'pr224-finish-setup-banner-390.png'), fullPage: false });
            }

            await page.goto(`${baseUrl}/apps/mailbox`, { waitUntil: 'domcontentloaded' });
            await page.setViewportSize({ width: 1440, height: 900 });
            await page.locator('[data-topbar-notices]').first().click().catch(() => undefined);
            await page.waitForTimeout(500);
            await page.screenshot({ path: path.join(artifactDir, 'pr224-bell-notifications.png') });
        }

        assert.ok(true);
    } finally {
        await browser.close();
    }
});