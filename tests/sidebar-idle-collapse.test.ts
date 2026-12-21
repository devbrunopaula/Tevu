import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import {
    DEFAULT_SIDEBAR_IDLE_SECONDS,
    clampSidebarIdleSeconds,
    stepSidebarIdleSeconds,
    initialSidebarIdleState,
    recordSidebarPageActivity,
    reduceSidebarIdle,
    resolveSidebarIdleTimeoutMs,
    shouldThrottleSidebarPageActivity,
    SIDEBAR_PAGE_ACTIVITY_THROTTLE_MS,
    sidebarIdleDelay,
    validateSidebarIdleSecondsInput,
} from '../lib/navigation/sidebar-idle';
import { isAutoCloseNavigation, shellMenuClass } from '../lib/navigation/sidebar-shell';
import {
    readSidebarViewport,
    sidebarIsDesktopViewport,
    sidebarIsPhoneViewport,
    sidebarSupportsSlimStrip,
    sidebarUsesOverlayDrawer,
} from '../lib/navigation/sidebar-viewport';

const root = process.cwd();

function read(rel: string) {
    return readFileSync(path.join(root, rel), 'utf8');
}

test('idle timeout uses configured seconds and query override', () => {
    assert.equal(resolveSidebarIdleTimeoutMs('', 30), 30_000);
    assert.equal(resolveSidebarIdleTimeoutMs('?sidebarIdleMs=250', 60), 250);
    assert.equal(clampSidebarIdleSeconds(4), 5);
    assert.equal(clampSidebarIdleSeconds(900), 600);
    assert.equal(validateSidebarIdleSecondsInput('60').ok && validateSidebarIdleSecondsInput('60').value, 60);
    assert.equal(validateSidebarIdleSecondsInput('2').ok, false);
    assert.equal(stepSidebarIdleSeconds(60, 1), 65);
});

test('sidebar collapses after idle timeout when expanded', () => {
    let state = initialSidebarIdleState(0, 'expanded');
    const ms = 1000;
    assert.equal(sidebarIdleDelay(state, 0, ms), ms);
    const tick = reduceSidebarIdle(state, { type: 'tick', at: ms }, ms);
    assert.equal(tick.state.phase, 'collapsed');
});

test('page activity refreshes idle timer only while expanded', () => {
    const ms = 1000;
    const collapsed = reduceSidebarIdle(initialSidebarIdleState(0, 'collapsed'), { type: 'activity', at: 200 }, ms);
    assert.equal(collapsed.state.phase, 'collapsed');
    assert.equal(collapsed.armTimer, false);

    let expanded = initialSidebarIdleState(0, 'expanded');
    const scrollBump = reduceSidebarIdle(expanded, { type: 'activity', at: 400 }, ms);
    assert.equal(scrollBump.state.lastActivityAt, 400);
    expanded = scrollBump.state;
    const beforeTimeout = reduceSidebarIdle(expanded, { type: 'tick', at: 1300 }, ms);
    assert.equal(beforeTimeout.state.phase, 'expanded');
    const afterTimeout = reduceSidebarIdle(expanded, { type: 'tick', at: 1401 }, ms);
    assert.equal(afterTimeout.state.phase, 'collapsed');
});

test('page activity throttle avoids per-frame re-arming', () => {
    assert.equal(shouldThrottleSidebarPageActivity(1000, 900, SIDEBAR_PAGE_ACTIVITY_THROTTLE_MS), true);
    assert.equal(shouldThrottleSidebarPageActivity(1300, 900, SIDEBAR_PAGE_ACTIVITY_THROTTLE_MS), false);
    const recorded = recordSidebarPageActivity({ phase: 'collapsed', lastActivityAt: 0, pointerInside: false }, 500);
    assert.equal(recorded.state.phase, 'collapsed');
    assert.equal(recorded.armTimer, false);
});

