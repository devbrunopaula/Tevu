import assert from 'node:assert/strict';
import { test } from 'node:test';
import sharp from 'sharp';
import {
    decodeDocumentScanImageBase64,
    DOCUMENT_SCAN_MAX_IMAGE_BYTES,
    documentScanRequestSchema,
    handleDocumentScanJsonRequest,
    stripDocumentScanDataUrl,
} from './scan-handler';
import { computePerspectiveOutputSize } from './perspective-warp';
import { enhanceDocumentScan } from './scan';

const JPEG_SOI = [0xff, 0xd8, 0xff];

async function buildSyntheticShadowedPaperJpeg(): Promise<Buffer> {
    const width = 1200;
    const height = 900;
    const channels = 3;
    const raw = Buffer.alloc(width * height * channels);

    const paperLeft = Math.floor(width * 0.18);
    const paperRight = Math.floor(width * 0.82);
    const paperTop = Math.floor(height * 0.14);
    const paperBottom = Math.floor(height * 0.86);

    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const idx = (y * width + x) * channels;
            const inPaper = x >= paperLeft && x <= paperRight && y >= paperTop && y <= paperBottom;
            if (!inPaper) {
                raw[idx] = 28;
                raw[idx + 1] = 32;
                raw[idx + 2] = 36;
                continue;
            }
            const shadow = 1 - (x - paperLeft) / (paperRight - paperLeft + 1) * 0.22;
            const base = Math.round(248 * shadow);
            raw[idx] = base;
            raw[idx + 1] = Math.round(base * 0.98);
            raw[idx + 2] = Math.round(base * 0.96);
            if (x > paperLeft + 120 && x < paperLeft + 260 && y > paperTop + 80 && y < paperTop + 140) {
                raw[idx] = 20;
                raw[idx + 1] = 20;
                raw[idx + 2] = 20;
            }
        }
    }

    return sharp(raw, { raw: { width, height, channels } }).jpeg({ quality: 90 }).toBuffer();
}

function isJpeg(buffer: Buffer): boolean {
    return buffer.length >= 3 && buffer[0] === JPEG_SOI[0] && buffer[1] === JPEG_SOI[1] && buffer[2] === JPEG_SOI[2];
}

test('enhanceDocumentScan processes bw, color, and original modes on synthetic paper', async () => {
    const source = await buildSyntheticShadowedPaperJpeg();

    const bw = await enhanceDocumentScan({ imageBuffer: source, mode: 'bw' });
    assert.ok(isJpeg(bw.buffer));
    assert.equal(bw.mode, 'bw');
    assert.ok(bw.width > 0 && bw.height > 0);
    assert.ok(bw.cropped, 'expected paper edge crop on synthetic desk frame');
    assert.ok(Math.max(bw.width, bw.height) <= 2000);

    const color = await enhanceDocumentScan({ imageBuffer: source, mode: 'color' });
    assert.ok(isJpeg(color.buffer));
    assert.equal(color.mode, 'color');
    assert.ok(color.cropped);

    const original = await enhanceDocumentScan({ imageBuffer: source, mode: 'original' });
    assert.ok(isJpeg(original.buffer));
    assert.equal(original.mode, 'original');
    assert.equal(original.cropped, false);
});

test('document scan request decoding validates base64 and size', () => {
    const stripped = stripDocumentScanDataUrl(' data:image/jpeg;base64,abcd ');
    assert.equal(stripped, 'abcd');

    const empty = decodeDocumentScanImageBase64('   ');
    assert.ok('error' in empty);
    assert.equal(empty.status, 400);

    const bad = decodeDocumentScanImageBase64('???');
    assert.ok('error' in bad);

    const oversized = Buffer.alloc(DOCUMENT_SCAN_MAX_IMAGE_BYTES + 1, 1).toString('base64');
    const tooBig = decodeDocumentScanImageBase64(oversized);
    assert.ok('error' in tooBig);
    assert.equal(tooBig.status, 413);
});

