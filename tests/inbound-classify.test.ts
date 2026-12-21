import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LOVES_RECEIPT_TEXT, PILOT_FLYING_J_RECEIPT_TEXT, TA_PETRO_RECEIPT_TEXT } from '../lib/fuel/receipt-fixtures';
import { firstInboundDocumentAttachment, firstValidPdfAttachment } from '../lib/mailgun/attachments';
import { classifyInboundDocument, routeInboundDocument } from '../lib/mailgun/classify';
import { extractInboundDocumentText } from '../lib/mailgun/document-text';
import { fuelReceiptOcrConfigured } from '../lib/mailgun/ocr';
import { SAMPLE_RATE_CONFIRMATION_TEXT } from '../lib/ratecon-sample';

function pdfBytes() {
    return new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37]);
}

function jpegBytes() {
    return new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00]);
}

function pngBytes() {
    return new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
}

function webpBytes() {
    const bytes = new Uint8Array(16);
    bytes.set([0x52, 0x49, 0x46, 0x46, 0x08, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50]);
    return bytes;
}

test('fuel receipt text routes to fuel and a rate confirmation stays on the load path', () => {
    for (const text of [TA_PETRO_RECEIPT_TEXT, PILOT_FLYING_J_RECEIPT_TEXT, LOVES_RECEIPT_TEXT]) {
        const decision = routeInboundDocument({ text, fileName: '2457029963.pdf', kind: 'pdf' });
        assert.equal(decision.route, 'fuel_receipt');
        assert.equal(decision.classification.confidence, 'high');
    }

    const rate = routeInboundDocument({
        text: SAMPLE_RATE_CONFIRMATION_TEXT,
        subject: 'Rate con attached',
        fileName: 'northwind-rate.pdf',
        kind: 'pdf',
    });
    assert.equal(rate.route, 'rate_confirmation');
    assert.notEqual(rate.classification.kind, 'fuel_receipt');
});

test('filename alone cannot classify a document as a fuel receipt', () => {
    const namedOnly = classifyInboundDocument({
        text: '',
        fileName: '2457029963-diesel-pilot-loves-COMDATA-gallons.pdf',
        subject: 'Fuel receipt',
        sender: 'pilot@example.com',
    });
    assert.equal(namedOnly.kind === 'fuel_receipt' && namedOnly.confidence === 'high', false);

    const ambiguousLoad = routeInboundDocument({
        text: 'Load # 88911\nBroker: Northwind\nPickup Dallas, TX',
        fileName: 'scan.pdf',
        kind: 'pdf',
    });
    assert.equal(ambiguousLoad.route, 'rate_confirmation');

    const emptyPdf = routeInboundDocument({ text: '', fileName: '2457029963.pdf', kind: 'pdf' });
    assert.equal(emptyPdf.route, 'rate_confirmation');

    const emptyImage = routeInboundDocument({ text: '', fileName: 'receipt.jpg', kind: 'image' });
    assert.equal(emptyImage.route, 'unsupported');
});

test('subject and sender can reinforce receipt text without overriding a rate confirmation', () => {
    const reinforced = classifyInboundDocument({
        text: LOVES_RECEIPT_TEXT,
        subject: 'Fwd: fuel receipt',
        sender: 'receipts@example.com',
    });
    assert.equal(reinforced.kind, 'fuel_receipt');

    const rateSubject = classifyInboundDocument({
        text: SAMPLE_RATE_CONFIRMATION_TEXT,
        subject: 'Please pay this fuel receipt',
        sender: 'pilot@example.com',
        fileName: 'loves-diesel-gallons.pdf',
    });
    assert.equal(rateSubject.kind, 'rate_confirmation');
});

test('inbound attachments prefer a PDF and also accept jpeg, png, and webp', async () => {
    const pdfFirst = await firstInboundDocumentAttachment(
        (() => {
            const body = new FormData();
            body.set('attachment-2', new File([jpegBytes()], 'receipt.jpg', { type: 'image/jpeg' }));
            body.set('attachment-1', new File([pdfBytes()], '2457029963.pdf', { type: 'application/pdf' }));
            return body;
        })(),
    );
    assert.equal(pdfFirst?.kind, 'pdf');
    assert.equal(pdfFirst?.fileName, '2457029963.pdf');

    const imageOnly = await firstInboundDocumentAttachment(
        (() => {
            const body = new FormData();
            body.set('attachment-1', new File([pngBytes()], 'receipt.png', { type: 'image/png' }));
            return body;
        })(),
    );
    assert.equal(imageOnly?.kind, 'image');
    assert.equal(imageOnly?.mimeType, 'image/png');

    const webp = await firstInboundDocumentAttachment(
        (() => {
            const body = new FormData();
            body.set('attachment-1', new File([webpBytes()], 'receipt.webp', { type: 'image/webp' }));
            return body;
        })(),
    );
    assert.equal(webp?.kind, 'image');
    assert.equal(webp?.mimeType, 'image/webp');

    const octet = await firstInboundDocumentAttachment(
        (() => {
            const body = new FormData();
            body.set('attachment-1', new File([jpegBytes()], 'receipt.jpg', { type: 'application/octet-stream' }));
            return body;
        })(),
    );
    assert.equal(octet?.mimeType, 'image/jpeg');

    const notes = await firstValidPdfAttachment(
        (() => {
            const body = new FormData();
            body.set('attachment-1', new File([new Uint8Array([1, 2, 3])], 'notes.txt', { type: 'text/plain' }));
            body.set('attachment-2', new File([jpegBytes()], 'receipt.jpg', { type: 'image/jpeg' }));
            return body;
        })(),
    );
    assert.equal(notes, null);

    const mismatched = await firstInboundDocumentAttachment(
        (() => {
            const body = new FormData();
            body.set('attachment-1', new File([jpegBytes()], 'receipt.png', { type: 'image/png' }));
            return body;
        })(),
    );
    assert.equal(mismatched, null);
});

test('image text falls back to the email body when OCR is not configured', async () => {
    const previous = process.env.FUEL_RECEIPT_OCR_API_KEY;
    delete process.env.FUEL_RECEIPT_OCR_API_KEY;
    assert.equal(fuelReceiptOcrConfigured(), false);

    const extracted = await extractInboundDocumentText({
        document: {
            fieldName: 'attachment-1',
            fileName: 'receipt.jpg',
            mimeType: 'image/jpeg',
            bytes: jpegBytes(),
            kind: 'image',
        },
        emailBody: TA_PETRO_RECEIPT_TEXT,
        extractPdfText: async () => {
            throw new Error('PDF extractor must not run for an image');
        },
        ocrConfigured: false,
    });
    assert.equal(extracted.source, 'email_body');
    assert.equal(extracted.ocrStatus, 'unavailable');
    assert.match(extracted.text, /DIESEL #2/);

    const scanned = await extractInboundDocumentText({
        document: {
            fieldName: 'attachment-1',
            fileName: '2457029963.pdf',
            mimeType: 'application/pdf',
            bytes: pdfBytes(),
            kind: 'pdf',
        },
        emailBody: PILOT_FLYING_J_RECEIPT_TEXT,
        extractPdfText: async () => '   ',
        ocrConfigured: false,
    });
    assert.equal(scanned.source, 'email_body');
    assert.equal(scanned.ocrStatus, 'unavailable');
    assert.match(scanned.text, /TrDsl/);

    if (previous == null) {
        delete process.env.FUEL_RECEIPT_OCR_API_KEY;
    } else {
        process.env.FUEL_RECEIPT_OCR_API_KEY = previous;
    }
});
