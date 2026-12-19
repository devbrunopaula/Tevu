import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { mailboxRpcRecipientIds, normalizeComposeFiles, resolveComposeRecipients } from '../lib/mailbox/compose-submit';

const teammates = [
    { userId: 'u-ada', name: 'Ada', email: 'ada@tevu.app', role: 'dispatcher' },
    { userId: 'u-sam', name: 'Sam', email: 'sam@tevu.app', role: 'driver' },
] as const;

test('compose recipients resolve To from ids or the typed address', () => {
    const fromId = resolveComposeRecipients({ toUserId: 'u-ada', to: '', cc: '', ccUserIds: [] }, teammates, 'u-me');
    assert.deepEqual(fromId.toIds, ['u-ada']);
    assert.equal(fromId.toEmail, 'ada@tevu.app');
    const fromText = resolveComposeRecipients({ to: 'ada@tevu.app', cc: '', ccUserIds: [] }, teammates, 'u-me');
    assert.equal(fromText.toEmail, 'ada@tevu.app');
});

test('RPC recipient ids split To and Cc for deliver_mail', () => {
    assert.deepEqual(mailboxRpcRecipientIds(['u-ada'], ['u-sam']), {
        p_recipient_ids: ['u-ada'],
        p_cc_ids: ['u-sam'],
    });
});

test('normalizeComposeFiles tolerates null and empty file lists', () => {
    assert.deepEqual(normalizeComposeFiles(null), []);
    assert.deepEqual(normalizeComposeFiles(undefined), []);
});

test('compose Save and Send buttons use separate submitting state for spinners', () => {
    const mailbox = readFileSync(path.join(process.cwd(), 'components/apps/mailbox/components-apps-mailbox.tsx'), 'utf8');
    assert.match(mailbox, /useState<'save' \| 'send' \| null>\(null\)/);
    assert.match(mailbox, /setComposeSubmitting\(type === 'send' \? 'send' : 'save'\)/);
    assert.match(mailbox, /\.finally\(\(\) => setComposeSubmitting\(null\)\)/);
    assert.match(mailbox, /composeSubmitting === 'save'/);
    assert.match(mailbox, /composeSubmitting === 'send'/);
    assert.doesNotMatch(mailbox, /useState\(false\)[\s\S]{0,80}composeSubmitting/);
});

test('mailbox send uses To-only p_recipient_ids and compose attachment APIs', () => {
    const root = process.cwd();
    const read = (file: string) => readFileSync(path.join(root, file), 'utf8');
    const actions = read('app/(defaults)/apps/mailbox/actions.ts');
    const mailbox = read('components/apps/mailbox/components-apps-mailbox.tsx');
    assert.match(actions, /mailboxRpcRecipientIds/);
    assert.match(actions, /prepareMailboxComposeAttachmentUpload/);
    assert.match(actions, /removeMailboxComposeAttachment/);
    assert.doesNotMatch(actions, /p_recipient_ids: recipientIds/);
    assert.match(mailbox, /uploadComposeAttachmentViaSignedUrl/);
    assert.match(mailbox, /removeComposeAttachment/);
    assert.match(mailbox, /pendingAttachments/);
    assert.match(mailbox, /result\?\.ok/);
    assert.match(read('styles/tailwind.css'), /mailbox-mobile-chrome/);
});