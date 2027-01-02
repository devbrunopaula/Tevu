import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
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

async function finishPreviewOnboarding(page: import('playwright').Page, stamp: number) {
    await page.locator('#company-legal-name').fill(`Side Nav ${stamp}`);
    await page.locator('#workspace-url').fill(`s${String(stamp).slice(-7)}`);
    await page.getByText('Available', { exact: true }).waitFor({ timeout: 30_000 });
    await page.locator('form button[type=submit]').click();
    await page.waitForURL(/\/onboarding\/setup/, { timeout: 120_000 });
    await page.locator('#company-address').fill('200 Market St');
    await page.locator('#company-city').fill('Houston');
    await page.locator('#company-zip').fill('77002');
    await page.locator('#company-state').selectOption({ label: 'Texas' });
    await page.getByRole('button', { name: 'Continue →', exact: true }).click();
    await page.locator('[data-setup-wizard-saving]').waitFor({ state: 'hidden', timeout: 60_000 });
    await page.locator('#truck-unit').fill('T-104');
    await page.locator('#revenue-share').fill('80');
    await page.getByRole('button', { name: /dry van/i }).first().click().catch(() => undefined);
    await page.getByRole('button', { name: 'Continue →', exact: true }).click();
    await page.locator('[data-setup-wizard-saving]').waitFor({ state: 'hidden', timeout: 60_000 });
    await page.getByRole('button', { name: /Skip for now/i }).click().catch(() => undefined);
    await page.getByRole('button', { name: /Continue to Launch/i }).click();
    await page.waitForURL(/\/onboarding\/launch/, { timeout: 120_000 });
    await page.getByRole('button', { name: /Enter Tevu Dashboard/i }).click();
    await page.waitForURL((url) => url.pathname === '/' || url.pathname.startsWith('/fleet'), { timeout: 120_000 });
}

test('playwright: sidebar submenu expand/collapse and navigation', async (t) => {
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
    const headers = {
        'x-vercel-protection-bypass': bypass,
        'x-vercel-set-bypass-cookie': 'samesitenone',
    };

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
            const stamp = Date.now() + vp.width;
            await page.goto(`${baseUrl}/auth/signup`, { waitUntil: 'load', timeout: 120_000 });
            await page.locator('#first-name').fill('Side');
            await page.locator('#last-name').fill('Nav');
            await page.locator('#email').fill(`side-nav-${stamp}@dashve.test`);
            await page.locator('#phone').fill('(555) 444-5555');
            await page.locator('#password').fill('ScreenshotE2e1!');
            await page.locator('.form-checkbox').first().check({ force: true });
            await page.locator('button[type="submit"]').click();
            await page.waitForURL(/\/onboarding/, { timeout: 120_000 });
            await finishPreviewOnboarding(page, stamp);

            await page.goto(`${baseUrl}/settings`, { waitUntil: 'domcontentloaded' });
            await page.locator('[data-testid="app-sidebar"]').waitFor({ state: 'visible', timeout: 60_000 });
            const expandBtn = page.locator('[data-testid="sidebar-collapse-toggle"]');
            if ((await expandBtn.getAttribute('aria-expanded')) === 'false') {
                await expandBtn.click();
                await page.waitForTimeout(400);
            }

            const settingsToggle = page.locator('[data-menu="settings"] > button.nav-link').first();
            const settingsSub = page.locator('[data-menu="settings"] ul.sub-menu');
            await settingsToggle.click();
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

            const navScroll = page.locator('[data-sidebar-nav-scroll]');
            await navScroll.evaluate((el) => {
                el.scrollTop = el.scrollHeight;
            });
            await page.waitForTimeout(300);
            const sidebarWidth = await page.locator('[data-testid="app-sidebar"]').evaluate((el) => el.getBoundingClientRect().width);
            assert.ok(sidebarWidth > 200, `${vp.name}: scrolling sidebar nav must not collapse the shell`);

            await context.close();
        }
    } finally {
        await browser.close();
    }
});

test('sidebar:ipad-capture script produces scroll artifacts when preview env is set', async (t) => {
    if (!process.env.TEVU_PREVIEW_URL?.trim()) {
        t.skip('Set TEVU_PREVIEW_URL for capture script verification.');
        return;
    }
    if (!process.env.VERCEL_AUTOMATION_BYPASS_SECRET?.trim()) {
        t.skip('Set VERCEL_AUTOMATION_BYPASS_SECRET for capture script verification.');
        return;
    }
    const result = spawnSync('npm', ['run', 'sidebar:ipad-capture'], {
        cwd: root,
        env: process.env,
        encoding: 'utf8',
        stdio: 'pipe',
    });
    if (result.status !== 0) {
        throw new Error(result.stderr || result.stdout || `sidebar:ipad-capture exited ${result.status}`);
    }
    const sample = path.join('/opt/cursor/artifacts', 'sidebar-settings-ipad-1024-light-mid-scroll.png');
    assert.ok(existsSync(sample), `expected artifact ${sample}`);
});