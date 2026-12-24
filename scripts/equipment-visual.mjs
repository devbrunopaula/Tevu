import { mkdirSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import React, { createElement } from 'react';

globalThis.React = React;
import { renderToStaticMarkup } from 'react-dom/server';
import { chromium } from 'playwright';
import sidebarModule from '../components/layouts/sidebar.tsx';
import previewModule from '../components/equipment/equipment-visual-preview.tsx';
import store from '../store/index.tsx';
import { Provider } from 'react-redux';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime.js';
import { PathnameContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime.js';

const Sidebar = sidebarModule.default ?? sidebarModule;
const EquipmentVisualPreview = previewModule.EquipmentVisualPreview ?? previewModule.default;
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

function page(width, dark) {
    const sidebarHtml = renderToStaticMarkup(wrap('/equipment', createElement(Sidebar, { account: owner })));
    const mainHtml = renderToStaticMarkup(wrap('/equipment', createElement(EquipmentVisualPreview)));
    return `<!DOCTYPE html>
<html lang="en" dir="ltr"${dark ? ' class="dark"' : ''}>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <style>${cssInline}</style>
</head>
<body class="${dark ? 'dark bg-[#060818] text-white-dark' : 'bg-[#fafafa] text-black'}">
  <div class="main-section ${shellClass(width)} relative w-full max-w-full overflow-x-clip font-nunito text-sm font-normal antialiased">
    <div class="main-container min-h-screen w-full min-w-0 max-w-full overflow-x-clip">
      ${sidebarHtml}
      <div class="main-content flex min-h-screen min-w-0 max-w-full flex-col">
        <header class="sticky top-0 z-40 h-16 shrink-0 border-b ${dark ? 'border-[#191e3a] bg-[#0e1726]' : 'border-[#e0e6ed] bg-white'}"></header>
        <div class="min-w-0 max-w-full px-3 pb-5 pt-5 sm:px-4 sm:pb-6 sm:pt-6 xl:p-6">${mainHtml}</div>
      </div>
    </div>
  </div>
</body>
</html>`;
}

const shots = [
    { name: 'equipment-desktop-light', width: 1440, height: 900, dark: false },
    { name: 'equipment-desktop-dark', width: 1440, height: 900, dark: true },
    { name: 'equipment-mobile-dark', width: 390, height: 844, dark: true },
];

const browser = await chromium.launch();
for (const shot of shots) {
    const context = await browser.newContext({ viewport: { width: shot.width, height: shot.height }, colorScheme: shot.dark ? 'dark' : 'light' });
    const tab = await context.newPage();
    await tab.setContent(page(shot.width, shot.dark), { waitUntil: 'load' });
    const layout = await tab.evaluate(() => {
        const sidebar = document.querySelector('.sidebar');
        const title = document.querySelector('h1');
        const clipped = Array.from(document.querySelectorAll('h1, .btn, [role="tab"]'))
            .map((node) => {
                const rect = node.getBoundingClientRect();
                return { text: (node.textContent || '').slice(0, 40), left: rect.left, right: rect.right, top: rect.top };
            })
            .filter((row) => row.right > window.innerWidth + 2 || row.left < -2);
        return {
            sidebarWidth: sidebar ? Math.round(sidebar.getBoundingClientRect().width) : 0,
            title: title?.textContent ?? '',
            overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
            clipped,
        };
    });
    if (layout.overflow || layout.clipped.length > 0 || !layout.title.includes('Equipment')) {
        console.error(JSON.stringify({ shot: shot.name, layout }, null, 2));
        process.exitCode = 1;
    } else {
        console.log(shot.name, layout);
    }
    await tab.screenshot({ path: path.join(outDir, `${shot.name}.png`), fullPage: false });
    await context.close();
}
await browser.close();
console.log('wrote equipment screenshots');