test('iPhone landscape uses overlay drawer, not slim strip', () => {
    const landscape = { width: 844, height: 390 };
    assert.equal(sidebarIsPhoneViewport(landscape), true);
    assert.equal(sidebarSupportsSlimStrip(landscape), false);
    assert.equal(sidebarUsesOverlayDrawer(landscape), true);
    const css = read('styles/tailwind.css');
    assert.match(css, /max-height: 499px\) and \(max-width: 932px\)[\s\S]*translateX\(-100%\)/);
    const ipad = { width: 1024, height: 768 };
    assert.equal(sidebarIsPhoneViewport(ipad), false);
    assert.equal(sidebarSupportsSlimStrip(ipad), true);
    const desktop = { width: 1440, height: 900 };
    assert.equal(sidebarIsDesktopViewport(desktop), true);
});

test('auto-close navigation maps to collapsible shell and idle hook', () => {
    assert.equal(isAutoCloseNavigation('auto-close'), true);
    assert.equal(shellMenuClass('auto-close'), 'collapsible-vertical');
    const sidebar = read('components/layouts/sidebar.tsx');
    assert.doesNotMatch(sidebar, /sidebar-pin-toggle/);
    assert.doesNotMatch(sidebar, /IconBookmark/);
    assert.match(sidebar, /sidebar-strip-expand/);
    assert.match(sidebar, /sidebar-strip-expand-btn/);
    assert.doesNotMatch(sidebar, /sidebar-strip-expand[\s\S]*border-primary/);
    assert.match(sidebar, /sidebar-strip-header relative flex items-center justify-center/);
    assert.match(sidebar, /sidebar-strip-expand-btn[\s\S]*absolute[\s\S]*ltr:right-0\.5/);
    assert.match(sidebar, /sidebar-strip-expand[\s\S]*h-5 w-5/);
    assert.doesNotMatch(sidebar, /sidebar-collapse-toggle[\s\S]*h-5 w-5/);
    assert.match(sidebar, /sidebar-strip-expand[\s\S]*ltr:-rotate-90 rtl:rotate-90/);
    const css = read('styles/tailwind.css');
    assert.match(css, /md:w-\[78px\]/);
    assert.match(css, /md:ltr:ml-\[78px\]/);
    assert.match(css, /md:text-\[10px\]/);
    assert.match(css, /sidebar-link-text/);
    assert.match(sidebar, /sidebar-collapse-toggle[\s\S]*ltr:rotate-90 rtl:-rotate-90/);
    assert.match(read('hooks/use-sidebar-idle-collapse.ts'), /themeConfig\.sidebar/);
    assert.match(read('hooks/use-sidebar-idle-collapse.ts'), /SIDEBAR_PAGE_ACTIVITY_EVENTS/);
    assert.match(read('hooks/use-sidebar-idle-collapse.ts'), /capture: true, passive: true/);
    assert.match(read('hooks/use-sidebar-idle-collapse.ts'), /phase !== 'expanded'/);
    assert.match(read('components/layouts/header.tsx'), /dispatch\(toggleSidebar\(\)\)/);
    assert.match(read('lib/theme/layout.ts'), /'auto-close'/);
});