test('handleDocumentScanJsonRequest returns 400 for invalid JSON body shape', async () => {
    const response = await handleDocumentScanJsonRequest({
        body: {},
        gate: { actor: { userId: 'u', tenantId: 't' }, response: null },
    });
    assert.equal(response.status, 400);
});

test('handleDocumentScanJsonRequest returns 401 when gate rejects auth', async () => {
    const response = await handleDocumentScanJsonRequest({
        body: { imageBase64: 'abcd' },
        gate: { actor: null, response: Response.json({ error: 'Sign in to continue.' }, { status: 401 }) },
    });
    assert.equal(response.status, 401);
});

test('documentScanRequestSchema defaults mode to bw', () => {
    const parsed = documentScanRequestSchema.parse({ imageBase64: 'abc' });
    assert.equal(parsed.mode, 'bw');
});

const MANUAL_WARP_CORNERS = [
    { x: 0.18, y: 0.14 },
    { x: 0.82, y: 0.14 },
    { x: 0.82, y: 0.86 },
    { x: 0.18, y: 0.86 },
];

test('enhanceDocumentScan applies manual perspective warp when corners are provided', async () => {
    const source = await buildSyntheticShadowedPaperJpeg();
    const meta = await sharp(source).metadata();
    const srcWidth = meta.width ?? 1200;
    const srcHeight = meta.height ?? 900;
    const expected = computePerspectiveOutputSize(
        [MANUAL_WARP_CORNERS[0]!, MANUAL_WARP_CORNERS[1]!, MANUAL_WARP_CORNERS[2]!, MANUAL_WARP_CORNERS[3]!],
        srcWidth,
        srcHeight,
    );

    const bw = await enhanceDocumentScan({
        imageBuffer: source,
        mode: 'bw',
        corners: MANUAL_WARP_CORNERS,
    });
    assert.ok(isJpeg(bw.buffer));
    assert.equal(bw.cropped, true);
    assert.equal(bw.width, expected.width);
    assert.equal(bw.height, expected.height);

    const original = await enhanceDocumentScan({
        imageBuffer: source,
        mode: 'original',
        corners: MANUAL_WARP_CORNERS,
    });
    assert.equal(original.mode, 'original');
    assert.equal(original.cropped, true);
    assert.ok(isJpeg(original.buffer));
});

test('enhanceDocumentScan without corners keeps auto-crop behavior on synthetic paper', async () => {
    const source = await buildSyntheticShadowedPaperJpeg();
    const first = await enhanceDocumentScan({ imageBuffer: source, mode: 'bw' });
    const second = await enhanceDocumentScan({ imageBuffer: source, mode: 'bw', corners: undefined });
    assert.ok(first.cropped, 'expected auto edge crop when corners are omitted');
    assert.equal(second.cropped, first.cropped);
    assert.equal(second.width, first.width);
    assert.equal(second.height, first.height);
});

test('handleDocumentScanJsonRequest validates corners and returns 400 for invalid quads', async () => {
    const source = await buildSyntheticShadowedPaperJpeg();
    const imageBase64 = source.toString('base64');
    const gate = { actor: { userId: 'u', tenantId: 't' }, response: null } as const;

    const wrongLength = await handleDocumentScanJsonRequest({
        body: { imageBase64, corners: [{ x: 0, y: 0 }] },
        gate,
    });
    assert.equal(wrongLength.status, 400);
    const wrongLengthBody = (await wrongLength.json()) as { error: string };
    assert.match(wrongLengthBody.error, /four/i);

    const outOfRange = await handleDocumentScanJsonRequest({
        body: {
            imageBase64,
            corners: [
                { x: 0, y: 0 },
                { x: 1.05, y: 0 },
                { x: 1, y: 1 },
                { x: 0, y: 1 },
            ],
        },
        gate,
    });
    assert.equal(outOfRange.status, 400);

    const degenerate = await handleDocumentScanJsonRequest({
        body: {
            imageBase64,
            corners: [
                { x: 0.5, y: 0.5 },
                { x: 0.5002, y: 0.5 },
                { x: 0.5002, y: 0.5002 },
                { x: 0.5, y: 0.5002 },
            ],
        },
        gate,
    });
    assert.equal(degenerate.status, 400);
});