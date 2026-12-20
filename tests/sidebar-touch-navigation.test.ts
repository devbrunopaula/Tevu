import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

const root = process.cwd();

function read(rel: string) {
    return readFileSync(path.join(root, rel), 'utf8');
}

test('sidebar nav hover styles are gated for fine-pointer devices only', () => {
    const css = read('styles/tailwind.css');
    const sidebarSection = css.slice(css.indexOf('/* Sidebar'), css.indexOf('/* Horizontal layouts'));

    assert.match(sidebarSection, /@media \(hover: hover\) and \(pointer: fine\)/);
    assert.match(sidebarSection, /\.sidebar:hover \.nav-item > a/);
    assert.match(sidebarSection, /active:bg-\[#000\]/);
    assert.doesNotMatch(
        sidebarSection.slice(0, sidebarSection.indexOf('@media (hover: hover)')),
        /\.sidebar \.nav-item > a \{[^}]*hover:bg/,
    );
});

test('collapsible vertical sidebar width hover is inside the fine-pointer media query', () => {
    const css = read('styles/tailwind.css');
    const collapsibleStart = css.indexOf('/* Collapsible vertical layouts');
    const boxedStart = css.indexOf('/* boxed-layout');
    const section = css.slice(collapsibleStart, boxedStart);

    const hoverWidthIdx = section.indexOf('hover:w-[260px]');
    const mediaIdx = section.lastIndexOf('@media (hover: hover) and (pointer: fine)', hoverWidthIdx);
    assert.ok(hoverWidthIdx > -1, 'collapsible hover width rule exists');
    assert.ok(mediaIdx > -1 && mediaIdx < hoverWidthIdx, 'hover:w is inside @media (hover: hover) and (pointer: fine)');
});

test('sidebar uses native scrolling instead of PerfectScrollbar', () => {
    const sidebar = read('components/layouts/sidebar.tsx');
    assert.doesNotMatch(sidebar, /PerfectScrollbar/);
    assert.match(sidebar, /overflow-y-auto/);
    assert.match(sidebar, /overscroll-contain/);
    assert.match(sidebar, /touch-pan-y/);
});

test('sidebar link taps defer mobile drawer close until after the click cycle', () => {
    const sidebar = read('components/layouts/sidebar.tsx');
    assert.match(sidebar, /onClick=\{onSidebarNavigate\}/);
    assert.match(sidebar, /requestAnimationFrame\(\(\) => \{[\s\S]*closeMobileDrawer\(\)/);
    assert.match(sidebar, /useEffect\(\(\) => \{[\s\S]*pathname[\s\S]*closeMobileDrawer\(\)/);
    const css = read('styles/tailwind.css');
    assert.match(css, /\.sidebar \.nav-item > a \{[^}]*cursor-pointer/);
});