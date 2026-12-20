import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Provider } from 'react-redux';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime.js';
import { PathnameContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime.js';
import ApiKeysScreen from '../components/api/api-keys-screen';
import Sidebar from '../components/layouts/sidebar';
import type { AccountSummary } from '../lib/auth/access';
import store from '../store';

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

function docsAnchor(html: string): string {
    return html.match(/<a[^>]*href="\/docs"[^>]*>/)?.[0] ?? '';
}

test('sidebar API Docs link opens in a new tab', () => {
    const html = renderAt('/', createElement(Sidebar, { account: owner }));
    const anchor = docsAnchor(html);
    assert.ok(anchor.length > 0, 'sidebar renders /docs anchor');
    assert.match(anchor, /target="_blank"/);
    assert.match(anchor, /rel="noopener noreferrer"/);
});

test('API Keys screen docs link opens in a new tab', () => {
    const html = renderToStaticMarkup(
        createElement(ApiKeysScreen, {
            keys: [],
            canManage: true,
            planEnabled: true,
            companyPaused: false,
            unavailable: null,
        }),
    );
    const anchor = docsAnchor(html);
    assert.ok(anchor.length > 0, 'API Keys screen renders /docs anchor');
    assert.match(anchor, /target="_blank"/);
    assert.match(anchor, /rel="noopener noreferrer"/);
    assert.match(html, /View API Docs/);
});