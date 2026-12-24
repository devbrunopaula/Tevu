import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import { clampContextMenuPosition } from '../lib/mailbox/context-menu-position';
import {
    MAILBOX_ROW_SWIPE_ACTIVATION_PX,
    MAILBOX_ROW_SWIPE_SNAP_PX,
    isMailboxRowArchiveSwipeDisabled,
    isMailboxRowSwipeDisabled,
    mailboxRowSwipeActionStripWidth,
    mailboxRowSwipeOffsetFromDelta,
    mailboxRowSwipeRelease,
    mailboxRowSwipeShowsReleaseToDelete,
    shouldEngageMailboxRowSwipe,
} from '../lib/mailbox/row-swipe';

const root = process.cwd();

function read(relativePath: string) {
    return readFileSync(path.join(root, relativePath), 'utf8');
}

test('mailbox row swipe thresholds and release behavior', () => {
    assert.equal(MAILBOX_ROW_SWIPE_ACTIVATION_PX, 32);
    assert.equal(MAILBOX_ROW_SWIPE_SNAP_PX, 88);

    assert.equal(shouldEngageMailboxRowSwipe(33, 0), true);
    assert.equal(shouldEngageMailboxRowSwipe(20, 0), false);
    assert.equal(shouldEngageMailboxRowSwipe(-40, 10), true);
    assert.equal(shouldEngageMailboxRowSwipe(-40, 50), false);

    assert.equal(mailboxRowSwipeOffsetFromDelta(-50, 390, true), -50);
    assert.equal(mailboxRowSwipeOffsetFromDelta(50, 390, true), 50);
    assert.equal(mailboxRowSwipeOffsetFromDelta(50, 390, false), 0);

    const rowWidth = 390;
    assert.equal(mailboxRowSwipeShowsReleaseToDelete(-194, rowWidth), false);
    assert.equal(mailboxRowSwipeShowsReleaseToDelete(-195, rowWidth), true);

    assert.deepEqual(mailboxRowSwipeRelease(-31, rowWidth, true), { kind: 'closed' });
    assert.deepEqual(mailboxRowSwipeRelease(-40, rowWidth, true), {
        kind: 'snap',
        offsetPx: -MAILBOX_ROW_SWIPE_SNAP_PX,
        direction: 'left',
    });
    assert.deepEqual(mailboxRowSwipeRelease(-200, rowWidth, true), { kind: 'auto-delete' });

    assert.deepEqual(mailboxRowSwipeRelease(40, rowWidth, true), {
        kind: 'snap',
        offsetPx: MAILBOX_ROW_SWIPE_SNAP_PX,
        direction: 'right',
    });
    assert.deepEqual(mailboxRowSwipeRelease(300, rowWidth, true), {
        kind: 'snap',
        offsetPx: MAILBOX_ROW_SWIPE_SNAP_PX,
        direction: 'right',
    });

    assert.equal(mailboxRowSwipeActionStripWidth(-40, rowWidth), 88);
    assert.equal(mailboxRowSwipeActionStripWidth(-200, rowWidth), 200);
});

test('mailbox row swipe folder disables', () => {
    assert.equal(isMailboxRowSwipeDisabled('trash'), true);
    assert.equal(isMailboxRowSwipeDisabled('inbox'), false);
    assert.equal(isMailboxRowArchiveSwipeDisabled('archive'), true);
    assert.equal(isMailboxRowArchiveSwipeDisabled('inbox'), false);
});

test('context menu position clamps inside the viewport', () => {
    const clamped = clampContextMenuPosition(900, 700, 200, 120, 1024, 768, 8);
    assert.equal(clamped.left, 816);
    assert.equal(clamped.top, 640);
    const padded = clampContextMenuPosition(0, 0, 200, 120, 1024, 768, 8);
    assert.equal(padded.left, 8);
    assert.equal(padded.top, 8);
});

test('mailbox UI wires swipe rows and desktop row actions', () => {
    const mailbox = read('components/apps/mailbox/components-apps-mailbox.tsx');
    const swipeRow = read('components/apps/mailbox/mailbox-swipe-row.tsx');
    const contextMenu = read('components/apps/mailbox/mailbox-row-context-menu.tsx');
    const css = read('styles/tailwind.css');

    assert.match(mailbox, /MailboxSwipeRow/);
    assert.match(mailbox, /data-mailbox-swipe-row/);
    assert.match(mailbox, /touch-pan-y/);
    assert.match(mailbox, /openSwipeRowId/);
    assert.match(mailbox, /archiveMailRow/);
    assert.match(mailbox, /trashMailRow/);
    assert.match(mailbox, /toggleReadMailRow/);
    assert.match(mailbox, /data-mailbox-desktop-row/);
    assert.match(mailbox, /mailbox-row-quick-actions/);
    assert.match(mailbox, /MailboxRowContextMenu/);
    assert.match(mailbox, /onContextMenu/);

    assert.match(css, /\.mailbox-row-swipe-panel/);
    assert.match(css, /var\(--swipe-x/);
    assert.match(css, /var\(--swipe-action-w/);
    assert.match(css, /var\(--menu-x/);
    assert.match(css, /var\(--menu-y/);
    assert.match(swipeRow, /--swipe-x/);
    assert.match(swipeRow, /--swipe-action-w/);
    assert.doesNotMatch(swipeRow, /transform:\s*`/);
    assert.match(contextMenu, /--menu-x/);
    assert.match(contextMenu, /--menu-y/);
    assert.doesNotMatch(contextMenu, /\.style\.left/);
    assert.doesNotMatch(contextMenu, /motionSeparator/);
    assert.match(css, /#f4f5f8/);
    assert.match(css, /#4361ee/);
    assert.match(css, /#e7515a/);
    assert.match(css, /pointer: fine/);
});