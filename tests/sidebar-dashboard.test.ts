import assert from 'node:assert/strict';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { combineReducers, configureStore } from '@reduxjs/toolkit';
import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Provider } from 'react-redux';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime.js';
import { PathnameContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime.js';
import Sidebar from '../components/layouts/sidebar';
import Header from '../components/layouts/header';
import { setLocale } from '../i18n';
import type { AccountSummary } from '../lib/auth/access';
import { APP_VERSION_LABEL } from '../lib/app-version';
import store from '../store';
import themeConfigSlice, { toggleSidebar } from '../store/themeConfigSlice';

const root = process.cwd();
const caretPath = 'M19 9L12 15L5 9';
const removedLabels = ['Sales', 'Analytics', 'Finance', 'Crypto'];

const owner: AccountSummary = {
    name: 'Ada Owner',
    email: 'ada@tevu.app',
    role: 'tenant_owner',
    roleLabel: 'BCO Tenant Owner',
    avatarUrl: null,
};

const router = {
    back() {},
    forward() {},
    refresh() {},
    push() {},
    replace() {},
    prefetch() {},
};

function reduxStore() {
    return 'getState' in store ? store : (store as { default: typeof store }).default;
}

function renderAt(pathname: string, node: ReactNode, redux: ReturnType<typeof reduxStore> = reduxStore()) {
    return renderToStaticMarkup(
        createElement(
            PathnameContext.Provider,
            { value: pathname },
            createElement(AppRouterContext.Provider, { value: router as never }, createElement(Provider, { store: redux } as never, node)),
        ),
    );
}

function dashboardItem(html: string) {
    const start = html.indexOf('class="menu nav-item"');
    const end = html.indexOf('>Apps<');
    assert.ok(start > -1 && end > start, 'dashboard item sits above the Apps heading');
    return html.slice(start, end);
}

function linkFor(html: string, label: string) {
    const links = [...html.matchAll(/<a\b[^>]*>[\s\S]*?<\/a>/g)].map((match) => match[0]);
    const link = links.find((anchor) => anchor.includes(`>${label}<`));
    assert.ok(link, `missing link labeled ${label}`);
    return link;
}

test('Dashboard renders as a direct home link with no submenu and no caret', () => {
    setLocale('en');
    const html = renderAt('/', createElement(Sidebar, { account: owner }));
    const item = dashboardItem(html);
    const link = linkFor(item, 'Dashboard');

    assert.match(link, /href="\/"/);
    assert.match(link, /\bactive\b/);
    assert.match(html, /class="main-logo/);
    // Default menu is now collapsible-vertical, so the idle slim strip shows the Tevu T icon.
    assert.match(html, /data-tevu-t-mark/);
    assert.equal(item.includes('<button'), false);
    assert.equal(item.includes('sub-menu'), false);
    assert.equal(item.includes(caretPath), false);
    for (const label of removedLabels) {
        assert.equal(item.includes(label), false, label);
        assert.equal(item.includes(`/${label.toLowerCase()}`), false, label);
    }
    assert.equal(item.includes('href="/analytics"'), false);
    assert.equal(item.includes('href="/finance"'), false);
    assert.equal(item.includes('href="/crypto"'), false);

    assert.equal(item.includes('>Loads<'), false, 'Loads moves into the Apps section');
    assert.match(html, /data-app-version/);
    assert.match(html, new RegExp(APP_VERSION_LABEL.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));

    const dashboardAt = html.indexOf('>Dashboard<');
    const loadsAt = html.indexOf('>Loads<');
    const appsAt = html.indexOf('>Apps<');
    const userAt = html.indexOf('>User<');
    const roleAt = html.indexOf('>Role Test View<');
    assert.ok(appsAt > dashboardAt, 'Apps heading follows Dashboard');
    assert.ok(loadsAt > appsAt, 'Loads sits in the Apps section');
    assert.ok(userAt > loadsAt, 'User heading follows the app links');
    assert.ok(roleAt > loadsAt && roleAt < userAt, 'Role Test View stays with the app links');
    assert.match(html, /href="\/loads"/);
    assert.match(html, /data-menu="loads"/);
    assert.match(html, /href="\/loads\/billing"/);
    assert.match(html, /href="\/bco-driver-test"/);
    assert.match(html, /href="\/settings\/account"/);
    assert.match(html, /href="\/docs"/);
    assert.equal(html.includes('href="/apps/calendar"'), false);
    assert.equal(html.includes('href="/apps/todolist"'), false);
    assert.equal(html.includes('>Widgets<'), false);
    assert.equal(html.includes('>Documentation<'), false);
    assert.match(html.slice(userAt), new RegExp(caretPath));
});

test('Dashboard is highlighted only on the home path and keeps the dashboard translation', () => {
    setLocale('en');
    const away = dashboardItem(renderAt('/loads', createElement(Sidebar, { account: owner })));
    const awayLink = linkFor(away, 'Dashboard');
    assert.match(awayLink, /href="\/"/);
    assert.doesNotMatch(awayLink, /\bactive\b/);

    setLocale('pt');
    const portugueseHtml = renderAt('/', createElement(Sidebar, { account: owner }));
    const portugueseAt = portugueseHtml.indexOf('>Painel<');
    assert.ok(portugueseAt > -1, 'dashboard translation key still renders in Portuguese');
    const portuguese = portugueseHtml.slice(portugueseHtml.lastIndexOf('<li', portugueseAt), portugueseHtml.indexOf('</li>', portugueseAt));
    const portugueseLink = linkFor(portuguese, 'Painel');
    assert.match(portugueseLink, /href="\/"/);
    assert.match(portugueseLink, /\bactive\b/);
    assert.equal(portuguese.includes('sub-menu'), false);
    assert.equal(portuguese.includes(caretPath), false);
    assert.equal(portuguese.includes('Vendas'), false);
    assert.equal(portuguese.includes('Análises'), false);
    assert.equal(portuguese.includes('Finanças'), false);
    assert.equal(portuguese.includes('Cripto'), false);
    setLocale('en');
});

test('chat and mailbox stay separate links and the open one is active', () => {
    setLocale('en');
    const onChat = renderAt('/apps/chat', createElement(Sidebar, { account: owner }));
    const chat = linkFor(onChat, 'Chat');
    const mailbox = linkFor(onChat, 'Mailbox');
    assert.match(chat, /href="\/apps\/chat"/);
    assert.match(chat, /\bactive\b/);
    assert.match(mailbox, /href="\/apps\/mailbox"/);
    assert.doesNotMatch(mailbox, /\bactive\b/);

    const onMail = renderAt('/apps/mailbox', createElement(Sidebar, { account: owner }));
    const mailLink = linkFor(onMail, 'Mailbox');
    const chatAway = linkFor(onMail, 'Chat');
    assert.match(mailLink, /href="\/apps\/mailbox"/);
    assert.match(mailLink, /\bactive\b/);
    assert.doesNotMatch(chatAway, /\bactive\b/);
});

test('the horizontal menu keeps Dashboard as a direct home link without those submenus', () => {
    setLocale('en');
    const html = renderAt('/', createElement(Header, { account: owner }));
    const start = html.indexOf('horizontal-menu');
    const end = html.indexOf('</ul>', start);
    assert.ok(start > -1 && end > start);
    const menu = html.slice(start, end);
    const link = linkFor(menu, 'Dashboard');

    assert.match(link, /href="\/"/);
    assert.equal(menu.includes(caretPath), false);
    assert.equal(menu.includes('sub-menu'), false);
    for (const label of removedLabels) {
        assert.equal(menu.includes(`>${label}<`), false, label);
    }
    assert.match(menu, /href="\/loads"/);
    assert.match(menu, /href="\/bco-driver-test"/);

    const source = readFileSync(path.join(process.cwd(), 'components/layouts/sidebar.tsx'), 'utf8');
    const dashboardSource = source.slice(source.indexOf('IconMenuDashboard'), source.indexOf("{t('apps')}"));
    assert.match(dashboardSource, /t\('dashboard'\)/);
    assert.match(dashboardSource, /href="\/"/);
    assert.doesNotMatch(dashboardSource, /t\('loads'\)/);
    assert.doesNotMatch(dashboardSource, /toggleMenu\('dashboard'\)/);
    assert.doesNotMatch(dashboardSource, /t\('sales'\)|t\('analytics'\)|t\('finance'\)|t\('crypto'\)/);
    assert.match(source, /LOADS_SECTION_PATHS/);
    assert.match(source, /t\('loads'\)/);
    assert.match(source, /IconTruck/);
    assert.match(source, /AppVersionLabel/);
});

test('sidebar pins a compact logo header and version footer in a full-height column', () => {
    const source = readFileSync(path.join(process.cwd(), 'components/layouts/sidebar.tsx'), 'utf8');
    assert.match(source, /flex h-full flex-col bg-white/);
    assert.match(source, /flex shrink-0 items-center justify-between px-4 py-3/);
    assert.match(source, /relative min-h-0 flex-1 overflow-y-auto/);
    assert.match(source, /AppVersionLabel className="shrink-0 px-3 py-2 font-medium/);
    assert.match(source, /TevuHorizontalLockup className="ml-\[5px\] h-9 w-auto flex-none"/);
    assert.doesNotMatch(source, /min-h-screen/);
});

function readNextBuiltCss() {
    const cssDir = path.join(root, '.next/static/css');
    const chunks = readdirSync(cssDir)
        .filter((name) => name.endsWith('.css'))
        .map((name) => readFileSync(path.join(cssDir, name), 'utf8'));
    assert.ok(chunks.length > 0, 'missing .next/static/css — run npm run build first');
    return chunks.join('\n');
}

function sidebarStore(expanded: boolean) {
    const isolated = configureStore({
        reducer: combineReducers({ themeConfig: themeConfigSlice }),
    });
    if (expanded) {
        isolated.dispatch(toggleSidebar());
    }
    return isolated;
}

function sidebarShellHtml({ expanded, dark }: { expanded: boolean; dark: boolean }) {
    const cssInline = readNextBuiltCss();
    const sidebarCss = `
body { margin: 0; }
.collapsible-vertical .sidebar { width: 78px !important; transform: translateX(0) !important; }
.collapsible-vertical.toggle-sidebar .sidebar { width: 260px !important; }
`;
    const html = renderAt(
        '/',
        createElement(Sidebar, { account: owner }),
        sidebarStore(expanded),
    );
    return `<!DOCTYPE html>
<html lang="en"${dark ? ' class="dark"' : ''}><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/>
<style>${cssInline}\n${sidebarCss}</style></head>
<body class="${dark ? 'dark bg-black' : 'bg-white'}">
<div class="main-section collapsible-vertical${expanded ? ' toggle-sidebar' : ''} relative w-full">
  <div class="main-container min-h-screen w-full">${html}</div>
</div>
</body></html>`;
}

test('playwright: built Next CSS keeps Tevu lockup and Version 1.10.0 visible at 1180×820 dark mode', async () => {
    const { chromium } = await import('playwright');
    const artifactDir = '/opt/cursor/artifacts';
    mkdirSync(artifactDir, { recursive: true });

    const browser = await chromium.launch();
    const context = await browser.newContext({
        viewport: { width: 1180, height: 820 },
        colorScheme: 'dark',
    });
    const page = await context.newPage();
    try {
        for (const shot of [
            { name: 'sidebar-collapsed-1180', expanded: false },
            { name: 'sidebar-expanded-1180', expanded: true },
        ] as const) {
            const htmlPath = path.join(root, `.tmp/${shot.name}.html`);
            mkdirSync(path.dirname(htmlPath), { recursive: true });
            writeFileSync(htmlPath, sidebarShellHtml({ expanded: shot.expanded, dark: true }));
            await page.goto(`file://${htmlPath}`);
            if (shot.expanded) {
                const lockupBox = await page.evaluate(() => {
                    for (const el of document.querySelectorAll('.main-logo [data-tevu-lockup]')) {
                        const rect = el.getBoundingClientRect();
                        if (rect.width > 0 && rect.height > 0) {
                            return { width: rect.width, height: rect.height };
                        }
                    }
                    return null;
                });
                assert.ok(lockupBox, `${shot.name} missing Option B lockup`);
                assert.ok(lockupBox.height >= 30 && lockupBox.height <= 42, `expanded lockup height ${lockupBox.height}px (expected ~36px / h-9)`);
                assert.ok(lockupBox.width > lockupBox.height, `lockup should be horizontal, got ${lockupBox.width}×${lockupBox.height}`);
                const headerBox = await page.locator('.flex.shrink-0.items-center.justify-between.px-4.py-3').first().boundingBox();
                assert.ok(headerBox, 'expanded sidebar logo header');
                assert.ok(headerBox.height <= 72, `expanded logo header too tall: ${headerBox.height}px`);
            } else {
                const box = await page.evaluate(() => {
                    const marks = document.querySelectorAll('.main-logo [data-tevu-t-mark="static"]');
                    for (const el of marks) {
                        const rect = el.getBoundingClientRect();
                        if (rect.width >= 24 && rect.height >= 24) {
                            return { width: rect.width, height: rect.height };
                        }
                    }
                    return null;
                });
                assert.ok(box, `${shot.name} missing visible Tevu T mark`);
                assert.ok(box.width >= 24 && box.height >= 24, `${shot.name} icon ${box.width}×${box.height}`);
            }
            const version = page.locator('[data-app-version]');
            await version.waitFor({ state: 'visible' });
            assert.match(await version.innerText(), new RegExp(APP_VERSION_LABEL.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
            await page.screenshot({ path: path.join(artifactDir, `${shot.name}.png`), fullPage: false });
        }
    } finally {
        await context.close();
        await browser.close();
    }
});

function chromeShell(body: string, { dark, width }: { dark: boolean; width: number }) {
    const cssInline = readNextBuiltCss();
    return `<!DOCTYPE html>
<html lang="en"${dark ? ' class="dark"' : ''}><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/>
<style>${cssInline}</style></head>
<body class="${dark ? 'dark bg-black' : 'bg-white'}" style="margin:0">
${body}
</body></html>`;
}

test('playwright: Option B logo verification screenshots', async () => {
    const { chromium } = await import('playwright');
    const artifactDir = '/opt/cursor/artifacts';
    mkdirSync(artifactDir, { recursive: true });
    const browser = await chromium.launch();
    try {
        for (const { name, dark } of [
            { name: 'logo-desktop-sidebar-light-1440', dark: false },
            { name: 'logo-desktop-sidebar-dark-1440', dark: true },
        ] as const) {
            const context = await browser.newContext({
                viewport: { width: 1440, height: 900 },
                colorScheme: dark ? 'dark' : 'light',
            });
            const page = await context.newPage();
            const sidebarHtml = sidebarShellHtml({ expanded: true, dark });
            const htmlPath = path.join(root, `.tmp/${name}.html`);
            mkdirSync(path.dirname(htmlPath), { recursive: true });
            writeFileSync(htmlPath, sidebarHtml);
            await page.goto(`file://${htmlPath}`);
            await page.screenshot({ path: path.join(artifactDir, `${name}.png`), fullPage: false });
            await context.close();
        }

        setLocale('en');
        const headerMarkup = renderAt('/', createElement(Header, { account: owner }));
        const headerPath = path.join(root, '.tmp/logo-mobile-navbar-390.html');
        writeFileSync(
            headerPath,
            chromeShell(`<div class="main-container w-full">${headerMarkup}</div>`, { dark: false, width: 390 }),
        );
        const mobileContext = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'light' });
        const mobilePage = await mobileContext.newPage();
        await mobilePage.goto(`file://${headerPath}`);
        await mobilePage.screenshot({ path: path.join(artifactDir, 'logo-mobile-navbar-390.png'), fullPage: false });
        await mobileContext.close();

        for (const { name, width, height } of [
            { name: 'logo-login-desktop-1440', width: 1440, height: 900 },
            { name: 'logo-login-mobile-390', width: 390, height: 844 },
        ] as const) {
            const loginContext = await browser.newContext({ viewport: { width, height }, colorScheme: 'light' });
            const loginPage = await loginContext.newPage();
            await loginPage.goto('http://127.0.0.1:3000/auth/login', { waitUntil: 'networkidle', timeout: 120_000 });
            await loginPage.screenshot({ path: path.join(artifactDir, `${name}.png`), fullPage: false });
            await loginContext.close();
        }
    } finally {
        await browser.close();
    }
});
