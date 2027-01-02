import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { settingsSubmenuAnimateHeight, settingsNavParentActive, toggleSidebarMenuSection } from '../lib/navigation/sidebar-menu-state';
import { isEventInsideSidebarNav } from '../lib/navigation/sidebar-nav-scroll';
import { shouldCollapseSidebarOnPageScroll } from '../lib/navigation/sidebar-scroll-collapse';

const root = process.cwd();

function read(rel: string) {
    return readFileSync(path.join(root, rel), 'utf8');
}

test('toggleSidebarMenuSection keeps only one accordion section open', () => {
    assert.equal(toggleSidebarMenuSection('', 'loads'), 'loads');
    assert.equal(toggleSidebarMenuSection('loads', 'loads'), '');
    assert.equal(toggleSidebarMenuSection('loads', 'settings'), 'settings');
});

test('settings submenu follows accordion state; parent highlights on settings routes', () => {
    assert.equal(settingsNavParentActive('', '/settings/account'), true);
    assert.equal(settingsSubmenuAnimateHeight('settings'), 'auto');
    assert.equal(settingsSubmenuAnimateHeight('loads'), 0);
});

test('page scroll collapse ignores touch events inside sidebar nav', () => {
    const sidebar = read('components/layouts/sidebar.tsx');
    assert.match(sidebar, /data-sidebar-nav-scroll/);
    assert.match(sidebar, /event\.stopPropagation\(\)/);

    const fakeTarget = {
        closest: (sel: string) => (sel.includes('app-sidebar') ? fakeTarget : null),
    };
    assert.equal(isEventInsideSidebarNav(fakeTarget as unknown as EventTarget), true);
    assert.equal(
        shouldCollapseSidebarOnPageScroll({
            autoCloseEnabled: true,
            sidebarExpanded: true,
            manualPinnedCollapsed: false,
            eventType: 'touchmove',
            eventTarget: fakeTarget as unknown as EventTarget,
            isInsideSidebarNav: isEventInsideSidebarNav,
        }),
        false,
    );
    assert.equal(
        shouldCollapseSidebarOnPageScroll({
            autoCloseEnabled: true,
            sidebarExpanded: true,
            manualPinnedCollapsed: false,
            eventType: 'touchmove',
            eventTarget: null,
            isInsideSidebarNav: isEventInsideSidebarNav,
        }),
        true,
    );
});

