import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import React, { createElement } from 'react';

globalThis.React = React;
import { renderToStaticMarkup } from 'react-dom/server';
import { chromium, devices } from 'playwright';
import sidebarModule from '../components/layouts/sidebar.tsx';
import headerModule from '../components/layouts/header.tsx';
import store from '../store/index.tsx';
import { Provider } from 'react-redux';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime.js';
import { PathnameContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime.js';

const Sidebar = sidebarModule.default ?? sidebarModule;
const Header = headerModule.default ?? headerModule;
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
const outDir = '/opt/cursor/artifacts/sidebar-collapse-screens';
const storeDir = '/cursor/stores/self/artifacts/sidebar-collapse-screens';
mkdirSync(outDir, { recursive: true });
mkdirSync(storeDir, { recursive: true });

const snapshotNames = [
    'sidebar-desktop-1440-expanded',
    'sidebar-desktop-1440-slim',
    'sidebar-ipad-landscape-1024-expanded',
    'sidebar-ipad-landscape-1024-slim',
    'sidebar-ipad-portrait-768-expanded',
    'sidebar-ipad-portrait-768-slim',
    'sidebar-iphone-390-closed',
    'sidebar-iphone-390-overlay-open',
];

const cssDir = path.join(root, '.next/static/css');
const cssInline = existsSync(cssDir)
    ? readdirSync(cssDir)
          .filter((name) => name.endsWith('.css'))
          .map((name) => readFileSync(path.join(cssDir, name), 'utf8'))
          .join('\n')
    : '';

function wrap(pathname, node) {
    return createElement(
        PathnameContext.Provider,
        { value: pathname },
        createElement(AppRouterContext.Provider, { value: router }, createElement(Provider, { store: reduxStore }, node)),
    );
}

const sidebarHtml = renderToStaticMarkup(wrap('/', createElement(Sidebar, { account: owner })));
const headerHtml = renderToStaticMarkup(wrap('/', createElement(Header, { account: owner, userId: 'user-1' })));

function shellClass(expanded) {
    return `collapsible-vertical${expanded ? ' toggle-sidebar' : ''}`;
}

function page({ width, expanded }) {
    return `<!DOCTYPE html>
<html lang="en" dir="ltr">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <style>${cssInline}</style>
</head>
<body class="bg-[#fafafa] text-black">
  <div class="main-section ${shellClass(expanded)} relative w-full max-w-full overflow-x-clip font-nunito text-sm antialiased">
    <div class="navbar-sticky main-container min-h-screen w-full min-w-0 max-w-full overflow-x-clip">
      ${sidebarHtml}
      <div class="main-content flex min-h-screen min-w-0 max-w-full flex-col">
        ${headerHtml}
        <motion-div class="min-w-0 max-w-full flex-1 p-6">
          <motion-div class="panel">
            <h1 class="text-xl font-bold">Dashboard</h1>
            <p class="mt-2 text-white-dark">Fleet overview loads from Supabase when signed in.</p>
          </motion-div>
        </motion-div>
      </div>
    </div>
  </div>
</body>
</html>`.replaceAll('motion-div', 'div');
}

const fixtures = [
    { name: 'sidebar-desktop-1440-expanded', width: 1440, height: 900, expanded: true },
    { name: 'sidebar-desktop-1440-slim', width: 1440, height: 900, expanded: false },
    { name: 'sidebar-ipad-landscape-1024-expanded', width: 1024, height: 768, device: devices['iPad Mini'], expanded: true },
    { name: 'sidebar-ipad-landscape-1024-slim', width: 1024, height: 768, device: devices['iPad Mini'], expanded: false },
    { name: 'sidebar-ipad-portrait-768-expanded', width: 768, height: 1024, device: devices['iPad Mini'], expanded: true },
    { name: 'sidebar-ipad-portrait-768-slim', width: 768, height: 1024, device: devices['iPad Mini'], expanded: false },
    { name: 'sidebar-iphone-390-closed', width: 390, height: 844, device: devices['iPhone 13'], expanded: false },
    { name: 'sidebar-iphone-390-overlay-open', width: 390, height: 844, device: devices['iPhone 13'], expanded: true },
];

const browser = await chromium.launch();

for (const fixture of fixtures) {
    const htmlPath = path.join(outDir, `${fixture.name}.html`);
    writeFileSync(htmlPath, page(fixture));
    const context = await browser.newContext({
        ...(fixture.device ? { ...fixture.device, viewport: { width: fixture.width, height: fixture.height } } : { viewport: { width: fixture.width, height: fixture.height } }),
        deviceScaleFactor: 2,
    });
    const pageRef = await context.newPage();
    await pageRef.goto(`file://${htmlPath}`, { waitUntil: 'load' });
    await pageRef.waitForTimeout(400);
    if (fixture.name === 'sidebar-iphone-390-overlay-open') {
        await pageRef.evaluate(() => {
            const backdrop = document.createElement('div');
            backdrop.className = 'fixed inset-0 z-50 bg-[black]/60 lg:hidden';
            document.body.appendChild(backdrop);
        });
    }
    const pngPath = path.join(outDir, `${fixture.name}.png`);
    await pageRef.screenshot({ path: pngPath, fullPage: false });
    await context.close();
}

await browser.close();

for (const name of snapshotNames) {
    const src = path.join(outDir, `${name}.png`);
    const dest = path.join(storeDir, `${name}.png`);
    if (existsSync(src)) {
        copyFileSync(src, dest);
    }
}

console.log(`Wrote ${fixtures.length} sidebar collapse screenshots to ${outDir}`);
console.log(`Copied snapshots to ${storeDir}`);