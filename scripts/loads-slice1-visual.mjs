import { writeFileSync, mkdirSync, readdirSync, readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import React, { createElement } from 'react';

globalThis.React = React;
import { renderToStaticMarkup } from 'react-dom/server';
import { chromium, devices } from 'playwright';
import sidebarModule from '../components/layouts/sidebar.tsx';
import loadsShellModule from '../components/loads/loads-shell.tsx';
import loadsToolbarModule from '../components/loads/loads-toolbar.tsx';
import loadsFilterModalModule from '../components/loads/loads-filter-modal.tsx';

const Sidebar = sidebarModule.default ?? sidebarModule;
const LoadsShell = loadsShellModule.LoadsShell ?? loadsShellModule.default;
const LoadsToolbar = loadsToolbarModule.LoadsToolbar ?? loadsToolbarModule.default;
const LoadsFilterModal = loadsFilterModalModule.LoadsFilterModal ?? loadsFilterModalModule.default;
import { DEFAULT_LOADS_APPLIED_FILTERS } from '../lib/loads/filters.ts';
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

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = '/opt/cursor/artifacts/loads-slice1-screens';
mkdirSync(outDir, { recursive: true });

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

const loadsMainHtml = renderToStaticMarkup(
    wrap(
        '/loads',
        createElement(LoadsShell, {
            role: 'tenant_owner',
            children: createElement(
                'div',
                { className: 'panel min-h-[320px]' },
                createElement(LoadsToolbar, {
                    query: '',
                    onQueryChange: () => {},
                    filters: DEFAULT_LOADS_APPLIED_FILTERS,
                    onFiltersChange: () => {},
                    draftCount: 1,
                }),
                createElement('p', { className: 'text-sm text-white-dark' }, 'Dispatch table (sample rows omitted for fixture).'),
            ),
        }),
    ),
);

const filterModalHtml = renderToStaticMarkup(
    wrap(
        '/loads',
        createElement(LoadsFilterModal, {
            open: true,
            applied: { ...DEFAULT_LOADS_APPLIED_FILTERS, datePreset: 'custom', customFrom: '2026-12-07', customTo: '2026-12-18' },
            onClose: () => {},
            onApply: () => {},
        }),
    ),
);

function page(bodyMain, extra = '') {
    return `<!DOCTYPE html>
<html lang="en" dir="ltr">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <style>${cssInline}</style>
</head>
<body class="vertical overflow-x-clip bg-[#fafafa] text-black">
  <div class="main-container min-h-screen w-full min-w-0 max-w-full overflow-x-clip">
    ${sidebarHtml}
    <div class="main-content flex min-h-screen min-w-0 max-w-full flex-col transition-all duration-300 lg:ltr:ml-[260px]">
      <header class="sticky top-0 z-40 h-16 shrink-0 border-b border-[#ebedf2] bg-white"></header>
      <div class="min-w-0 max-w-full p-6">${bodyMain}</div>
    </div>
  </div>
  ${extra}
</body>
</html>`;
}

const fixtures = [
    { name: 'loads-desktop-1440', width: 1440, height: 900, html: page(loadsMainHtml) },
    { name: 'loads-mobile-390', width: 390, height: 844, html: page(loadsMainHtml), device: devices['iPhone 13'] },
    { name: 'loads-filter-desktop-1440', width: 1440, height: 900, html: page(loadsMainHtml, filterModalHtml) },
    { name: 'loads-filter-mobile-390', width: 390, height: 844, html: page(loadsMainHtml, filterModalHtml), device: devices['iPhone 13'] },
];

const browser = await chromium.launch();
for (const fixture of fixtures) {
    const htmlPath = path.join(outDir, `${fixture.name}.html`);
    writeFileSync(htmlPath, fixture.html);
    const context = await browser.newContext({
        ...(fixture.device ? { ...fixture.device, viewport: { width: fixture.width, height: fixture.height } } : { viewport: { width: fixture.width, height: fixture.height } }),
        deviceScaleFactor: 2,
    });
    const pageRef = await context.newPage();
    await pageRef.goto(`file://${htmlPath}`, { waitUntil: 'load' });
    await pageRef.waitForTimeout(500);
    const pngPath = path.join(outDir, `${fixture.name}.png`);
    await pageRef.screenshot({ path: pngPath, fullPage: false });
    await context.close();
    if (!existsSync(pngPath)) {
        throw new Error(`Missing screenshot ${pngPath}`);
    }
}
await browser.close();
console.log(`Wrote screenshots to ${outDir}`);