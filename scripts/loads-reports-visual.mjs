import { writeFileSync, mkdirSync, readdirSync, readFileSync, existsSync, copyFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import React, { createElement } from 'react';

globalThis.React = React;
import { renderToStaticMarkup } from 'react-dom/server';
import { chromium, devices } from 'playwright';
import sidebarModule from '../components/layouts/sidebar.tsx';
import reportsPreviewModule from '../components/loads/loads-visual-reports-preview.tsx';
import store from '../store/index.tsx';
import { Provider } from 'react-redux';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime.js';
import { PathnameContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime.js';

const Sidebar = sidebarModule.default ?? sidebarModule;
const LoadsVisualReportsPreview = reportsPreviewModule.LoadsVisualReportsPreview ?? reportsPreviewModule.default;
const reduxStore = 'getState' in store ? store : store.default;
const router = { back() {}, forward() {}, refresh() {}, push() {}, replace() {}, prefetch() {} };

const owner = {
    name: 'Ada Owner',
    email: 'ada@tevu.app',
    role: 'tenant_owner',
    roleLabel: 'BCO Tenant Owner',
    avatarUrl: null,
};

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = '/opt/cursor/artifacts/loads-reports-screens';
const storeDir = '/cursor/stores/self/artifacts/loads-reports-screens';
mkdirSync(outDir, { recursive: true });
mkdirSync(storeDir, { recursive: true });

const cssDir = path.join(root, '.next/static/css');
const cssFiles = readdirSync(cssDir).filter((name) => name.endsWith('.css'));
if (cssFiles.length === 0) {
    throw new Error('Run npm run build before capturing Reports screens.');
}
const cssInline = cssFiles.map((name) => readFileSync(path.join(cssDir, name), 'utf8')).join('\n');

function wrap(node) {
    return createElement(
        PathnameContext.Provider,
        { value: '/loads/reports' },
        createElement(AppRouterContext.Provider, { value: router }, createElement(Provider, { store: reduxStore }, node)),
    );
}

const sidebarHtml = renderToStaticMarkup(wrap(createElement(Sidebar, { account: owner })));
const reportsHtml = renderToStaticMarkup(wrap(createElement(LoadsVisualReportsPreview)));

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

function page({ width, sidebarOpen }) {
    const shell = shellClass(width, sidebarOpen);
    return `<!DOCTYPE html>
<html lang="en" dir="ltr">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <style>${cssInline}
    .datatables .mantine-datatable-footer td { background:#f6f8fa; font-weight:700; }
    .reports-profit-table.loads-dispatch-datatable table.mantine-datatable-table {
      width: 100%;
      min-width: 100%;
      table-layout: fixed;
    }
    .reports-profit-table th, .reports-profit-table td { overflow: hidden; }
  </style>
</head>
<body class="bg-[#fafafa] text-black">
  <div class="main-section ${shell} relative w-full max-w-full overflow-x-clip font-nunito text-sm font-normal antialiased">
    <div class="main-container min-h-screen w-full min-w-0 max-w-full overflow-x-clip">
      ${sidebarHtml}
      <div class="main-content flex min-h-screen min-w-0 max-w-full flex-col">
        <header class="sticky top-0 z-40 h-16 shrink-0 border-b border-[#ebedf2] bg-white"></header>
        <div class="min-w-0 max-w-full px-3 pb-5 pt-5 sm:px-4 sm:pb-6 sm:pt-6 xl:p-6">${reportsHtml}</div>
      </div>
    </div>
  </div>
</body>
</html>`;
}

const fixtures = [
    { name: 'reports-desktop-1440-sidebar-open', width: 1440, height: 900, sidebarOpen: true, expect: 'table' },
    { name: 'reports-ipad-portrait-768-sidebar-open', width: 768, height: 1024, device: devices['iPad Mini'], sidebarOpen: true, expect: 'table' },
    { name: 'reports-ipad-portrait-768-sidebar-closed', width: 768, height: 1024, device: devices['iPad Mini'], sidebarOpen: false, expect: 'table' },
    { name: 'reports-ipad-landscape-1024-sidebar-open', width: 1024, height: 768, device: devices['iPad Mini'], sidebarOpen: true, expect: 'table' },
    { name: 'reports-ipad-landscape-1024-sidebar-closed', width: 1024, height: 768, device: devices['iPad Mini'], sidebarOpen: false, expect: 'table' },
    { name: 'reports-iphone-portrait-390', width: 390, height: 844, device: devices['iPhone 13'], sidebarOpen: false, expect: 'cards' },
    { name: 'reports-iphone-landscape-844', width: 844, height: 390, device: devices['iPhone 13'], sidebarOpen: false, expect: 'cards' },
];

const prSnapshotNames = [
    'reports-desktop-1440-sidebar-open',
    'reports-ipad-portrait-768-sidebar-open',
    'reports-ipad-landscape-1024-sidebar-closed',
    'reports-iphone-portrait-390',
];

async function assertReportsLayout(pageRef, fixture) {
    const problems = await pageRef.evaluate((expect) => {
        const out = [];
        const heading = document.querySelector('h1');
        if (heading?.textContent?.trim() !== 'Reports') {
            out.push(`heading:${heading?.textContent}`);
        }
        const selected = document.querySelector('[role="tab"][aria-selected="true"]');
        if (!selected?.textContent?.includes('Reports')) {
            out.push(`active-tab:${selected?.textContent}`);
        }
        const table = document.querySelector('.reports-profit-table');
        const cards = document.querySelector('.reports-profit-cards');
        const tableShown = table && getComputedStyle(table).display !== 'none';
        const cardsShown = cards && getComputedStyle(cards).display !== 'none';
        if (expect === 'table' && !tableShown) {
            out.push('expected-table');
        }
        if (expect === 'cards' && !cardsShown) {
            out.push('expected-cards');
        }
        if (expect === 'table' && cardsShown) {
            out.push('cards-visible-on-table-viewport');
        }
        if (expect === 'cards' && tableShown) {
            out.push('table-visible-on-phone');
        }
        const labels = Array.from(document.querySelectorAll('article p')).map((el) => el.textContent?.trim());
        for (const label of ['Gross', 'Loaded Miles', 'Deadhead Miles', 'Rate per Mile']) {
            if (!labels.includes(label)) {
                out.push(`missing-kpi:${label}`);
            }
        }
        const doc = document.documentElement;
        if (doc.scrollWidth > doc.clientWidth + 1) {
            out.push(`overflow:${doc.scrollWidth - doc.clientWidth}`);
        }
        return out;
    }, fixture.expect);
    if (problems.length > 0) {
        throw new Error(`${fixture.name}: ${JSON.stringify(problems)}`);
    }
}

const browser = await chromium.launch();
const failures = [];

for (const fixture of fixtures) {
    const html = page({ width: fixture.width, sidebarOpen: fixture.sidebarOpen });
    const htmlPath = path.join(outDir, `${fixture.name}.html`);
    writeFileSync(htmlPath, html);
    const context = await browser.newContext({
        ...(fixture.device ? { ...fixture.device, viewport: { width: fixture.width, height: fixture.height } } : { viewport: { width: fixture.width, height: fixture.height } }),
        deviceScaleFactor: 2,
        hasTouch: Boolean(fixture.device),
    });
    const pageRef = await context.newPage();
    try {
        await pageRef.goto(`file://${htmlPath}`, { waitUntil: 'load' });
        await pageRef.waitForSelector('[data-reports-preview]', { timeout: 8000 });
        await pageRef.waitForTimeout(400);
        await assertReportsLayout(pageRef, fixture);
        const pngPath = path.join(outDir, `${fixture.name}.png`);
        await pageRef.screenshot({ path: pngPath, fullPage: true });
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
    copyFileSync(path.join(outDir, `${name}.png`), path.join(storeDir, `${name}.png`));
}

console.log(`Wrote ${fixtures.length} screenshots to ${outDir}`);