test('playwright: sidebar submenu expand/collapse and child navigation', async (t) => {
    const baseUrl = (process.env.TEVU_PREVIEW_URL ?? '').replace(/\/$/, '');
    const bypass = process.env.VERCEL_AUTOMATION_BYPASS_SECRET?.trim() ?? '';
    if (!baseUrl) {
        t.skip('Set TEVU_PREVIEW_URL to run sidebar submenu Playwright checks.');
        return;
    }
    if (!bypass) {
        t.skip('Set VERCEL_AUTOMATION_BYPASS_SECRET for Vercel previews.');
        return;
    }

    const { chromium } = await import('playwright');
    const headers =
        bypass.length > 0
            ? { 'x-vercel-protection-bypass': bypass, 'x-vercel-set-bypass-cookie': 'samesitenone' }
            : {};

    const viewports = [
        { name: 'ipad-1024', width: 1024, height: 768 },
        { name: 'ipad-1180', width: 1180, height: 820 },
        { name: 'desktop-1440', width: 1440, height: 900 },
    ] as const;

    const browser = await chromium.launch();
    try {
        for (const vp of viewports) {
            const context = await browser.newContext({
                viewport: { width: vp.width, height: vp.height },
                extraHTTPHeaders: headers,
                hasTouch: true,
            });
            const page = await context.newPage();
            const stamp = Date.now();
            await page.goto(`${baseUrl}/auth/signup`, { waitUntil: 'load', timeout: 120_000 });
            await page.locator('#first-name').fill('Side');
            await page.locator('#last-name').fill('Nav');
            await page.locator('#email').fill(`side-nav-${stamp}@dashve.test`);
            await page.locator('#phone').fill('(555) 444-5555');
            await page.locator('#password').fill('ScreenshotE2e1!');
            await page.locator('.form-checkbox').first().check({ force: true });
            await page.locator('button[type="submit"]').click();
            await page.waitForURL(/\/onboarding/, { timeout: 120_000 });
            await page.locator('#company-legal-name').fill(`Side Nav ${stamp}`);
            await page.locator('#workspace-url').fill(`s${String(stamp).slice(-7)}`);
            await page.getByText('Available', { exact: true }).waitFor({ timeout: 30_000 });
            await page.locator('form button[type=submit]').click();
            await page.waitForURL(/\/onboarding\/setup/, { timeout: 120_000 });
            await page.getByRole('button', { name: /Skip for now/i }).click().catch(() => undefined);
            await page.getByRole('button', { name: /Continue to Launch|Enter Tevu/i }).first().click().catch(() => undefined);
            await page.waitForURL(/\/(onboarding\/launch)?/, { timeout: 120_000 }).catch(() => undefined);
            await page.getByRole('button', { name: /Enter Tevu Dashboard/i }).click().catch(() => undefined);
            await page.waitForURL((url) => url.pathname === '/' || url.pathname.startsWith('/fleet'), { timeout: 120_000 });

            await page.goto(`${baseUrl}/settings`, { waitUntil: 'domcontentloaded' });
            await page.locator('[data-testid="app-sidebar"]').waitFor({ state: 'visible', timeout: 60_000 });

            const settingsToggle = page.locator('[data-menu="settings"] > button.nav-link').first();
            await settingsToggle.click();
            const settingsSub = page.locator('[data-menu="settings"] ul.sub-menu');
            await settingsToggle.click();
            await page.waitForTimeout(400);
            const loadsToggle = page.locator('[data-menu="loads"] > button.nav-link').first();
            if (await loadsToggle.count()) {
                await loadsToggle.click();
                await page.waitForTimeout(350);
                const loadsOpen = await page.locator('[data-menu="loads"] ul.sub-menu').evaluate((el) => el.getBoundingClientRect().height > 8);
                assert.ok(loadsOpen, `${vp.name}: loads submenu should expand`);
                const settingsClosedAfterLoads = await settingsSub.evaluate((el) => el.getBoundingClientRect().height < 4);
                assert.ok(settingsClosedAfterLoads, `${vp.name}: settings should close when loads opens`);
            }
            await settingsToggle.click();
            await page.waitForTimeout(350);
            const settingsOpen = await settingsSub.evaluate((el) => el.getBoundingClientRect().height > 8);
            assert.ok(settingsOpen, `${vp.name}: settings submenu should expand again`);

            const billing = page.locator('[data-menu="settings"] ul.sub-menu a[href*="/settings"]').first();
            if (await billing.count()) {
                await billing.click();
                await page.waitForTimeout(500);
                assert.match(page.url(), /\/settings/);
                const activeChild = page.locator('[data-menu="settings"] ul.sub-menu a.active');
                assert.ok((await activeChild.count()) > 0, `${vp.name}: settings child should stay highlighted`);
            }

            const navScroll = page.locator('[data-sidebar-nav-scroll]');
            await navScroll.evaluate((el) => {
                el.scrollTop = el.scrollHeight;
            });
            await page.waitForTimeout(200);
            const stillExpanded = await page.evaluate(() => {
                const shell = document.querySelector('.main-section');
                return shell?.classList.contains('toggle-sidebar') ?? false;
            });
            assert.ok(stillExpanded, `${vp.name}: scrolling sidebar nav must not collapse the shell`);

            await context.close();
        }
    } finally {
        await browser.close();
    }
});

