import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const mailboxPath = 'components/apps/mailbox/components-apps-mailbox.tsx';

function readMailbox() {
    return readFileSync(path.join(process.cwd(), mailboxPath), 'utf8');
}

/** Non-trash list toolbar between the list toolbar marker and the trash-only toolbar. */
function listToolbarBlock(source: string) {
    const start = source.indexOf('data-mailbox-toolbar="list"');
    assert.ok(start > 0, 'list toolbar marker');
    const end = source.indexOf('data-mailbox-toolbar="trash"', start);
    assert.ok(end > start, 'trash toolbar after list toolbar');
    return source.slice(start, end);
}

test('non-trash mailbox toolbar exposes inline actions instead of a overflow menu', () => {
    const mailbox = readMailbox();
    const toolbar = listToolbarBlock(mailbox);

    assert.doesNotMatch(mailbox, /IconHorizontalDots/);
    assert.doesNotMatch(toolbar, /IconHorizontalDots/);

    const ordered = [
        'aria-label="Select all"',
        'data-mailbox-toolbar-action="refresh"',
        'data-mailbox-toolbar-action="archive"',
        'data-mailbox-toolbar-action="spam"',
        'data-mailbox-toolbar-action="group"',
        'data-mailbox-toolbar-action="mark-read"',
        'data-mailbox-toolbar-action="mark-unread"',
        'data-mailbox-toolbar-action="delete"',
    ];
    let cursor = 0;
    for (const token of ordered) {
        const at = toolbar.indexOf(token, cursor);
        assert.ok(at >= 0, `missing ${token}`);
        cursor = at + token.length;
    }

    assert.match(toolbar, /content="Select all"/);
    assert.match(toolbar, /content="Refresh"/);
    assert.match(toolbar, /content="Archive"/);
    assert.match(toolbar, /content="Spam"/);
    assert.match(toolbar, /content="Group"/);
    assert.match(toolbar, /content="Mark as Read"/);
    assert.match(toolbar, /content="Mark as Unread"/);
    assert.match(toolbar, /content="Delete"/);

    assert.match(toolbar, /IconMailOpen/);
    assert.match(toolbar, /IconMailDot/);
    assert.match(toolbar, /IconTrashLines/);
    assert.match(toolbar, /onClick=\{\(\) => setAction\('read'\)\}/);
    assert.match(toolbar, /onClick=\{\(\) => setAction\('unread'\)\}/);
    assert.match(toolbar, /onClick=\{\(\) => setAction\('trash'\)\}/);
    assert.match(toolbar, /hover:text-danger/);
});

test('list toolbar stays on one row on narrow phones', () => {
    const mailbox = readMailbox();
    const marker = mailbox.indexOf('data-mailbox-toolbar="list"');
    const row = mailbox.slice(Math.max(0, marker - 160), marker + 80);
    const toolbar = listToolbarBlock(mailbox);
    assert.match(row, /flex-nowrap/);
    assert.match(row, /gap-2/);
    assert.match(row, /sm:gap-3/);
    assert.match(toolbar, /flex-nowrap/);
    assert.match(toolbar, /shrink-0/);
});

test('trash folder keeps permanent delete and restore actions', () => {
    const mailbox = readMailbox();
    const trashStart = mailbox.indexOf('data-mailbox-toolbar="trash"');
    assert.ok(trashStart > 0);
    const trash = mailbox.slice(trashStart, trashStart + 2000);
    assert.match(trash, /content="Permanently Delete"/);
    assert.match(trash, /content="Restore"/);
    assert.match(trash, /onClick=\{\(\) => setAction\('delete'\)\}/);
    assert.match(trash, /onClick=\{\(\) => setAction\('restore'\)\}/);
    assert.doesNotMatch(trash, /data-mailbox-toolbar-action="mark-read"/);
});