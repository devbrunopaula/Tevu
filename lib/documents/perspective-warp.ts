export type Point2 = { x: number; y: number };

export type Homography3 = [
    [number, number, number],
    [number, number, number],
    [number, number, number],
];

const MIN_OUTPUT_EDGE = 100;
const MAX_OUTPUT_LONG_EDGE = 2400;
const MIN_NORMALIZED_QUAD_AREA = 0.002;
const MIN_NORMALIZED_EDGE = 0.04;

export function distance2d(a: Point2, b: Point2): number {
    return Math.hypot(a.x - b.x, a.y - b.y);
}

function crossZ(a: Point2, b: Point2, c: Point2): number {
    return (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
}

function shoelaceArea(points: Point2[]): number {
    let sum = 0;
    for (let i = 0; i < points.length; i++) {
        const a = points[i]!;
        const b = points[(i + 1) % points.length]!;
        sum += a.x * b.y - b.x * a.y;
    }
    return Math.abs(sum) * 0.5;
}

export type PerspectiveCornersValidation =
    | { ok: true; corners: [Point2, Point2, Point2, Point2] }
    | { ok: false; error: string };

export function validatePerspectiveCorners(corners: unknown): PerspectiveCornersValidation {
    if (!Array.isArray(corners)) {
        return { ok: false, error: 'corners must be an array of four { x, y } points.' };
    }
    if (corners.length !== 4) {
        return { ok: false, error: 'corners must contain exactly four points in order [topLeft, topRight, bottomRight, bottomLeft].' };
    }

    const parsed: Point2[] = [];
    for (let i = 0; i < 4; i++) {
        const item = corners[i];
        if (item === null || typeof item !== 'object') {
            return { ok: false, error: `corners[${i}] must be an object with numeric x and y.` };
        }
        const x = (item as { x?: unknown }).x;
        const y = (item as { y?: unknown }).y;
        if (typeof x !== 'number' || typeof y !== 'number' || !Number.isFinite(x) || !Number.isFinite(y)) {
            return { ok: false, error: `corners[${i}] must use finite numeric x and y values.` };
        }
        if (x < 0 || x > 1 || y < 0 || y > 1) {
            return { ok: false, error: `corners[${i}] must lie within normalized coordinates [0, 1].` };
        }
        parsed.push({ x, y });
    }

    const [tl, tr, br, bl] = parsed as [Point2, Point2, Point2, Point2];

    const area = shoelaceArea(parsed);
    if (area < MIN_NORMALIZED_QUAD_AREA) {
        return { ok: false, error: 'corners form a degenerate quadrilateral (area too small).' };
    }

    const edges = [
        distance2d(tl, tr),
        distance2d(tr, br),
        distance2d(br, bl),
        distance2d(bl, tl),
    ];
    if (edges.some((e) => e < MIN_NORMALIZED_EDGE)) {
        return { ok: false, error: 'corners form a collapsed quadrilateral (edge too short).' };
    }

    const c0 = crossZ(tl, tr, br);
    const c1 = crossZ(tr, br, bl);
    const c2 = crossZ(br, bl, tl);
    const c3 = crossZ(bl, tl, tr);
    const signs = [c0, c1, c2, c3].map((v) => Math.sign(v));
    if (signs.some((s) => s === 0) || !(signs.every((s) => s > 0) || signs.every((s) => s < 0))) {
        return { ok: false, error: 'corners must form a convex quadrilateral in order [topLeft, topRight, bottomRight, bottomLeft].' };
    }

    return { ok: true, corners: [tl, tr, br, bl] };
}

export function computePerspectiveOutputSize(
    corners: [Point2, Point2, Point2, Point2],
    sourceWidth: number,
    sourceHeight: number,
): { width: number; height: number } {
    const toPixel = (p: Point2): Point2 => ({ x: p.x * sourceWidth, y: p.y * sourceHeight });
    const tl = toPixel(corners[0]);
    const tr = toPixel(corners[1]);
    const br = toPixel(corners[2]);
    const bl = toPixel(corners[3]);

    let width = Math.round(Math.max(distance2d(tl, tr), distance2d(bl, br)));
    let height = Math.round(Math.max(distance2d(tl, bl), distance2d(tr, br)));

    width = Math.max(1, width);
    height = Math.max(1, height);

    const longEdge = Math.max(width, height);
    if (longEdge < MIN_OUTPUT_EDGE) {
        const scale = MIN_OUTPUT_EDGE / longEdge;
        width = Math.round(width * scale);
        height = Math.round(height * scale);
    }
    const longAfterMin = Math.max(width, height);
    if (longAfterMin > MAX_OUTPUT_LONG_EDGE) {
        const scale = MAX_OUTPUT_LONG_EDGE / longAfterMin;
        width = Math.round(width * scale);
        height = Math.round(height * scale);
    }

    return { width: Math.max(1, width), height: Math.max(1, height) };
}

function solveHomography(src: Point2[], dst: Point2[]): Homography3 {
    const a: number[][] = [];
    const b: number[] = [];

    for (let i = 0; i < 4; i++) {
        const x = src[i]!.x;
        const y = src[i]!.y;
        const xp = dst[i]!.x;
        const yp = dst[i]!.y;
        a.push([x, y, 1, 0, 0, 0, -x * xp, -y * xp]);
        b.push(xp);
        a.push([0, 0, 0, x, y, 1, -x * yp, -y * yp]);
        b.push(yp);
    }

    const h = solveLinearSystem8(a, b);
    return [
        [h[0]!, h[1]!, h[2]!],
        [h[3]!, h[4]!, h[5]!],
        [h[6]!, h[7]!, 1],
    ];
}

function solveLinearSystem8(a: number[][], b: number[]): number[] {
    const n = 8;
    const m = a.map((row, i) => [...row, b[i]!]);

    for (let col = 0; col < n; col++) {
        let pivot = col;
        for (let row = col + 1; row < n; row++) {
            if (Math.abs(m[row]![col]!) > Math.abs(m[pivot]![col]!)) {
                pivot = row;
            }
        }
        if (Math.abs(m[pivot]![col]!) < 1e-12) {
            throw new Error('Homography is singular.');
        }
        if (pivot !== col) {
            const tmp = m[col]!;
            m[col] = m[pivot]!;
            m[pivot] = tmp;
        }

        const div = m[col]![col]!;
        for (let j = col; j <= n; j++) {
            m[col]![j]! /= div;
        }

        for (let row = 0; row < n; row++) {
            if (row === col) {
                continue;
            }
            const factor = m[row]![col]!;
            if (factor === 0) {
                continue;
            }
            for (let j = col; j <= n; j++) {
                m[row]![j]! -= factor * m[col]![j]!;
            }
        }
    }

    return m.map((row) => row[n]!);
}

export function invertHomography3(h: Homography3): Homography3 {
    const a = h[0][0]!;
    const b = h[0][1]!;
    const c = h[0][2]!;
    const d = h[1][0]!;
    const e = h[1][1]!;
    const f = h[1][2]!;
    const g = h[2][0]!;
    const hh = h[2][1]!;
    const i = h[2][2]!;

    const A = e * i - f * hh;
    const B = -(b * i - c * hh);
    const C = b * f - c * e;
    const D = -(d * i - f * g);
    const E = a * i - c * g;
    const F = -(a * f - c * d);
    const G = d * hh - e * g;
    const H = -(a * hh - b * g);
    const I = a * e - b * d;

    const det = a * A + b * D + c * G;
    if (Math.abs(det) < 1e-12) {
        throw new Error('Homography is singular.');
    }

    const inv = [
        [A / det, B / det, C / det],
        [D / det, E / det, F / det],
        [G / det, H / det, I / det],
    ] as Homography3;
    return inv;
}

function applyHomography(h: Homography3, x: number, y: number): { x: number; y: number } {
    const w = h[2][0]! * x + h[2][1]! * y + h[2][2]!;
    if (Math.abs(w) < 1e-12) {
        return { x: -1, y: -1 };
    }
    return {
        x: (h[0][0]! * x + h[0][1]! * y + h[0][2]!) / w,
        y: (h[1][0]! * x + h[1][1]! * y + h[1][2]!) / w,
    };
}

function sampleBilinearRgb(rgb: Buffer, width: number, height: number, x: number, y: number): [number, number, number] {
    if (x < 0 || y < 0 || x > width - 1 || y > height - 1) {
        return [0, 0, 0];
    }

    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const x1 = Math.min(x0 + 1, width - 1);
    const y1 = Math.min(y0 + 1, height - 1);
    const fx = x - x0;
    const fy = y - y0;

    const idx = (px: number, py: number) => (py * width + px) * 3;

    const i00 = idx(x0, y0);
    const i10 = idx(x1, y0);
    const i01 = idx(x0, y1);
    const i11 = idx(x1, y1);

    const out: [number, number, number] = [0, 0, 0];
    for (let c = 0; c < 3; c++) {
        const v00 = rgb[i00 + c]!;
        const v10 = rgb[i10 + c]!;
        const v01 = rgb[i01 + c]!;
        const v11 = rgb[i11 + c]!;
        const top = v00 * (1 - fx) + v10 * fx;
        const bottom = v01 * (1 - fx) + v11 * fx;
        out[c] = Math.round(top * (1 - fy) + bottom * fy);
    }
    return out;
}

export function warpPerspectiveRgb(input: {
    rgb: Buffer;
    sourceWidth: number;
    sourceHeight: number;
    corners: [Point2, Point2, Point2, Point2];
}): { rgb: Buffer; width: number; height: number } {
    const { sourceWidth, sourceHeight, corners } = input;
    const { width: outW, height: outH } = computePerspectiveOutputSize(corners, sourceWidth, sourceHeight);

    const srcPixels: Point2[] = corners.map((p) => ({ x: p.x * sourceWidth, y: p.y * sourceHeight }));
    const dstPixels: Point2[] = [
        { x: 0, y: 0 },
        { x: outW - 1, y: 0 },
        { x: outW - 1, y: outH - 1 },
        { x: 0, y: outH - 1 },
    ];

    const forward = solveHomography(srcPixels, dstPixels);
    const inverse = invertHomography3(forward);

    const out = Buffer.alloc(outW * outH * 3);
    let o = 0;
    for (let dy = 0; dy < outH; dy++) {
        for (let dx = 0; dx < outW; dx++) {
            const mapped = applyHomography(inverse, dx, dy);
            const [r, g, b] = sampleBilinearRgb(input.rgb, sourceWidth, sourceHeight, mapped.x, mapped.y);
            out[o++] = r;
            out[o++] = g;
            out[o++] = b;
        }
    }

    return { rgb: out, width: outW, height: outH };
}