import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
    MAX_ATTACHMENT_BYTES,
    assertAttachment,
    buildMailAttachmentPath,
    isAllowedAttachmentMime,
    isMailAttachmentPath,
    resolveAttachmentMimeType,
} from '../lib/mailbox/content';
import { validateComposeAttachmentClient } from '../lib/mailbox/compose-attachment-upload';

const root = path.join(import.meta.dirname, '..');
const read = (rel: string) => readFileSync(path.join(root, rel), 'utf8');

const tenantId = '00000000-0000-4000-8000-0000000000b1';
const mailId = '00000000-0000-4000-8000-0000000000c1';

test('mailbox attachments allow up to 20 MB and infer iPhone HEIC mime types', () => {
    assert.equal(MAX_ATTACHMENT_BYTES, 20 * 1024 * 1024);
    assert.equal(assertAttachment({ name: 'a.pdf', type: 'application/pdf', size: MAX_ATTACHMENT_BYTES }), null);
    assert.match(assertAttachment({ name: 'big.pdf', type: 'application/pdf', size: MAX_ATTACHMENT_BYTES + 1 }) ?? '', /20 MB/);

    assert.equal(resolveAttachmentMimeType('IMG_0001.HEIC', ''), 'image/heic');
    assert.equal(isAllowedAttachmentMime('image/heif'), true);
    assert.equal(assertAttachment({ name: 'photo.heic', type: '', size: 1024 }), null);

    const storagePath = buildMailAttachmentPath(tenantId, mailId, 'scan.pdf');
    assert.equal(isMailAttachmentPath(tenantId, storagePath), true);
    assert.equal(isMailAttachmentPath('00000000-0000-4000-8000-0000000000b2', storagePath), false);
});

test('compose attachment client validation shows friendly errors', () => {
    const ok = new File([new Uint8Array([1, 2, 3])], 'note.txt', { type: 'text/plain' });
    assert.equal(validateComposeAttachmentClient(ok), null);

    const tooBig = new File([new Uint8Array(1)], 'big.zip', { type: 'application/zip' });
    Object.defineProperty(tooBig, 'size', { value: MAX_ATTACHMENT_BYTES + 1 });
    assert.equal(validateComposeAttachmentClient(tooBig), 'File is larger than 20 MB.');

    const badType = new File([new Uint8Array([1])], 'virus.exe', { type: 'application/octet-stream' });
    assert.equal(validateComposeAttachmentClient(badType), 'Unsupported file type.');
});

test('mailbox compose uses signed direct uploads and server prepare/finalize actions', () => {
    const actions = read('app/(defaults)/apps/mailbox/actions.ts');
    const mailbox = read('components/apps/mailbox/components-apps-mailbox.tsx');
    const upload = read('lib/mailbox/compose-attachment-upload.ts');
    const migration = read('supabase/migrations/20261225120000_raise_mail_attachments_20mb.sql');

    assert.match(actions, /prepareMailboxComposeAttachmentUpload/);
    assert.match(actions, /finalizeMailboxComposeAttachmentUpload/);
    assert.match(actions, /createSignedUploadUrl/);
    assert.match(mailbox, /uploadComposeAttachmentViaSignedUrl/);
    assert.match(mailbox, /validateComposeAttachmentClient/);
    assert.match(upload, /uploadToSignedUrl/);
    assert.match(migration, /20971520/);
    assert.doesNotMatch(mailbox, /uploadMailboxComposeAttachment/);
});