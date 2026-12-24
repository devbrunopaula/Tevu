import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { tevuTMarkClassName } from '../components/brand/tevu-t-mark';
import { TevuLoader } from '../components/elements/tevu-loader';

const root = process.cwd();

function read(relativePath: string) {
    return readFileSync(path.join(root, relativePath), 'utf8');
}

test('TevuLoader exposes status semantics and the Option 1 animated T mark', () => {
    const html = renderToStaticMarkup(createElement(TevuLoader, { label: 'Loading company settings' }));
    assert.match(html, /role="status"/);
    assert.match(html, /data-tevu-loader/);
    assert.match(html, /data-tevu-t-mark="animated"/);
    assert.match(html, /tevu-loader-animated/);
    assert.match(html, /2889FE|#2889FE/i);
    assert.doesNotMatch(html, /animate-spin/);
    assert.doesNotMatch(html, /border-primary/);
    assert.match(html, /sr-only/);
    assert.match(html, /Loading company settings/);

    const inline = renderToStaticMarkup(createElement(TevuLoader, { centered: false, size: 'sm' }));
    assert.doesNotMatch(inline, /class="panel /);
    assert.match(inline, /h-4 w-auto/);
    assert.match(inline, /aspect-\[221\.59\/210\]/);
    assert.match(inline, /preserveAspectRatio="xMidYMid meet"/);

    const fullscreen = renderToStaticMarkup(createElement(TevuLoader, { fullscreen: true, centered: false, label: 'Loading' }));
    assert.match(fullscreen, /bg-\[#001C56\]/);
    assert.match(fullscreen, /fill="#FFFFFF"/);
    assert.doesNotMatch(fullscreen, /bg-white/);
    assert.doesNotMatch(fullscreen, /#fafafa/);
    assert.doesNotMatch(fullscreen, /block dark:hidden/);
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

test('tevuTMarkClassName keeps width-only Tailwind sizes from leaving a 210px SVG box', () => {
    assert.match(tevuTMarkClassName('ml-[5px] w-8 flex-none'), /h-auto/);
    assert.doesNotMatch(tevuTMarkClassName('ml-[5px] w-8 flex-none'), /\bw-auto\b/);
    assert.match(tevuTMarkClassName('inline w-8 flex-none'), /h-auto/);
    assert.doesNotMatch(tevuTMarkClassName('inline w-8 flex-none'), /\bw-auto\b/);
    assert.match(tevuTMarkClassName('h-7 w-7 flex-none'), /h-7 w-7/);
    assert.doesNotMatch(tevuTMarkClassName('h-7 w-7 flex-none'), /\bh-auto\b/);
    assert.doesNotMatch(tevuTMarkClassName('h-7 w-7 flex-none'), /\bw-auto\b/);
    assert.match(tevuTMarkClassName('h-8 w-8'), /h-8 w-8/);
    assert.doesNotMatch(tevuTMarkClassName('h-8 w-8'), /\bh-auto\b/);
    assert.doesNotMatch(tevuTMarkClassName('h-8 w-8'), /\bw-auto\b/);
    assert.match(tevuTMarkClassName(''), /h-8 w-8/);
    assert.doesNotMatch(read('components/brand/tevu-t-mark.tsx'), /width=\{221\.59\}/);
    assert.doesNotMatch(read('components/brand/tevu-t-mark.tsx'), /'h-auto w-auto/);
});

test('App hydration loader uses TevuLoader instead of the indigo Vristo dots', () => {
    const loading = read('components/layouts/loading.tsx');
    assert.match(loading, /TevuLoader/);
    assert.doesNotMatch(loading, /#4361ee/);
    assert.doesNotMatch(loading, /screen_loader/);
    assert.match(read('App.tsx'), /from '@\/components\/layouts\/loading'/);
});