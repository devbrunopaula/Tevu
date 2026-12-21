import assert from 'node:assert/strict';
import { test } from 'node:test';
import sharp from 'sharp';
import {
    computePerspectiveOutputSize,
    distance2d,
    validatePerspectiveCorners,
    warpPerspectiveRgb,
} from './perspective-warp';

const TRAPEZOID_CORNERS = [
    { x: 0.1, y: 0.1 },
    { x: 0.9, y: 0.18 },
    { x: 0.82, y: 0.88 },
    { x: 0.08, y: 0.82 },
] as const;

test('validatePerspectiveCorners rejects wrong length, out of range, and degenerate quads', () => {
    const tooFew = validatePerspectiveCorners([{ x: 0, y: 0 }]);
    assert.equal(tooFew.ok, false);
    if (!tooFew.ok) {
        assert.match(tooFew.error, /exactly four/i);
    }

    const tooMany = validatePerspectiveCorners([
        { x: 0, y: 0 },
        { x: 1, y: 0 },
        { x: 1, y: 1 },
        { x: 0, y: 1 },
        { x: 0.2, y: 0.2 },
    ]);
    assert.equal(tooMany.ok, false);

    const outOfRange = validatePerspectiveCorners([
        { x: -0.01, y: 0.1 },
        { x: 0.9, y: 0.1 },
        { x: 0.9, y: 0.9 },
        { x: 0.1, y: 0.9 },
    ]);
    assert.equal(outOfRange.ok, false);
    if (!outOfRange.ok) {
        assert.match(outOfRange.error, /\[0, 1\]/i);
    }

    const collinear = validatePerspectiveCorners([
        { x: 0.1, y: 0.5 },
        { x: 0.4, y: 0.5 },
        { x: 0.7, y: 0.5 },
        { x: 0.9, y: 0.5 },
    ]);
    assert.equal(collinear.ok, false);

    const collapsed = validatePerspectiveCorners([
        { x: 0.5, y: 0.5 },
        { x: 0.5005, y: 0.5 },
        { x: 0.5005, y: 0.5005 },
        { x: 0.5, y: 0.5005 },
    ]);
    assert.equal(collapsed.ok, false);
});

test('perspective warp straightens a trapezoid quad to expected rectangle dimensions', async () => {
    const width = 640;
    const height = 480;
    const channels = 3;
    const raw = Buffer.alloc(width * height * channels, 12);

    const validated = validatePerspectiveCorners(TRAPEZOID_CORNERS);
    assert.equal(validated.ok, true);
    if (!validated.ok) {
        return;
    }
    const corners = validated.corners;

    const pixel = (p: { x: number; y: number }) => ({ x: p.x * width, y: p.y * height });
    const tl = pixel(corners[0]);
    const tr = pixel(corners[1]);
    const br = pixel(corners[2]);
    const bl = pixel(corners[3]);

    const pointInQuad = (x: number, y: number): boolean => {
        const cross = (a: { x: number; y: number }, b: { x: number; y: number }, c: { x: number; y: number }) =>
            (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
        const c0 = cross(tl, tr, { x, y });
        const c1 = cross(tr, br, { x, y });
        const c2 = cross(br, bl, { x, y });
        const c3 = cross(bl, tl, { x, y });
        const hasNeg = c0 < 0 || c1 < 0 || c2 < 0 || c3 < 0;
        const hasPos = c0 > 0 || c1 > 0 || c2 > 0 || c3 > 0;
        return !(hasNeg && hasPos);
    };

    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            if (!pointInQuad(x + 0.5, y + 0.5)) {
                continue;
            }
            const idx = (y * width + x) * channels;
            raw[idx] = 245;
            raw[idx + 1] = 245;
            raw[idx + 2] = 240;
        }
    }

    const expected = computePerspectiveOutputSize(corners, width, height);
    const topWidth = distance2d(tl, tr);
    const bottomWidth = distance2d(bl, br);
    const leftHeight = distance2d(tl, bl);
    const rightHeight = distance2d(tr, br);
    assert.equal(expected.width, Math.round(Math.max(topWidth, bottomWidth)));
    assert.equal(expected.height, Math.round(Math.max(leftHeight, rightHeight)));

    const warped = warpPerspectiveRgb({ rgb: raw, sourceWidth: width, sourceHeight: height, corners });
    assert.equal(warped.width, expected.width);
    assert.equal(warped.height, expected.height);

    const jpeg = await sharp(warped.rgb, { raw: { width: warped.width, height: warped.height, channels: 3 } })
        .jpeg({ quality: 90 })
        .toBuffer();
    assert.ok(jpeg.byteLength > 500);
});