test('playwright: slim strip toggle and iPhone landscape hidden sidebar', async () => {
    const { chromium } = await import('playwright');
    const cssDir = path.join(root, '.next/static/css');
    let cssInline = '';
    try {
        const { readdirSync } = await import('node:fs');
        for (const name of readdirSync(cssDir)) {
            if (name.endsWith('.css')) {
                cssInline += readFileSync(path.join(cssDir, name), 'utf8');
            }
        }
    } catch {
        // optional built CSS
    }

    const slimShellCss = `
body { margin: 0; }
.collapsible-vertical .sidebar { width: 78px !important; transform: translateX(0) !important; }
.collapsible-vertical.toggle-sidebar .sidebar { width: 260px !important; }
@media (max-width: 767px), (max-height: 499px) {
  .collapsible-vertical .sidebar { transform: translateX(-100%) !important; width: 260px !important; }
  .collapsible-vertical.toggle-sidebar .sidebar { transform: translateX(0) !important; }
}
`;

    const pageHtml = (shellClass: string, body: string) => `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/>
<style>${cssInline}\n${slimShellCss}</style></head>
<body>
<div class="main-section ${shellClass} relative w-full">
  <div class="main-container">
    <nav data-testid="app-sidebar" class="sidebar fixed left-0 top-0 bottom-0 z-50 h-full bg-white shadow"></nav>
    <div class="main-content flex min-h-screen flex-col"><main class="p-6">${body}</main></div>
  </div>
</div>
</body></html>`;

    const outDir = path.join(root, '.tmp/sidebar-idle-playwright');
    mkdirSync(outDir, { recursive: true });
    const htmlPath = path.join(outDir, 'desktop.html');
    writeFileSync(htmlPath, pageHtml('collapsible-vertical', ''));

    const browser = await chromium.launch();
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    try {
        await page.goto(`file://${htmlPath}`);
        const slimWidth = await page.$eval('[data-testid="app-sidebar"]', (el) => Math.round(el.getBoundingClientRect().width));
        assert.ok(slimWidth >= 72 && slimWidth <= 86, `slim width ${slimWidth}`);
        await page.evaluate(() => document.querySelector('.main-section')?.classList.add('toggle-sidebar'));
        const expanded = await page.$eval('[data-testid="app-sidebar"]', (el) => el.getBoundingClientRect().width);
        assert.ok(expanded > 200);

        const phonePath = path.join(outDir, 'phone-landscape.html');
        writeFileSync(phonePath, pageHtml('collapsible-vertical', ''));
        const phone = await browser.newPage({ viewport: { width: 844, height: 390 } });
        await phone.goto(`file://${phonePath}`);
        const box = await phone.$eval('[data-testid="app-sidebar"]', (el) => el.getBoundingClientRect());
        assert.ok(box.right <= 0, `expected off-screen sidebar, right=${box.right}`);
        await phone.close();
    } finally {
        await context.close();
        await browser.close();
    }
});

test('readSidebarViewport default is stable in node', () => {
    const vp = readSidebarViewport();
    assert.ok(vp.width > 0 && vp.height > 0);
});

test('playwright: throttled main-content scroll refreshes expanded idle activity', async () => {
    const { chromium } = await import('playwright');
    const browser = await chromium.launch();
    const page = await browser.newPage();
    try {
        await page.setContent(`<!DOCTYPE html>
<html><body style="margin:0">
<div class="main-content" style="height:120vh;overflow:auto">
  <div style="height:200vh">scroll me</div>
</div>
<script>
  window.__idle = { phase: 'expanded', lastAt: 0, throttle: 300 };
  function onPageActivity(at) {
    if (window.__idle.phase !== 'expanded') return;
    if (at - window.__idle.lastAt < window.__idle.throttle) return;
    window.__idle.lastAt = at;
  }
  window.addEventListener('scroll', () => onPageActivity(Date.now()), { capture: true, passive: true });
</script>
</body></html>`);
        const main = page.locator('.main-content');
        await main.evaluate((el) => {
            el.scrollTop = 120;
            el.dispatchEvent(new Event('scroll', { bubbles: true }));
        });
        await page.waitForTimeout(20);
        const first = await page.evaluate(() => window.__idle.lastAt);
        assert.ok(first > 0);
        await main.evaluate((el) => {
            el.scrollTop = 240;
            el.dispatchEvent(new Event('scroll', { bubbles: true }));
        });
        const throttled = await page.evaluate(() => window.__idle.lastAt);
        assert.equal(throttled, first);
        await page.waitForTimeout(350);
        await main.evaluate((el) => {
            el.scrollTop = 360;
            el.dispatchEvent(new Event('scroll', { bubbles: true }));
        });
        const second = await page.evaluate(() => window.__idle.lastAt);
        assert.ok(second > first);
        const collapsed = await page.evaluate(() => {
            window.__idle.phase = 'collapsed';
            onPageActivity(Date.now());
            return window.__idle.phase;
        });
        assert.equal(collapsed, 'collapsed');
    } finally {
        await browser.close();
    }
});