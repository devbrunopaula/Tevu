import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildRateConfirmationPath, isTenantStoragePath, looksLikePdf, sanitizePdfFileName, validatePdfUpload } from '../lib/loads/files';

const tenantId = '00000000-0000-4000-8000-0000000000b1';

test('sanitizes file names and keeps them inside the tenant prefix', () => {
    assert.equal(sanitizePdfFileName('../../etc/passwd.pdf'), 'passwd.pdf');
    assert.equal(sanitizePdfFileName('..\\..\\secret.pdf'), 'secret.pdf');
    assert.equal(sanitizePdfFileName('My Rate Con (final).PDF'), 'My-Rate-Con-final.pdf');
    assert.equal(sanitizePdfFileName(''), 'rate-confirmation.pdf');
    assert.equal(sanitizePdfFileName('.pdf'), 'rate-confirmation.pdf');

    const path = buildRateConfirmationPath(tenantId, '../My Rate.pdf', '00000000-0000-4000-8000-0000000000c1');
    assert.equal(path, `${tenantId}/rate-confirmations/00000000-0000-4000-8000-0000000000c1-My-Rate.pdf`);
    assert.equal(isTenantStoragePath(tenantId, path), true);
    assert.equal(isTenantStoragePath(tenantId, `${tenantId}/../other/file.pdf`), false);
    assert.equal(isTenantStoragePath('not-a-uuid', path), false);
    assert.throws(() => buildRateConfirmationPath('not-a-uuid', 'file.pdf'));
});

test('rejects non-PDFs and files over 10 MB', () => {
    const header = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31]);
    assert.equal(looksLikePdf(header), true);
    assert.equal(validatePdfUpload({ fileName: 'rate.pdf', mimeType: 'application/pdf', size: header.byteLength, bytes: header }).ok, true);
    assert.equal(validatePdfUpload({ fileName: 'rate.pdf', mimeType: 'application/octet-stream', size: header.byteLength, bytes: header }).ok, true);

    const text = new TextEncoder().encode('not a pdf');
    const rejectedType = validatePdfUpload({ fileName: 'notes.txt', mimeType: 'text/plain', size: text.byteLength, bytes: text });
    assert.equal(rejectedType.ok, false);

    const fakePdf = validatePdfUpload({ fileName: 'rate.pdf', mimeType: 'application/pdf', size: text.byteLength, bytes: text });
    assert.equal(fakePdf.ok, false);

    const tooBig = validatePdfUpload({ fileName: 'rate.pdf', mimeType: 'application/pdf', size: 10 * 1024 * 1024 + 1, bytes: header });
    assert.equal(tooBig.ok, false);
    if (!tooBig.ok) {
        assert.match(tooBig.error, /10 MB/);
    }
});
