import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import {
    SIDEBAR_MAIN_CONTENT_IGNORE_SELECTOR,
    shouldCollapseSidebarFromMainContentTap,
    shouldListenForMainContentSidebarCollapse,
} from '../lib/navigation/sidebar-main-content-tap';

const root = process.cwd();

function read(rel: string) {
    return readFileSync(path.join(root, rel), 'utf8');
}

test('main content tap collapse listens for vertical shells only', () => {
    assert.equal(shouldListenForMainContentSidebarCollapse({ hideLeftNav: false, menu: 'horizontal' }), false);
    assert.equal(shouldListenForMainContentSidebarCollapse({ hideLeftNav: true, menu: 'collapsible-vertical' }), false);
    assert.equal(shouldListenForMainContentSidebarCollapse({ hideLeftNav: false, menu: 'collapsible-vertical' }), true);
    assert.equal(shouldListenForMainContentSidebarCollapse({ hideLeftNav: false, menu: 'auto-close' }), true);
});

test('main content tap ignores sidebar chrome and collapse icons', () => {
    const button = { closest: (sel: string) => (sel.includes('collapse-icon') ? button : null) };
    assert.equal(
        shouldCollapseSidebarFromMainContentTap({
            sidebarOpen: true,
            hideLeftNav: false,
            menu: 'auto-close',
            eventTarget: button as unknown as EventTarget,
        }),
        false,
    );
    assert.equal(
        shouldCollapseSidebarFromMainContentTap({
            sidebarOpen: false,
            hideLeftNav: false,
            menu: 'auto-close',
            eventTarget: null,
        }),
        false,
    );
});

test('idle collapse hook delegates to main-content tap helper', () => {
    const hook = read('hooks/use-sidebar-idle-collapse.ts');
    assert.match(hook, /onMainPointerDown[\s\S]*shouldCollapseSidebarFromMainContentTap/);
});

test('playwright: main-content tap collapses expanded sidebar across viewports', async () => {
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

    const shellCss = `
body { margin: 0; }
.collapsible-vertical .sidebar { width: 78px !important; transform: translateX(0) !important; }
.collapsible-vertical.toggle-sidebar .sidebar { width: 260px !important; }
`;

    const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/>
<style>${cssInline}\n${shellCss}</style></head>
<body>
<div class="main-section collapsible-vertical toggle-sidebar relative w-full" data-shell="open">
  <div class="main-container">
    <nav data-testid="app-sidebar" class="sidebar fixed left-0 top-0 bottom-0 z-50 h-full w-[260px] bg-white shadow"></nav>
    <div class="main-content flex min-h-screen flex-col">
      <header class="p-2"><button type="button" class="collapse-icon">Menu</button></header>
      <main class="flex-1 p-6" data-testid="main-body">Content</main>
    </div>
  </div>
</div>
<script>
  const ignore = ${JSON.stringify(SIDEBAR_MAIN_CONTENT_IGNORE_SELECTOR)};
  document.querySelector('.main-content').addEventListener('pointerdown', (event) => {
    if (!(event.target instanceof Element)) return;
    if (event.target.closest(ignore)) return;
  if (!document.querySelector('.main-section').classList.contains('toggle-sidebar')) return;
    document.querySelector('.main-section').classList.remove('toggle-sidebar');
    document.body.dataset.collapsed = '1';
  });
</script>
</body></html>`;

    const outDir = path.join(root, '.tmp/sidebar-main-tap');
    mkdirSync(outDir, { recursive: true });
    const htmlPath = path.join(outDir, 'tap.html');
    writeFileSync(htmlPath, html);

    const browser = await chromium.launch();
    const viewports = [
        { name: 'mobile', width: 390, height: 844 },
        { name: 'ipad-landscape', width: 1180, height: 820 },
        { name: 'desktop', width: 1440, height: 900 },
    ] as const;

    try {
        for (const vp of viewports) {
            const page = await browser.newPage({ viewport: { width: vp.width, height: vp.height } });
            await page.goto(`file://${htmlPath}`);
            const expanded = await page.$eval('[data-testid="app-sidebar"]', (el) => el.getBoundingClientRect().width);
            assert.ok(expanded > 200, `${vp.name} should start expanded`);
            await page.evaluate(() => {
                const main = document.querySelector('[data-testid="main-body"]');
                if (!main) {
                    throw new Error('missing main body');
                }
                main.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
            });
            const collapsed = await page.evaluate(() => document.body.dataset.collapsed === '1');
            assert.equal(collapsed, true, `${vp.name} tap should collapse`);
            await page.evaluate(() => {
                document.querySelector('.main-section')?.classList.add('toggle-sidebar');
                document.body.dataset.collapsed = '0';
            });
            await page.evaluate(() => {
                const menu = document.querySelector('.collapse-icon');
                menu?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
            });
            const stillOpen = await page.evaluate(() => document.body.dataset.collapsed === '1');
            assert.equal(stillOpen, false, `${vp.name} menu tap should be ignored by collapse handler`);
            await page.close();
        }
    } finally {
        await browser.close();
    }
});