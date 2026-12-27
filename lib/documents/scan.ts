import sharp from 'sharp';
import {
    validatePerspectiveCorners,
    warpPerspectiveRgb,
    type Point2,
} from '@/lib/documents/perspective-warp';

export type ScanMode = 'bw' | 'color' | 'original';

export type NormalizedScanCorner = Point2;

const MAX_LONG_EDGE = 2000;
const CROP_AREA_MIN = 0.25;
const CROP_AREA_MAX = 0.95;
const CROP_SAFETY_MARGIN = 0.015;
const ANALYSIS_GRID_MAX = 96;

export type EnhanceDocumentScanResult = {
    buffer: Buffer;
    width: number;
    height: number;
    mode: ScanMode;
    cropped: boolean;
};

type PaperBounds = {
    left: number;
    top: number;
    width: number;
    height: number;
};

function resizeLongEdge(metadata: sharp.Metadata, maxEdge: number): { width?: number; height?: number } {
    const width = metadata.width ?? maxEdge;
    const height = metadata.height ?? maxEdge;
    const longEdge = Math.max(width, height);
    if (longEdge <= maxEdge) {
        return {};
    }
    if (width >= height) {
        return { width: maxEdge };
    }
    return { height: maxEdge };
}

async function prepareRotatedResizedRgb(imageBuffer: Buffer): Promise<{ rgb: Buffer; width: number; height: number }> {
    const pipeline = sharp(imageBuffer, { failOn: 'none' }).rotate();
    const meta = await pipeline.metadata();
    const resize = resizeLongEdge(meta, MAX_LONG_EDGE);
    const prepared = pipeline.resize({ ...resize, withoutEnlargement: true });
    const { data, info } = await prepared.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const width = info.width;
    const height = info.height;
    const channels = info.channels;
    const rgb = Buffer.alloc(width * height * 3);
    for (let i = 0, j = 0; i < data.length; i += channels, j += 3) {
        rgb[j] = data[i]!;
        rgb[j + 1] = data[i + 1]!;
        rgb[j + 2] = data[i + 2]!;
    }
    return { rgb, width, height };
}

async function prepareRotatedResized(imageBuffer: Buffer): Promise<{ buffer: Buffer; width: number; height: number }> {
    const { rgb, width, height } = await prepareRotatedResizedRgb(imageBuffer);
    const buffer = await sharp(rgb, { raw: { width, height, channels: 3 } }).jpeg({ quality: 95 }).toBuffer();
    return { buffer, width, height };
}

