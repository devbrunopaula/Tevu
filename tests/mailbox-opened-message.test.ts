import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
    buildMailboxPrintDocument,
    isOpenedMailInTrash,
    openedMailHeaderAddresses,
    printOpenedMailboxMail,
} from '../lib/mailbox/opened-message';

const mailboxPath = 'components/apps/mailbox/components-apps-mailbox.tsx';

function readMailbox() {
    return readFileSync(path.join(process.cwd(), mailboxPath), 'utf8');
}

function openedMessageBlock(source: string) {
    const start = source.indexOf('{selectedMail && !isEdit && (');
    assert.ok(start > 0, 'opened message view');
    const end = source.indexOf('mailbox-body prose', start);
    assert.ok(end > start, 'opened message body');
    return source.slice(start, end);
}

test('opened-mail header addresses use the viewer and counterparty emails', () => {
    assert.deepEqual(openedMailHeaderAddresses('me@company.test', { type: 'inbox', email: 'sender@partner.test' }), {
        from: 'sender@partner.test',
        to: 'me@company.test',
    });
    assert.deepEqual(openedMailHeaderAddresses('me@company.test', { type: 'sent_mail', email: 'recipient@partner.test' }), {
        from: 'me@company.test',
        to: 'recipient@partner.test',
    });
    assert.deepEqual(openedMailHeaderAddresses('', { type: 'sent_mail', email: 'recipient@partner.test' }), {
        from: 'recipient@partner.test',
        to: 'recipient@partner.test',
    });
});

test('isOpenedMailInTrash follows folder tab and row type', () => {
    assert.equal(isOpenedMailInTrash('inbox', 'inbox'), false);
    assert.equal(isOpenedMailInTrash('trash', 'inbox'), true);
    assert.equal(isOpenedMailInTrash('inbox', 'trash'), true);
});

test('buildMailboxPrintDocument includes metadata, body, and attachments', () => {
    const html = buildMailboxPrintDocument(
        { title: 'Hello <world>', description: '<p>Body</p>', attachments: [{ name: 'file.pdf' }] },
        { from: 'a@test', to: 'b@test', dateLabel: 'Dec 20, 2026' },
        '<p>Body</p>',
    );
    assert.match(html, /Hello &lt;world&gt;/);
    assert.match(html, /<dt>From:<\/dt><dd>a@test<\/dd>/);
    assert.match(html, /<dt>To:<\/dt><dd>b@test<\/dd>/);
    assert.match(html, /file\.pdf/);
    assert.match(html, /<div class="body"><p>Body<\/p><\/div>/);
});

test('printOpenedMailboxMail delegates to injectable printHtml', () => {
    let printed = '';
    printOpenedMailboxMail(
        { title: 'T', description: '<b>x</b>', attachments: null },
        { from: 'f', to: 't', dateLabel: 'd' },
        {
            sanitizeHtml: (value) => value,
            printHtml: (html) => {
                printed = html;
            },
        },
    );
    assert.match(printed, /<title>T<\/title>/);
    assert.match(printed, /<b>x<\/b>/);
});

test('opened message header wires print, delete, restore, chevron placement, and real addresses', () => {
    const mailbox = readMailbox();
    const block = openedMessageBlock(mailbox);
    assert.doesNotMatch(mailbox, /vristo@gmail\.com/);
    assert.match(block, /flex items-center gap-3/);
    assert.match(block, /onClick=\{\(\) => printOpenedMail\(\)\}/);
    assert.match(block, /aria-label="Print"/);
    assert.match(block, /onClick=\{\(\) => trashOpenedMail\(\)\}/);
    assert.match(block, /aria-label="Delete"/);
    assert.match(block, /onClick=\{\(\) => restoreOpenedMail\(\)\}/);
    assert.match(block, /onClick=\{\(\) => permanentlyDeleteOpenedMail\(\)\}/);
    assert.match(block, /IconTrashLines/);
    assert.match(block, /IconRestore/);
    assert.match(block, /placement=\{\`\$\{isRtl \? 'bottom-end' : 'bottom-start'\}\`\}/);
    assert.match(block, /openedMailHeaderAddresses\(viewer\.email \|\| defaultParams\.from, selectedMail\)/);
    assert.match(mailbox, /updateMailbox\(\{ rowIds: \[rowId\], folder: 'trash' \}\)/);
    assert.match(mailbox, /deleteMailbox\(\{ rowIds: \[rowId\] \}\)/);
    assert.match(mailbox, /printOpenedMailboxMail\(/);
});