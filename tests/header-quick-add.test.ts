import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Provider } from 'react-redux';
import HeaderQuickAdd, { QUICK_ADD_ITEMS } from '../components/layouts/header-quick-add';
import store from '../store';

function reduxStore() {
    return 'getState' in store ? store : (store as { default: typeof store }).default;
}

test('quick add dropdown lists all four approved actions with real routes', () => {
    assert.deepEqual(
        QUICK_ADD_ITEMS.map((item) => item.label),
        ['New Load', 'Log Fuel', 'Add Maintenance', 'Import RateCon'],
    );
    for (const item of QUICK_ADD_ITEMS) {
        assert.equal(item.href.startsWith('/'), true, item.label);
        assert.equal(item.href.includes('calendar'), false);
    }

    const html = renderToStaticMarkup(createElement(Provider, { store: reduxStore() } as never, createElement(HeaderQuickAdd)));
    for (const item of QUICK_ADD_ITEMS) {
        assert.match(html, new RegExp(`>${item.label}<`));
        assert.match(html, new RegExp(`href="${item.href.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"`));
    }
    assert.match(html, /data-quick-add-menu/);
    assert.match(html, /bg-\[#4361ee\]/);
    assert.match(html, /data-topbar-item="quick-add"/);
});

test('the header places quick add first in the right icon cluster before theme and mail', () => {
    const header = readFileSync(path.join(process.cwd(), 'components/layouts/header.tsx'), 'utf8');
    const notices = readFileSync(path.join(process.cwd(), 'components/layouts/topbar-notices.tsx'), 'utf8');
    const utilityCluster = header.indexOf('flex shrink-0 items-center gap-1.5 sm:gap-2');
    const quick = header.indexOf('<HeaderQuickAdd');
    const theme = header.indexOf('data-topbar-item="theme"');
    const noticesTag = header.indexOf('<TopbarNotices');
    const messages = notices.indexOf('data-topbar-item="messages"');
    assert.ok(utilityCluster > -1 && quick > utilityCluster, 'Quick Add lives in the right utility cluster');
    assert.ok(quick < theme && theme < noticesTag, 'Quick Add is before theme toggle and mail/bell');
    assert.ok(messages > -1, 'mail icon remains in TopbarNotices');
});