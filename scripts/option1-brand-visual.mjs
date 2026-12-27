import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import React, { createElement } from 'react';

globalThis.React = React;
import { renderToStaticMarkup } from 'react-dom/server';
import { chromium, devices } from 'playwright';
import sidebarModule from '../components/layouts/sidebar.tsx';
import headerModule from '../components/layouts/header.tsx';
import { TevuLoader } from '../components/elements/tevu-loader.tsx';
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
const outDir = '/opt/cursor/artifacts/option1-brand-visual';
mkdirSync(outDir, { recursive: true });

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
const loaderLight = renderToStaticMarkup(createElement(TevuLoader, { fullscreen: true, centered: false, label: 'Loading' }));

function shellPage({ dark = false }) {
    return `<!DOCTYPE html>
<html lang="en"${dark ? ' class="dark"' : ''}>
<head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" /><style>${cssInline}</style></head>
<body class="${dark ? 'dark bg-[#001C56]' : 'bg-white'} text-black dark:text-white">
  <div class="main-section collapsible-vertical toggle-sidebar relative w-full overflow-x-clip font-nunito text-sm antialiased">
    <div class="navbar-sticky main-container min-h-screen w-full">
      ${sidebarHtml}
      <div class="main-content flex min-h-screen flex-col">${headerHtml}<motion-div class="flex-1 p-6"><motion-div class="panel"><h1 class="text-xl font-bold">Fleet</h1></motion-div></motion-div>
      </div>
    </div>
  </div>
</body></html>`.replaceAll('motion-div', 'div');
}

function loaderPage(dark) {
    return `<!DOCTYPE html>
<html lang="en"${dark ? ' class="dark"' : ''}>
<head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" /><style>${cssInline}</style></head>
<body>${loaderLight}</body></html>`;
}

const shots = [
    { file: 'auth-login-desktop-1440.png', width: 1440, height: 900, url: 'http://127.0.0.1:3000/auth/login' },
    { file: 'auth-login-ipad-portrait-768.png', width: 768, height: 1024, device: devices['iPad Mini'], url: 'http://127.0.0.1:3000/auth/login' },
    { file: 'auth-login-iphone-390.png', width: 390, height: 844, device: devices['iPhone 13'], url: 'http://127.0.0.1:3000/auth/login' },
    { file: 'tevu-loader-light-desktop-1440.png', width: 1440, height: 900, html: loaderPage(false) },
    { file: 'tevu-loader-dark-desktop-1440.png', width: 1440, height: 900, html: loaderPage(true) },
    { file: 'app-shell-light-desktop-1440.png', width: 1440, height: 900, html: shellPage({ dark: false }) },
    { file: 'app-shell-dark-desktop-1440.png', width: 1440, height: 900, html: shellPage({ dark: true }) },
    { file: 'app-shell-ipad-landscape-1024.png', width: 1024, height: 768, device: devices['iPad Mini'], html: shellPage({ dark: false }) },
    { file: 'app-shell-ipad-portrait-768.png', width: 768, height: 1024, device: devices['iPad Mini'], html: shellPage({ dark: false }) },
    { file: 'app-shell-iphone-390.png', width: 390, height: 844, device: devices['iPhone 13'], html: shellPage({ dark: false }) },
];

const browser = await chromium.launch();
try {
    for (const shot of shots) {
        const context = await browser.newContext({
            viewport: shot.device ? undefined : { width: shot.width, height: shot.height },
            ...(shot.device ? shot.device : {}),
        });
        const page = await context.newPage();
        if (shot.url) {
            await page.goto(shot.url, { waitUntil: 'networkidle', timeout: 120_000 });
        } else {
            await page.setContent(shot.html, { waitUntil: 'networkidle' });
            if (shot.file.includes('loader')) {
                await page.waitForTimeout(900);
            }
        }
        await page.screenshot({ path: path.join(outDir, shot.file), fullPage: false });
        await context.close();
        console.log('saved', shot.file);
    }
} finally {
    await browser.close();
}