import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { isEventInsideSidebarNav } from '../lib/navigation/sidebar-nav-scroll';
import { shouldCollapseSidebarOnPageScroll, shouldAllowSidebarHoverExpand } from '../lib/navigation/sidebar-scroll-collapse';

const root = process.cwd();
function read(rel: string) {
    return readFileSync(path.join(root, rel), 'utf8');
}

test('scroll collapses expanded auto-close sidebar; scroll never expands', () => {
    assert.equal(
        shouldCollapseSidebarOnPageScroll({
            autoCloseEnabled: true,
            sidebarExpanded: true,
            manualPinnedCollapsed: false,
            eventType: 'scroll',
        }),
        true,
    );
    assert.equal(
        shouldCollapseSidebarOnPageScroll({
            autoCloseEnabled: true,
            sidebarExpanded: false,
            manualPinnedCollapsed: false,
            eventType: 'scroll',
        }),
        false,
    );
    assert.equal(shouldAllowSidebarHoverExpand(true), false);
    assert.equal(shouldAllowSidebarHoverExpand(false), true);

    const insideSidebar = { closest: (sel: string) => (sel.includes('app-sidebar') ? insideSidebar : null) };
    assert.equal(
        shouldCollapseSidebarOnPageScroll({
            autoCloseEnabled: true,
            sidebarExpanded: true,
            manualPinnedCollapsed: false,
            eventType: 'touchmove',
            eventTarget: insideSidebar as unknown as EventTarget,
            isInsideSidebarNav: isEventInsideSidebarNav,
        }),
        false,
    );
});

test('idle collapse hook wires scroll-collapse helper', () => {
    const hook = read('hooks/use-sidebar-idle-collapse.ts');
    assert.match(hook, /sidebar-scroll-collapse/);
    assert.match(hook, /manualPinnedCollapsedRef/);
    assert.match(hook, /onScrollLike/);
});