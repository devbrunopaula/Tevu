import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { SIDEBAR_SLIM_STRIP_WIDTH_PX } from '../lib/navigation/sidebar-viewport';

const root = process.cwd();

function read(rel: string) {
    return readFileSync(path.join(root, rel), 'utf8');
}

test('slim strip width constant matches layout CSS', () => {
    assert.equal(SIDEBAR_SLIM_STRIP_WIDTH_PX, 78);
    const css = read('styles/tailwind.css');
    assert.match(css, /md:w-\[78px\]/);
    assert.match(css, /calc\(100%-78px\)/);
    assert.match(css, /md:ltr:ml-\[78px\]/);
    assert.match(css, /md:rtl:mr-\[78px\]/);
});

test('collapsed strip stacks labels under nav icons', () => {
    const css = read('styles/tailwind.css');
    assert.match(css, /collapsible-vertical:not\(\.toggle-sidebar\)[\s\S]*md:flex-col/);
    assert.match(css, /md:text-\[10px\] md:font-medium md:leading-\[1\.15\]/);
    const sidebar = read('components/layouts/sidebar.tsx');
    assert.match(sidebar, /openMenuSection/);
    assert.match(sidebar, /sidebar-link-text/);
});