import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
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

function renderAt(pathname: string, node: ReactNode) {
    return renderToStaticMarkup(
        createElement(
            PathnameContext.Provider,
            { value: pathname },
            createElement(AppRouterContext.Provider, { value: router as never }, createElement(Provider, { store: reduxStore() } as never, node)),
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
    assert.match(source, /TevuIcon className="ml-\[5px\] h-8 w-8 flex-none"/);
    assert.doesNotMatch(source, /min-h-screen/);
});