async function analyzePaperBounds(width: number, height: number, rgbBuffer: Buffer): Promise<PaperBounds | null> {
    const gridLong = ANALYSIS_GRID_MAX;
    const scale = gridLong / Math.max(width, height);
    const gridW = Math.max(8, Math.round(width * scale));
    const gridH = Math.max(8, Math.round(height * scale));

    const gray = await sharp(rgbBuffer, { raw: { width, height, channels: 3 } })
        .resize(gridW, gridH, { fit: 'fill' })
        .grayscale()
        .raw()
        .toBuffer();

    const values = Array.from(gray);
    const sorted = values.slice().sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)] ?? 128;
    const mean = values.reduce((sum, v) => sum + v, 0) / values.length;
    const variance = values.reduce((sum, v) => sum + (v - mean) ** 2, 0) / values.length;
    const std = Math.sqrt(variance);
    const paperThreshold = Math.min(245, Math.max(110, median + std * 0.35));

    const mask = new Uint8Array(gridW * gridH);
    let paperCount = 0;
    for (let i = 0; i < values.length; i++) {
        if (values[i] >= paperThreshold) {
            mask[i] = 1;
            paperCount++;
        }
    }

    const totalCells = gridW * gridH;
    const paperFraction = paperCount / totalCells;
    if (paperFraction < CROP_AREA_MIN || paperFraction > CROP_AREA_MAX) {
        return null;
    }

    const edgeDarkThreshold = Math.max(40, median - std * 0.5);
    const borderBand = Math.max(2, Math.floor(Math.min(gridW, gridH) * 0.08));
    let borderDark = 0;
    let borderSamples = 0;
    for (let y = 0; y < gridH; y++) {
        for (let x = 0; x < gridW; x++) {
            const onBorder = x < borderBand || x >= gridW - borderBand || y < borderBand || y >= gridH - borderBand;
            if (!onBorder) {
                continue;
            }
            borderSamples++;
            if (values[y * gridW + x] < edgeDarkThreshold) {
                borderDark++;
            }
        }
    }
    if (borderSamples > 0 && borderDark / borderSamples < 0.35) {
        return null;
    }

    let minX = gridW;
    let minY = gridH;
    let maxX = 0;
    let maxY = 0;
    for (let y = 0; y < gridH; y++) {
        for (let x = 0; x < gridW; x++) {
            if (!mask[y * gridW + x]) {
                continue;
            }
            if (x < minX) {
                minX = x;
            }
            if (y < minY) {
                minY = y;
            }
            if (x > maxX) {
                maxX = x;
            }
            if (y > maxY) {
                maxY = y;
            }
        }
    }

    if (maxX <= minX || maxY <= minY) {
        return null;
    }

    const boxW = maxX - minX + 1;
    const boxH = maxY - minY + 1;
    const boxArea = boxW * boxH;
    const frameArea = gridW * gridH;
    const areaRatio = boxArea / frameArea;
    if (areaRatio < CROP_AREA_MIN || areaRatio > CROP_AREA_MAX) {
        return null;
    }

    const marginX = Math.round(width * CROP_SAFETY_MARGIN);
    const marginY = Math.round(height * CROP_SAFETY_MARGIN);

    const left = Math.max(0, Math.floor((minX / gridW) * width) - marginX);
    const top = Math.max(0, Math.floor((minY / gridH) * height) - marginY);
    const right = Math.min(width, Math.ceil(((maxX + 1) / gridW) * width) + marginX);
    const bottom = Math.min(height, Math.ceil(((maxY + 1) / gridH) * height) + marginY);
    const cropW = right - left;
    const cropH = bottom - top;
    if (cropW < 4 || cropH < 4) {
        return null;
    }

    const cropAreaRatio = (cropW * cropH) / (width * height);
    if (cropAreaRatio < CROP_AREA_MIN || cropAreaRatio > CROP_AREA_MAX) {
        return null;
    }

    return { left, top, width: cropW, height: cropH };
}

async function rgbRawFromBuffer(imageBuffer: Buffer): Promise<{ rgb: Buffer; width: number; height: number }> {
    const { data, info } = await sharp(imageBuffer).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const width = info.width;
    const height = info.height;
    const channels = info.channels;
    const rgb = Buffer.alloc(width * height * 3);
    for (let i = 0, j = 0; i < data.length; i += channels, j += 3) {
        rgb[j] = data[i]!;
        rgb[j + 1] = data[i + 1]!;
        rgb[j + 2] = data[i + 2]!;
    }
    return { rgb, width, height };
}

async function flatFieldNormalizeRgb(rgb: Buffer, width: number, height: number): Promise<Buffer> {
    const blurSigma = Math.max(12, Math.min(80, Math.round(Math.max(width, height) / 18)));
    const illumination = await sharp(rgb, { raw: { width, height, channels: 3 } }).blur(blurSigma).raw().toBuffer();

    const out = Buffer.alloc(width * height * 3);
    const target = 238;
    for (let i = 0, px = 0; px < width * height; px++, i += 3) {
        for (let c = 0; c < 3; c++) {
            const sample = rgb[i + c]!;
            const bg = Math.max(illumination[i + c]!, 28);
            const normalized = (sample / bg) * target;
            out[i + c] = Math.max(0, Math.min(255, Math.round(normalized)));
        }
    }
    return out;
}

