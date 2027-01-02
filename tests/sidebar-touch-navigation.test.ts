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

    const hoverWidthIdx = section.indexOf(':hover {');
    assert.match(section, /md:w-\[100px\]/);
    const mediaIdx = section.lastIndexOf('@media (hover: hover) and (pointer: fine)', hoverWidthIdx);
    assert.ok(hoverWidthIdx > -1, 'collapsible hover expand rule exists');
    assert.ok(mediaIdx > -1 && mediaIdx < hoverWidthIdx, 'hover expand is inside @media (hover: hover) and (pointer: fine)');
});

test('collapsible vertical hides the header horizontal-logo from md up unless hide-left-nav', () => {
    const css = read('styles/tailwind.css');
    const collapsibleStart = css.indexOf('/* Collapsible vertical layouts');
    const boxedStart = css.indexOf('/* boxed-layout');
    const section = css.slice(collapsibleStart, boxedStart);

    assert.match(
        section,
        /\.collapsible-vertical:not\(\.hide-left-nav\) \.horizontal-logo \{[^}]*@apply md:hidden;/,
    );
    assert.match(section, /\.collapsible-vertical\.hide-left-nav \.horizontal-logo,/);
    assert.match(section, /\.collapsible-vertical\.hide-left-nav \.collapse-icon \{[^}]*@apply flex;/);
});

test('sidebar uses native scrolling instead of PerfectScrollbar', () => {
    const sidebar = read('components/layouts/sidebar.tsx');
    assert.doesNotMatch(sidebar, /PerfectScrollbar/);
    assert.match(sidebar, /overflow-y-auto/);
    assert.match(sidebar, /overscroll-y-contain/);
    assert.match(sidebar, /touch-pan-y/);
    assert.match(sidebar, /data-sidebar-nav-scroll/);
    const css = read('styles/tailwind.css');
    assert.match(css, /\.sidebar \.sidebar-nav-scroll/);
});

test('active sidebar nav item uses Tevu primary icon and wordmark navy label', () => {
    const css = read('styles/tailwind.css');
    const sidebarSection = css.slice(css.indexOf('/* Sidebar'), css.indexOf('/* Horizontal layouts'));

    assert.match(sidebarSection, /\.sidebar \.nav-item > button\.active,/);
    assert.match(sidebarSection, /\.sidebar \.nav-item > a\.active \{[^}]*bg-\[#000\]\/\[0\.08\]/);
    assert.match(sidebarSection, /\.sidebar \.nav-item > a\.active div:first-child svg/);
    assert.match(sidebarSection, /\.sidebar \.nav-item > button\.active div:first-child svg/);
    assert.match(
        sidebarSection,
        /\.sidebar \.nav-item > (?:button|a)\.active div:first-child svg \{[^}]*@apply !text-primary;/,
    );
    assert.match(sidebarSection, /\.sidebar \.nav-item > (?:button|a)\.active > div > span/);
    assert.match(
        sidebarSection,
        /\.sidebar \.nav-item > (?:button|a)\.active > div > span \{[^}]*@apply !text-\[#0F2B5B\] dark:!text-white-light;/,
    );
});

test('sidebar link taps defer mobile drawer close until after the click cycle', () => {
    const sidebar = read('components/layouts/sidebar.tsx');
    assert.match(sidebar, /onClick=\{onSidebarShellClick\}/);
    assert.match(sidebar, /onSidebarNavigate\(event\)/);
    assert.match(sidebar, /requestAnimationFrame\(\(\) => \{[\s\S]*closeMobileDrawer\(\)/);
    assert.match(sidebar, /useEffect\(\(\) => \{[\s\S]*pathname[\s\S]*closeMobileDrawer\(\)/);
    const css = read('styles/tailwind.css');
    assert.match(css, /\.sidebar \.nav-item > a \{[^}]*cursor-pointer/);
});