test('playwright: sidebar iPad scroll artifacts light and dark', async (t) => {
    const baseUrl = (process.env.TEVU_PREVIEW_URL ?? '').replace(/\/$/, '');
    const bypass = process.env.VERCEL_AUTOMATION_BYPASS_SECRET?.trim() ?? '';
    if (!baseUrl) {
        t.skip('Set TEVU_PREVIEW_URL for sidebar scroll artifact capture.');
        return;
    }
    if (!bypass) {
        t.skip('Set VERCEL_AUTOMATION_BYPASS_SECRET for Vercel previews.');
        return;
    }

    const artifactDir = '/opt/cursor/artifacts';
    mkdirSync(artifactDir, { recursive: true });

    const { chromium } = await import('playwright');
    const headers =
        bypass.length > 0
            ? { 'x-vercel-protection-bypass': bypass, 'x-vercel-set-bypass-cookie': 'samesitenone' }
            : {};

    const combos = [
        { file: 'sidebar-settings-ipad-1024-light', width: 1024, height: 768, dark: false },
        { file: 'sidebar-settings-ipad-1024-dark', width: 1024, height: 768, dark: true },
        { file: 'sidebar-settings-ipad-1180-light', width: 1180, height: 820, dark: false },
        { file: 'sidebar-settings-ipad-1180-dark', width: 1180, height: 820, dark: true },
        { file: 'sidebar-settings-1440-light', width: 1440, height: 900, dark: false },
        { file: 'sidebar-settings-1440-dark', width: 1440, height: 900, dark: true },
    ] as const;

    const browser = await chromium.launch();
    try {
        for (const combo of combos) {
            const context = await browser.newContext({
                viewport: { width: combo.width, height: combo.height },
                colorScheme: combo.dark ? 'dark' : 'light',
                extraHTTPHeaders: headers,
                hasTouch: true,
            });
            const page = await context.newPage();
            const stamp = Date.now();
            await page.emulateMedia({ colorScheme: combo.dark ? 'dark' : 'light' });
            await page.goto(`${baseUrl}/auth/signup`, { waitUntil: 'load', timeout: 120_000 });
            await page.locator('#first-name').fill('Art');
            await page.locator('#last-name').fill('Shot');
            await page.locator('#email').fill(`art-${combo.file}-${stamp}@dashve.test`);
            await page.locator('#phone').fill('(555) 666-7777');
            await page.locator('#password').fill('ScreenshotE2e1!');
            await page.locator('.form-checkbox').first().check({ force: true });
            await page.locator('button[type="submit"]').click();
            await page.waitForURL(/\/onboarding/, { timeout: 120_000 });
            await page.locator('#company-legal-name').fill(`Art ${stamp}`);
            await page.locator('#workspace-url').fill(`a${String(stamp).slice(-7)}`);
            await page.getByText('Available', { exact: true }).waitFor({ timeout: 30_000 });
            await page.locator('form button[type=submit]').click();
            await page.waitForURL(/\/onboarding\/setup/, { timeout: 120_000 });
            await page.getByRole('button', { name: /Skip for now/i }).click().catch(() => undefined);
            await page.getByRole('button', { name: /Enter Tevu Dashboard/i }).click().catch(() => undefined);
            await page.waitForURL((url) => url.pathname === '/' || url.pathname.startsWith('/fleet'), { timeout: 120_000 });
            await page.goto(`${baseUrl}/settings`, { waitUntil: 'domcontentloaded' });
            await page.locator('[data-testid="app-sidebar"]').waitFor({ state: 'visible', timeout: 60_000 });
            const settingsBtn = page.locator('[data-menu="settings"] > button.nav-link').first();
            await settingsBtn.click().catch(() => undefined);

            const navScroll = page.locator('[data-sidebar-nav-scroll]');
            await page.screenshot({ path: path.join(artifactDir, `${combo.file}-top.png`) });
            await navScroll.evaluate((el) => {
                el.scrollTop = Math.floor(el.scrollHeight * 0.45);
            });
            await page.waitForTimeout(300);
            await page.screenshot({ path: path.join(artifactDir, `${combo.file}-mid-scroll.png`) });
            await navScroll.evaluate((el) => {
                el.scrollTop = el.scrollHeight;
            });
            await page.waitForTimeout(300);
            await page.screenshot({ path: path.join(artifactDir, `${combo.file}-bottom.png`) });
            await context.close();
        }
    } finally {
        await browser.close();
    }

    writeFileSync(path.join(artifactDir, 'sidebar-ipad-capture-done.txt'), `ok ${new Date().toISOString()}\n`);
});