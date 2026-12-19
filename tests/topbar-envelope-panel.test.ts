import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
    dropdownPopperClickShouldClose,
    envelopeMessageUsesClientNavigation,
    shouldDismissTopbarNoticePanel,
} from '../lib/notifications/topbar-envelope-panel';

const root = process.cwd();

function read(rel: string) {
    return readFileSync(path.join(root, rel), 'utf8');
}

type TreeNode = { children: TreeNode[]; contains(target: TreeNode | null): boolean };

function tree(...children: TreeNode[]): TreeNode {
    const node: TreeNode = {
        children,
        contains(target) {
            if (target === this) {
                return true;
            }
            return this.children.some((child) => child.contains(target));
        },
    };
    return node;
}

test('shouldDismissTopbarNoticePanel keeps the card open for inside clicks', () => {
    const inside = tree();
    const panel = tree(inside);
    assert.equal(shouldDismissTopbarNoticePanel(panel as unknown as HTMLElement, inside as unknown as Node), false);
    assert.equal(shouldDismissTopbarNoticePanel(panel as unknown as HTMLElement, panel as unknown as Node), false);
});

test('shouldDismissTopbarNoticePanel closes on outside click', () => {
    const inside = tree();
    const panel = tree(inside);
    const outside = tree();
    assert.equal(shouldDismissTopbarNoticePanel(panel as unknown as HTMLElement, outside as unknown as Node), true);
    assert.equal(shouldDismissTopbarNoticePanel(null, outside as unknown as Node), false);
    assert.equal(shouldDismissTopbarNoticePanel(panel as unknown as HTMLElement, null), true);
});

test('envelopeMessageUsesClientNavigation ignores modified clicks', () => {
    assert.equal(envelopeMessageUsesClientNavigation({ metaKey: false, ctrlKey: false, shiftKey: false, altKey: false }), true);
    assert.equal(envelopeMessageUsesClientNavigation({ metaKey: true, ctrlKey: false, shiftKey: false, altKey: false }), false);
    assert.equal(envelopeMessageUsesClientNavigation({ metaKey: false, ctrlKey: true, shiftKey: false, altKey: false }), false);
});

test('dropdownPopperClickShouldClose only closes on menu actions by default', () => {
    const button = {
        closest(sel: string) {
            return (sel === 'a, button' || sel === 'a,button') ? button : null;
        },
    };
    const padding = {
        closest() {
            return null;
        },
    };
    assert.equal(dropdownPopperClickShouldClose(button, undefined), true);
    assert.equal(dropdownPopperClickShouldClose(padding, undefined), false);
    assert.equal(dropdownPopperClickShouldClose(button, false), false);
});

test('topbar notices wire panel refs, click navigation, and no pointerdown close', () => {
    const notices = read('components/layouts/topbar-notices.tsx');
    const dropdown = read('components/dropdown.tsx');

    assert.match(notices, /ref=\{messagesPanelRef\}/);
    assert.match(notices, /shouldDismissTopbarNoticePanel/);
    assert.match(notices, /envelopeMessageUsesClientNavigation/);
    assert.match(notices, /data-notification-panel="messages"[\s\S]*onMouseDown/);
    assert.doesNotMatch(notices, /onPointerDown=/);
    assert.match(notices, /onClick=\{\(event\) => \{[\s\S]*openMessage\(item\)/);
    assert.match(notices, /event\.key === 'Escape'/);

    assert.match(dropdown, /dropdownPopperClickShouldClose/);
    assert.doesNotMatch(dropdown, /ref=\{popperRef\}[\s\S]*onClick=\{\(\) => setVisibility\(!visibility\)\}/);
});