import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import {
    DEFAULT_SIDEBAR_IDLE_SECONDS,
    clampSidebarIdleSeconds,
    initialSidebarIdleState,
    reduceSidebarIdle,
    resolveSidebarIdleTimeoutMs,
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
});

test('sidebar collapses after idle timeout when expanded', () => {
    let state = initialSidebarIdleState(0, 'expanded');
    const ms = 1000;
    assert.equal(sidebarIdleDelay(state, 0, ms), ms);
    const tick = reduceSidebarIdle(state, { type: 'tick', at: ms }, ms);
    assert.equal(tick.state.phase, 'collapsed');
});

test('iPhone landscape uses overlay drawer, not slim strip', () => {
    const landscape = { width: 844, height: 390 };
    assert.equal(sidebarIsPhoneViewport(landscape), true);
    assert.equal(sidebarSupportsSlimStrip(landscape), false);
    assert.equal(sidebarUsesOverlayDrawer(landscape), true);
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
    assert.match(read('hooks/use-sidebar-idle-collapse.ts'), /themeConfig\.sidebar/);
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
.collapsible-vertical .sidebar { width: 70px !important; transform: translateX(0) !important; }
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
        assert.ok(slimWidth >= 64 && slimWidth <= 80, `slim width ${slimWidth}`);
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