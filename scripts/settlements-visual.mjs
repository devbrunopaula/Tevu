import { mkdirSync, readdirSync, readFileSync, writeFileSync, copyFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import React, { createElement } from 'react';

globalThis.React = React;
import { renderToStaticMarkup } from 'react-dom/server';
import { chromium } from 'playwright';
import sidebarModule from '../components/layouts/sidebar.tsx';
import previewModule from '../components/settlements/settlements-visual-preview.tsx';
import store from '../store/index.tsx';
import { Provider } from 'react-redux';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime.js';
import { PathnameContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime.js';

const Sidebar = sidebarModule.default ?? sidebarModule;
const SettlementsVisualPreview = previewModule.SettlementsVisualPreview ?? previewModule.default;
const reduxStore = 'getState' in store ? store : store.default;
const router = { back() {}, forward() {}, refresh() {}, push() {}, replace() {}, prefetch() {} };

const owner = {
    name: 'Ada Owner',
    email: 'ada@tevu.app',
    role: 'tenant_owner',
    roleLabel: 'Tenant Owner',
    avatarUrl: null,
};

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = '/opt/cursor/artifacts';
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

function shellClass(width) {
    return width >= 768 ? 'collapsible-vertical toggle-sidebar' : 'collapsible-vertical';
}

function page(pathname, screen, width) {
    const sidebarHtml = renderToStaticMarkup(wrap(pathname, createElement(Sidebar, { account: owner })));
    const mainHtml = renderToStaticMarkup(wrap(pathname, createElement(SettlementsVisualPreview, { screen })));
    return `<!DOCTYPE html>
<html lang="en" dir="ltr" class="dark">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <style>${cssInline}</style>
</head>
<body class="dark bg-[#060818] text-white-dark">
  <div class="main-section ${shellClass(width)} relative w-full max-w-full overflow-x-clip font-nunito text-sm font-normal antialiased">
    <div class="main-container min-h-screen w-full min-w-0 max-w-full overflow-x-clip">
      ${sidebarHtml}
      <div class="main-content flex min-h-screen min-w-0 max-w-full flex-col">
        <header class="sticky top-0 z-40 h-16 shrink-0 border-b border-[#191e3a] bg-[#0e1726]"></header>
        <div class="min-w-0 max-w-full px-3 pb-5 pt-5 sm:px-4 sm:pb-6 sm:pt-6 xl:p-6">${mainHtml}</div>
      </div>
    </div>
  </div>
</body>
</html>`;
}

const shots = [
    { name: 'settlements-desktop-1440', width: 1440, height: 900, path: '/settlements', screen: 'statements' },
    { name: 'settlements-ipad-1180', width: 1180, height: 820, path: '/settlements', screen: 'statements' },
    { name: 'settlements-mobile-390', width: 390, height: 844, path: '/settlements', screen: 'statements' },
    { name: 'settlements-new-desktop-1440', width: 1440, height: 900, path: '/settlements/new', screen: 'new' },
    { name: 'settlements-new-ipad-1180', width: 1180, height: 820, path: '/settlements/new', screen: 'new' },
    { name: 'settlements-new-mobile-390', width: 390, height: 844, path: '/settlements/new', screen: 'new' },
];

const browser = await chromium.launch();
const problems = [];
try {
    for (const shot of shots) {
        const context = await browser.newContext({ viewport: { width: shot.width, height: shot.height }, colorScheme: 'dark' });
        const tab = await context.newPage();
        const htmlPath = path.join(root, `.tmp/${shot.name}.html`);
        mkdirSync(path.dirname(htmlPath), { recursive: true });
        writeFileSync(htmlPath, page(shot.path, shot.screen, shot.width));
        await tab.goto(`file://${htmlPath}`);
        const overflow = await tab.evaluate(() => {
            const doc = document.documentElement;
            const body = document.body;
            const shell = document.querySelector('.main-section');
            const regions = [
                { name: 'document', w: doc.scrollWidth, client: doc.clientWidth },
                { name: 'body', w: body.scrollWidth, client: body.clientWidth },
            ];
            if (shell) {
                regions.push({ name: 'main-section', w: shell.scrollWidth, client: shell.clientWidth });
            }
            const clipped = Array.from(document.querySelectorAll('h1, .btn, .settlements-tabs, .settlements-kpi-card'))
                .map((node) => {
                    const rect = node.getBoundingClientRect();
                    return { text: (node.textContent || '').slice(0, 40), left: rect.left, right: rect.right };
                })
                .filter((row) => row.right > window.innerWidth + 2 || row.left < -2);
            return { regions: regions.filter((row) => row.w > row.client + 1), clipped };
        });
        if (overflow.regions.length > 0 || overflow.clipped.length > 0) {
            problems.push({ shot: shot.name, overflow });
        }
        const file = path.join(outDir, `${shot.name}.png`);
        await tab.screenshot({ path: file, fullPage: true });
        copyFileSync(file, path.join(outDir, `${shot.name}.png`));
        await context.close();
    }
} finally {
    await browser.close();
}

if (problems.length > 0) {
    console.error(JSON.stringify(problems, null, 2));
    process.exit(1);
}
console.log('settlements visual screenshots written');
