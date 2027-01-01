import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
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
});

test('idle collapse hook wires scroll-collapse helper', () => {
    const hook = read('hooks/use-sidebar-idle-collapse.ts');
    assert.match(hook, /sidebar-scroll-collapse/);
    assert.match(hook, /manualPinnedCollapsedRef/);
    assert.match(hook, /onScrollLike/);
});