async function applyOptionalCrop(
    imageBuffer: Buffer,
    width: number,
    height: number,
    mode: ScanMode,
): Promise<{ buffer: Buffer; width: number; height: number; cropped: boolean }> {
    if (mode === 'original') {
        return { buffer: imageBuffer, width, height, cropped: false };
    }

    const { rgb, width: w, height: h } = await rgbRawFromBuffer(imageBuffer);
    const bounds = await analyzePaperBounds(w, h, rgb);
    if (!bounds) {
        return { buffer: imageBuffer, width, height, cropped: false };
    }

    const cropped = await sharp(imageBuffer)
        .extract({ left: bounds.left, top: bounds.top, width: bounds.width, height: bounds.height })
        .jpeg({ quality: 95 })
        .toBuffer();
    const meta = await sharp(cropped).metadata();
    return {
        buffer: cropped,
        width: meta.width ?? bounds.width,
        height: meta.height ?? bounds.height,
        cropped: true,
    };
}

async function renderBw(imageBuffer: Buffer): Promise<Buffer> {
    const { rgb, width, height } = await rgbRawFromBuffer(imageBuffer);
    const normalized = await flatFieldNormalizeRgb(rgb, width, height);
    return sharp(normalized, { raw: { width, height, channels: 3 } })
        .grayscale()
        .normalize()
        .sharpen({ sigma: 0.8 })
        .jpeg({ quality: 84 })
        .toBuffer();
}

async function renderColor(imageBuffer: Buffer): Promise<Buffer> {
    const { rgb, width, height } = await rgbRawFromBuffer(imageBuffer);
    const normalized = await flatFieldNormalizeRgb(rgb, width, height);
    return sharp(normalized, { raw: { width, height, channels: 3 } })
        .modulate({ brightness: 1.05, saturation: 1.12 })
        .sharpen({ sigma: 0.8 })
        .jpeg({ quality: 84 })
        .toBuffer();
}

async function renderOriginal(imageBuffer: Buffer): Promise<Buffer> {
    return sharp(imageBuffer).jpeg({ quality: 85 }).toBuffer();
}

async function warpFromNormalizedCorners(
    rgb: Buffer,
    width: number,
    height: number,
    corners: NormalizedScanCorner[],
): Promise<{ buffer: Buffer; width: number; height: number }> {
    const validated = validatePerspectiveCorners(corners);
    if (!validated.ok) {
        throw new Error(validated.error);
    }
    const warped = warpPerspectiveRgb({
        rgb,
        sourceWidth: width,
        sourceHeight: height,
        corners: validated.corners,
    });
    const buffer = await sharp(warped.rgb, { raw: { width: warped.width, height: warped.height, channels: 3 } })
        .jpeg({ quality: 95 })
        .toBuffer();
    return { buffer, width: warped.width, height: warped.height };
}

export async function enhanceDocumentScan(input: {
    imageBuffer: Buffer;
    mode: ScanMode;
    corners?: NormalizedScanCorner[] | null;
}): Promise<EnhanceDocumentScanResult> {
    const mode = input.mode;
    const manualCorners = input.corners ?? undefined;

    let cropped: { buffer: Buffer; width: number; height: number; cropped: boolean };
    if (manualCorners) {
        const prepared = await prepareRotatedResizedRgb(input.imageBuffer);
        const warped = await warpFromNormalizedCorners(prepared.rgb, prepared.width, prepared.height, manualCorners);
        cropped = { ...warped, cropped: true };
    } else {
        const rotated = await prepareRotatedResized(input.imageBuffer);
        cropped = await applyOptionalCrop(rotated.buffer, rotated.width, rotated.height, mode);
    }

    let output: Buffer;
    if (mode === 'bw') {
        output = await renderBw(cropped.buffer);
    } else if (mode === 'color') {
        output = await renderColor(cropped.buffer);
    } else {
        output = await renderOriginal(cropped.buffer);
    }

    const meta = await sharp(output).metadata();
    return {
        buffer: output,
        width: meta.width ?? cropped.width,
        height: meta.height ?? cropped.height,
        mode,
        cropped: cropped.cropped,
    };
}