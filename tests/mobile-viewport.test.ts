import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { AccountSettingsTabBar } from '../components/users/account-settings/account-settings-tab-bar';

const root = process.cwd();

function read(relativePath: string) {
    return readFileSync(path.join(root, relativePath), 'utf8');
}

test('text controls are 16px on small screens so iOS Safari does not zoom', () => {
    const css = read('styles/tailwind.css');
    const formBlock = css.slice(css.indexOf('.form-input,'), css.indexOf('.form-input-lg'));
    assert.match(formBlock, /text-base/);
    assert.match(formBlock, /md:text-sm/);
    assert.equal(/\stext-sm\s/.test(formBlock), false);

    const smallBlock = css.slice(css.indexOf('.form-input-sm,'), css.indexOf('label {'));
    assert.match(smallBlock, /text-base/);
    assert.match(smallBlock, /md:text-xs/);

    assert.match(css, /@media \(max-width:\s*767px\)/);
    assert.match(css, /font-size:\s*16px\s*!important/);
    assert.match(css, /\[type='email'\]/);
    assert.match(css, /\[type='password'\]/);
    assert.match(css, /\[type='search'\]/);

    const layout = read('app/layout.tsx');
    assert.doesNotMatch(layout, /user-scalable|userScalable|maximum-scale|maximumScale/);
    assert.doesNotMatch(css, /user-scalable|maximum-scale/);
    assert.doesNotMatch(read('components/auth/auth-field.tsx'), /user-scalable|maximum-scale/);
    assert.match(read('components/auth/auth-field.tsx'), /form-input/);
    assert.match(read('components/layouts/header.tsx'), /form-input/);
});

test('profile tabs scroll in a width-constrained row and keep every label intact', () => {
    const source = read('components/users/account-settings/account-settings-tab-bar.tsx');
    assert.match(source, /overflow-x-auto/);
    assert.match(source, /overflow-y-hidden/);
    assert.match(source, /min-w-0/);
    assert.match(source, /max-w-full/);
    assert.match(source, /flex-nowrap/);
    assert.match(source, /shrink-0/);
    assert.match(source, /whitespace-nowrap/);
    assert.doesNotMatch(source, /overflow-y-auto/);
    assert.match(read('app/(defaults)/users/profile/page.tsx'), /min-w-0 max-w-full/);

    const html = renderToStaticMarkup(createElement(AccountSettingsTabBar, { role: 'tenant_owner', active: 'home', onSelect: () => {} }));
    for (const label of ['Home', 'Payment Details', 'Subscription', 'Preferences', 'Security', 'Danger Zone']) {
        assert.equal(html.includes(label), true, label);
        assert.equal(html.includes('Sub…'), false);
    }
    assert.match(html, /overflow-x-auto/);
    assert.equal((html.match(/<li /g) ?? []).length, 6);
});

test('the mobile top bar anchors the avatar to the end without widening the page', () => {
    const header = read('components/layouts/header.tsx');
    assert.match(header, /ltr:mr-auto rtl:ml-auto/);
    assert.doesNotMatch(header, /sm:ltr:mr-auto/);
    assert.match(header, /min-w-0 max-w-full/);
    assert.match(header, /inline-flex shrink-0 items-center justify-center/);
});
