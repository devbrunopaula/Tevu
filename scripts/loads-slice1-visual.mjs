import { writeFileSync, mkdirSync, readdirSync, readFileSync, existsSync, copyFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import React, { createElement } from 'react';

globalThis.React = React;
import { renderToStaticMarkup } from 'react-dom/server';
import { chromium, devices } from 'playwright';
import sidebarModule from '../components/layouts/sidebar.tsx';
import loadsShellModule from '../components/loads/loads-shell.tsx';
import loadsFilterModalModule from '../components/loads/loads-filter-modal.tsx';
import loadsVisualPreviewModule from '../components/loads/loads-visual-dispatch-preview.tsx';

const Sidebar = sidebarModule.default ?? sidebarModule;
const LoadsShell = loadsShellModule.LoadsShell ?? loadsShellModule.default;
const LoadsFilterModal = loadsFilterModalModule.LoadsFilterModal ?? loadsFilterModalModule.default;
const LoadsVisualDispatchPreview = loadsVisualPreviewModule.LoadsVisualDispatchPreview ?? loadsVisualPreviewModule.default;
import { DEFAULT_LOADS_APPLIED_FILTERS } from '../lib/loads/filters.ts';
import { defaultLoadsColumnVisibility } from '../lib/loads/column-visibility.ts';
import store from '../store/index.tsx';
import { Provider } from 'react-redux';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime.js';
import { PathnameContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime.js';

const reduxStore = 'getState' in store ? store : store.default;
const router = { back() {}, forward() {}, refresh() {}, push() {}, replace() {}, prefetch() {} };

const owner = {
    name: 'Ada Owner',
    email: 'ada@tevu.app',
    role: 'tenant_owner',
    roleLabel: 'BCO Tenant Owner',
    avatarUrl: null,
};

const filterApplied = { ...DEFAULT_LOADS_APPLIED_FILTERS, datePreset: 'custom', customFrom: '2026-12-07', customTo: '2026-12-18' };

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = '/opt/cursor/artifacts/loads-slice1-screens';
const storeDir = '/cursor/stores/self/artifacts/loads-slice1-screens';
mkdirSync(outDir, { recursive: true });
mkdirSync(storeDir, { recursive: true });

const prSnapshotNames = [
    'loads-desktop-1440-sidebar-open',
    'loads-ipad-landscape-1024-sidebar-open',
    'loads-ipad-landscape-1024-sidebar-closed',
    'loads-ipad-portrait-768-sidebar-open',
    'loads-ipad-portrait-768-sidebar-closed',
    'loads-iphone-portrait-390-sidebar-closed',
    'loads-filter-desktop-1440-sidebar-open',
    'loads-filter-iphone-landscape-844-sidebar-closed',
];

const cssDir = path.join(root, '.next/static/css');
const cssFiles = readdirSync(cssDir).filter((name) => name.endsWith('.css'));
const cssInline = cssFiles.map((name) => readFileSync(path.join(cssDir, name), 'utf8')).join('\n');

function wrap(pathname, node) {
    return createElement(
        PathnameContext.Provider,
        { value: pathname },
        createElement(AppRouterContext.Provider, { value: router }, createElement(Provider, { store: reduxStore }, node)),
    );
}

const sidebarHtml = renderToStaticMarkup(wrap('/loads', createElement(Sidebar, { account: owner })));

const filterOverlayHtml = renderToStaticMarkup(
    wrap(
        '/loads',
        createElement(LoadsFilterModal, {
            open: true,
            forceVisible: true,
            applied: filterApplied,
            onClose: () => {},
            onApply: () => {},
            role: 'tenant_owner',
            columnVisibility: defaultLoadsColumnVisibility(),
            onColumnVisibilityChange: () => {},
            onResetTableColumns: () => {},
        }),
    ),
);

function layoutBucketForWidth(width) {
    return width >= 1200 ? 'desktop' : 'tablet';
}

/** Approximate inner table scroll width for SSR/Playwright (sidebar + page padding). */
function estimateLoadsTableContainerWidth(width, sidebarOpen) {
    const lg = width >= 1024;
    const sidebar = sidebarOpen ? (lg ? 260 : 260) : lg ? 72 : 0;
    const outerPad = width >= 1280 ? 48 : width >= 640 ? 32 : 24;
    const panelPad = 40;
    const content = width - sidebar - outerPad * 2;
    let inner = Math.max(320, Math.round(content - panelPad * 2 - 16));
    if (width === 1024 && sidebarOpen) {
        inner -= 42;
    }
    if (width <= 768) {
        inner -= 22;
    }
    return inner;
}

function renderLoadsMainHtml(fixture) {
    const layoutBucket = layoutBucketForWidth(fixture.width);
    return renderToStaticMarkup(
        wrap(
            '/loads',
            createElement(LoadsShell, {
                role: 'tenant_owner',
                children: createElement(LoadsVisualDispatchPreview, {
                    ssrLayoutBucket: layoutBucket,
                    ssrTableContainerWidth: estimateLoadsTableContainerWidth(fixture.width, fixture.sidebarOpen),
                }),
            }),
        ),
    );
}

/** Mirrors App.tsx + theme vertical sidebar rules (toggle-sidebar on mobile open, hide-left-nav on desktop collapsed). */
function shellClass(width, sidebarOpen) {
    const parts = ['vertical'];
    const lg = width >= 1024;
    if (sidebarOpen) {
        if (!lg) {
            parts.push('toggle-sidebar');
        }
    } else if (lg) {
        parts.push('hide-left-nav');
    }
    return parts.join(' ');
}

function page({ width, sidebarOpen, withFilter, loadsHtml }) {
    const shell = shellClass(width, sidebarOpen);
    const filterBlock = withFilter ? filterOverlayHtml : '';
    return `<!DOCTYPE html>
<html lang="en" dir="ltr">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <style>${cssInline}</style>
</head>
<body class="bg-[#fafafa] text-black">
  <div class="main-section ${shell} relative w-full max-w-full overflow-x-clip font-nunito text-sm font-normal antialiased">
    <div class="main-container min-h-screen w-full min-w-0 max-w-full overflow-x-clip">
      ${sidebarHtml}
      <div class="main-content flex min-h-screen min-w-0 max-w-full flex-col">
        <header class="sticky top-0 z-40 h-16 shrink-0 border-b border-[#ebedf2] bg-white"></header>
        <div class="min-w-0 max-w-full px-3 pb-5 pt-5 sm:px-4 sm:pb-6 sm:pt-6 xl:p-6">${loadsHtml}</div>
      </div>
    </div>
  </div>
  ${filterBlock}
</body>
</html>`;
}

const viewports = [
    { slug: 'desktop-1440', width: 1440, height: 900 },
    { slug: 'ipad-portrait-768', width: 768, height: 1024, device: devices['iPad Mini'] },
    { slug: 'ipad-landscape-1024', width: 1024, height: 768, device: devices['iPad Mini'] },
    { slug: 'iphone-portrait-390', width: 390, height: 844, device: devices['iPhone 13'] },
    { slug: 'iphone-landscape-844', width: 844, height: 390, device: devices['iPhone 13'] },
];

const fixtures = [];
for (const vp of viewports) {
    for (const sidebar of ['sidebar-open', 'sidebar-closed']) {
        const sidebarOpen = sidebar === 'sidebar-open';
        fixtures.push({
            name: `loads-${vp.slug}-${sidebar}`,
            width: vp.width,
            height: vp.height,
            device: vp.device,
            withFilter: false,
            sidebarOpen,
        });
    }
}

const filterExtra = [
    { slug: 'desktop-1440', width: 1440, height: 900, sidebarOpen: true },
    { slug: 'desktop-1440', width: 1440, height: 900, sidebarOpen: false },
    { slug: 'ipad-portrait-768', width: 768, height: 1024, device: devices['iPad Mini'], sidebarOpen: true },
    { slug: 'iphone-portrait-390', width: 390, height: 844, device: devices['iPhone 13'], sidebarOpen: true },
    { slug: 'iphone-portrait-390', width: 390, height: 844, device: devices['iPhone 13'], sidebarOpen: false },
    { slug: 'iphone-landscape-844', width: 844, height: 390, device: devices['iPhone 13'], sidebarOpen: true },
    { slug: 'iphone-landscape-844', width: 844, height: 390, device: devices['iPhone 13'], sidebarOpen: false },
];

for (const row of filterExtra) {
    fixtures.push({
        name: `loads-filter-${row.slug}-${row.sidebarOpen ? 'sidebar-open' : 'sidebar-closed'}`,
        width: row.width,
        height: row.height,
        device: row.device,
        withFilter: true,
        sidebarOpen: row.sidebarOpen,
    });
}

async function assertNoOrphanCityStateWrap(pageRef, fixtureName) {
    const bad = await pageRef.evaluate(() => {
        const problems = [];
        for (const el of document.querySelectorAll('[data-loads-city-state]')) {
            const style = getComputedStyle(el);
            if (style.display === 'none' || style.visibility === 'hidden') {
                continue;
            }
            const rect = el.getBoundingClientRect();
            if (rect.width === 0 || rect.height === 0) {
                continue;
            }
            const lineHeight = parseFloat(style.lineHeight) || 18;
            if (el.scrollHeight > lineHeight * 1.75 || el.getClientRects().length > 1) {
                problems.push(el.textContent?.trim() ?? '');
            }
        }
        return problems;
    });
    if (bad.length > 0) {
        throw new Error(`City/state segment wrapped on ${fixtureName}: ${JSON.stringify(bad)}`);
    }
}

async function assertLoadsRpmFullyVisible(pageRef, fixture) {
    if (!fixture.name.includes('ipad-landscape-1024') && !fixture.name.includes('ipad-portrait-768')) {
        return;
    }
    if (fixture.withFilter) {
        return;
    }
    const fixtureName = fixture.name;
    const clipped = await pageRef.evaluate(() => {
        const table = document.querySelector('.loads-dispatch-datatable table');
        const container = document.querySelector('.loads-dispatch-datatable');
        if (!table || !container) {
            return ['missing-table'];
        }
        const containerRect = container.getBoundingClientRect();
        const scrollOverflow = container.scrollWidth - container.clientWidth;
        if (scrollOverflow > 14) {
            return [`container-scroll:${scrollOverflow}px`];
        }
        const rpmHeader = Array.from(table.querySelectorAll('th')).find((th) => th.textContent?.includes('RPM'));
        const rpmCell = table.querySelector('td:last-child span');
        const problems = [];
        if (rpmHeader && !rpmHeader.textContent?.includes('RPM')) {
            problems.push('rpm-header-missing');
        }
        const value = rpmCell?.textContent?.trim() ?? '';
        if (!/^\$\d+\.\d{2}$/.test(value)) {
            problems.push(`rpm-value-incomplete:${value}`);
        }
        const rpmRect = rpmCell?.getBoundingClientRect();
        if (rpmRect && rpmRect.right > containerRect.right + 4) {
            problems.push('rpm-value-clipped');
        }
        return problems;
    });
    if (clipped.length > 0) {
        throw new Error(`RPM not fully visible on ${fixtureName}: ${JSON.stringify(clipped)}`);
    }
}

async function assertNoHorizontalOverflow(pageRef, fixtureName) {
    const overflow = await pageRef.evaluate(() => {
        const doc = document.documentElement;
        const body = document.body;
        const shell = document.querySelector('.main-section');
        const toolbar = document.querySelector('.loads-toolbar');
        const regions = [
            { name: 'document', w: doc.scrollWidth, client: doc.clientWidth },
            { name: 'body', w: body.scrollWidth, client: body.clientWidth },
        ];
        if (shell) {
            regions.push({ name: 'main-section', w: shell.scrollWidth, client: shell.clientWidth });
        }
        if (toolbar) {
            regions.push({ name: 'loads-toolbar', w: toolbar.scrollWidth, client: toolbar.clientWidth });
        }
        const bad = regions.filter((r) => r.w > r.client + 1);
        return bad;
    });
    if (overflow.length > 0) {
        throw new Error(`Horizontal overflow on ${fixtureName}: ${JSON.stringify(overflow)}`);
    }
}

const browser = await chromium.launch();
const failures = [];

for (const fixture of fixtures) {
    const html = page({
        width: fixture.width,
        sidebarOpen: fixture.sidebarOpen,
        withFilter: fixture.withFilter,
        loadsHtml: renderLoadsMainHtml(fixture),
    });
    const htmlPath = path.join(outDir, `${fixture.name}.html`);
    writeFileSync(htmlPath, html);
    const context = await browser.newContext({
        ...(fixture.device ? { ...fixture.device, viewport: { width: fixture.width, height: fixture.height } } : { viewport: { width: fixture.width, height: fixture.height } }),
        deviceScaleFactor: 2,
    });
    const pageRef = await context.newPage();
    try {
        await pageRef.goto(`file://${htmlPath}`, { waitUntil: 'load' });
        await pageRef.waitForTimeout(600);
        if (fixture.withFilter) {
            await pageRef.waitForSelector('[aria-label="Filters"]', { state: 'visible', timeout: 8000 });
        } else {
            await pageRef.waitForSelector('[data-loads-city-state]', { state: 'attached', timeout: 8000 });
        }
        await assertNoOrphanCityStateWrap(pageRef, fixture.name);
        await assertLoadsRpmFullyVisible(pageRef, fixture);
        await assertNoHorizontalOverflow(pageRef, fixture.name);
        const pngPath = path.join(outDir, `${fixture.name}.png`);
        await pageRef.screenshot({ path: pngPath, fullPage: false });
        if (!existsSync(pngPath)) {
            throw new Error(`Missing screenshot ${pngPath}`);
        }
    } catch (error) {
        failures.push({ fixture: fixture.name, error: error instanceof Error ? error.message : String(error) });
    } finally {
        await context.close();
    }
}

await browser.close();

if (failures.length > 0) {
    console.error('Visual capture failures:', failures);
    process.exit(1);
}

for (const name of prSnapshotNames) {
    const src = path.join(outDir, `${name}.png`);
    const dest = path.join(storeDir, `${name}.png`);
    copyFileSync(src, dest);
}

console.log(`Wrote ${fixtures.length} screenshots to ${outDir}`);
console.log(`Copied ${prSnapshotNames.length} PR snapshots to ${storeDir}`);