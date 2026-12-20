import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { TevuLoader } from '../components/elements/tevu-loader';

const root = process.cwd();

function read(relativePath: string) {
    return readFileSync(path.join(root, relativePath), 'utf8');
}

test('TevuLoader exposes status semantics and the Vristo ring spinner', () => {
    const html = renderToStaticMarkup(createElement(TevuLoader, { label: 'Loading company settings' }));
    assert.match(html, /role="status"/);
    assert.match(html, /animate-spin/);
    assert.match(html, /border-primary/);
    assert.match(html, /border-l-transparent/);
    assert.match(html, /sr-only/);
    assert.match(html, /Loading company settings/);

    const inline = renderToStaticMarkup(createElement(TevuLoader, { centered: false, size: 'sm' }));
    assert.doesNotMatch(inline, /class="panel /);
    assert.match(inline, /h-4 w-4/);
});

test('company tab uses TevuLoader and account settings preloads truck setup', () => {
    const panel = read('components/users/account-settings/company-tab-panel.tsx');
    const settings = read('components/users/account-settings/components-users-account-settings-tabs.tsx');
    assert.match(panel, /TevuLoader/);
    assert.doesNotMatch(panel, /Loading company settings…/);
    assert.match(settings, /fetchCompanyTruckSetup/);
    assert.match(settings, /shouldPreloadCompanySettings/);
    assert.match(settings, /preload=\{companyPreload\}/);
});