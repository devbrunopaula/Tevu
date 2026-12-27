import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
    composeAttachmentCountLabel,
    composeAttachmentUploadingToast,
    composeAttachmentsUploadedToast,
    filterNewComposeFiles,
    formatComposeAttachmentSize,
    isComposeSendBlocked,
    resolveComposeAttachmentChipKind,
} from '../lib/mailbox/compose-attachment-ui';
import { MAX_ATTACHMENT_BYTES } from '../lib/mailbox/content';
import { validateComposeAttachmentClient } from '../lib/mailbox/compose-attachment-upload';

const root = path.join(import.meta.dirname, '..');
const read = (rel: string) => readFileSync(path.join(root, rel), 'utf8');

test('compose attachment UI helpers format sizes and chip kinds', () => {
    assert.equal(formatComposeAttachmentSize(1_400_000), '1.4 MB');
    assert.equal(formatComposeAttachmentSize(412_000), '412 KB');
    assert.equal(resolveComposeAttachmentChipKind('RateCon.pdf', 'application/pdf'), 'pdf');
    assert.equal(resolveComposeAttachmentChipKind('POD.jpg', 'image/jpeg'), 'image');
    assert.equal(resolveComposeAttachmentChipKind('loads.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'), 'spreadsheet');
    assert.equal(composeAttachmentCountLabel(3), '3');
    assert.equal(composeAttachmentCountLabel(120), '99+');
    assert.equal(composeAttachmentsUploadedToast(1), 'Attachments uploaded');
    assert.equal(composeAttachmentsUploadedToast(3), '3 files uploaded');
    assert.equal(composeAttachmentUploadingToast(), 'Uploading attachments…');
    assert.equal(isComposeSendBlocked(1, false), true);
    assert.equal(isComposeSendBlocked(0, true), true);
    assert.equal(isComposeSendBlocked(0, false), false);
});

test('filterNewComposeFiles skips duplicates already on the compose draft', () => {
    const existing = [{ name: 'a.pdf', size: '1.4 MB' }];
    const files = [
        { name: 'a.pdf', size: 1_400_000 },
        { name: 'b.pdf', size: 900_000 },
    ];
    const next = filterNewComposeFiles(files, existing, (file) => formatComposeAttachmentSize(file.size));
    assert.equal(next.length, 1);
    assert.equal(next[0]?.name, 'b.pdf');
});

test('mailbox compose attachments use hidden input, attach button badge, chips, and blocked send', () => {
    const mailbox = read('components/apps/mailbox/components-apps-mailbox.tsx');
    const compose = read('components/apps/mailbox/compose-attachments.tsx');
    const upload = read('lib/mailbox/compose-attachment-upload.ts');

    assert.match(mailbox, /MailboxComposeAttachmentList/);
    assert.match(mailbox, /MailboxComposeAttachFooter/);
    assert.match(mailbox, /showComposeToast\(composeAttachmentUploadingToast/);
    assert.match(mailbox, /composeAttachmentsUploadedToast/);
    assert.match(mailbox, /disabled=\{composeSubmitting !== null \|\| composeAttachmentsUploading\}/);
    assert.match(mailbox, /data-mailbox-compose-send/);
    assert.match(mailbox, /filterNewComposeFiles/);
    assert.match(mailbox, /putComposeAttachmentBytes|onProgress/);

    assert.match(compose, /data-mailbox-compose-file-input/);
    assert.match(compose, /className="hidden"/);
    assert.match(compose, /data-mailbox-compose-attach-button/);
    assert.match(compose, /overflow-visible/);
    assert.match(compose, /data-mailbox-compose-attach-count/);
    assert.match(compose, /Up to 20 MB per file/);
    assert.match(compose, /data-mailbox-compose-attachment-chip/);
    assert.match(compose, /aria-label=\{`Remove \$\{attachment\.name\}`\}/);
    assert.match(compose, /role="progressbar"/);

    assert.match(upload, /putComposeAttachmentBytes/);
    assert.match(upload, /onProgress/);
});

test('compose attachment client validation rejects files over 20 MB', () => {
    const tooBig = new File([new Uint8Array(1)], 'big.zip', { type: 'application/zip' });
    Object.defineProperty(tooBig, 'size', { value: MAX_ATTACHMENT_BYTES + 1 });
    assert.equal(validateComposeAttachmentClient(tooBig), 'File is larger than 20 MB.');
});