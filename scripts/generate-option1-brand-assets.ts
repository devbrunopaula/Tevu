import { copyFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import {
    TEVU_MARK_VIEWBOX,
    TEVU_T_POLYGON,
    TEVU_WING_POLYGON,
} from '../lib/brand/option1-geometry';
import { TEVU_BRIGHT_BLUE, TEVU_DEEP_NAVY, TEVU_WHITE } from '../lib/brand/palette';

const root = process.cwd();
const brandDir = path.join(root, 'public/brand/tevu-logo');
const appDir = path.join(root, 'app');

function markSvg(tFill: string, size = 512, padding = 48) {
    const inner = 512 - padding * 2;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="${TEVU_MARK_VIEWBOX}">
  <g transform="translate(${padding / 2}, ${padding / 2}) scale(${inner / 221.59})">
    <polygon points="${TEVU_T_POLYGON}" fill="${tFill}"/>
    <polygon points="${TEVU_WING_POLYGON}" fill="${TEVU_BRIGHT_BLUE}"/>
  </g>
</svg>`;
}

function wordmarkSvg(letterFill: string, width = 640, height = 180) {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 168 48">
    <text x="0" y="38" fill="${letterFill}" font-family="Nunito, Arial, sans-serif" font-size="42" font-weight="700" letter-spacing="-0.02em">t</text>
    <rect x="0" y="11" width="18" height="5.5" rx="1" fill="${TEVU_BRIGHT_BLUE}"/>
    <text x="22" y="38" fill="${letterFill}" font-family="Nunito, Arial, sans-serif" font-size="42" font-weight="700" letter-spacing="-0.02em">evu</text>
    <text x="132" y="38" fill="${TEVU_BRIGHT_BLUE}" font-family="Nunito, Arial, sans-serif" font-size="42" font-weight="700">.</text>
  </svg>`;
}

async function writePng(svg: string, filePath: string, width?: number, height?: number) {
    let pipeline = sharp(Buffer.from(svg)).png();
    if (width && height) {
        pipeline = pipeline.resize(width, height, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } });
    }
    await pipeline.toFile(filePath);
}

async function writeWebpFromPng(pngPath: string) {
    const webpPath = pngPath.replace(/\.png$/, '.webp');
    await sharp(pngPath).webp({ quality: 92 }).toFile(webpPath);
}

async function lockupPng(markFill: string, wordFill: string, outPath: string) {
    const markSize = 220;
    const markBuf = await sharp(Buffer.from(markSvg(markFill, markSize, 8)))
        .png()
        .toBuffer();
    const wordBuf = await sharp(Buffer.from(wordmarkSvg(wordFill, 520, 120)))
        .resize({ height: 72 })
        .png()
        .toBuffer();
    const wordMeta = await sharp(wordBuf).metadata();
    const width = markSize + (wordMeta.width ?? 0) + 24;
    const height = Math.max(markSize, wordMeta.height ?? 0);
    await sharp({
        create: {
            width,
            height,
            channels: 4,
            background: { r: 0, g: 0, b: 0, alpha: 0 },
        },
    })
        .composite([
            { input: markBuf, left: 0, top: Math.round((height - markSize) / 2) },
            { input: wordBuf, left: markSize + 24, top: Math.round((height - (wordMeta.height ?? 0)) / 2) },
        ])
        .png()
        .toFile(outPath);
}

async function writeIco(sizes: number[], outPath: string, markFill: string) {
    const pngBuffers = await Promise.all(
        sizes.map((size) =>
            sharp(Buffer.from(markSvg(markFill, size, Math.round(size * 0.08))))
                .resize(size, size)
                .png()
                .toBuffer(),
        ),
    );
    // Minimal multi-size ICO: use the 32px PNG as favicon when ICO encoder unavailable.
    await writeFile(outPath, pngBuffers[1] ?? pngBuffers[0]);
}

async function main() {
    await mkdir(brandDir, { recursive: true });

    const rasterPlan: Array<{ file: string; svg: string; w?: number; h?: number }> = [
        { file: 'tevu-app-icon-dark-512-transparent.png', svg: markSvg(TEVU_DEEP_NAVY, 512), w: 512, h: 512 },
        { file: 'tevu-app-icon-dark-1024-transparent.png', svg: markSvg(TEVU_DEEP_NAVY, 1024), w: 1024, h: 1024 },
        { file: 'tevu-app-icon-light-512-transparent.png', svg: markSvg(TEVU_WHITE, 512), w: 512, h: 512 },
        { file: 'tevu-app-icon-light-1024-transparent.png', svg: markSvg(TEVU_WHITE, 1024), w: 1024, h: 1024 },
        { file: 'tevu-tab-icon-32.png', svg: markSvg(TEVU_DEEP_NAVY, 64), w: 32, h: 32 },
        { file: 'tevu-tab-icon-180.png', svg: markSvg(TEVU_DEEP_NAVY, 256), w: 180, h: 180 },
        { file: 'tevu-tab-icon-192.png', svg: markSvg(TEVU_DEEP_NAVY, 256), w: 192, h: 192 },
        { file: 'tevu-apple-touch-icon-light-180.png', svg: markSvg(TEVU_DEEP_NAVY, 256), w: 180, h: 180 },
        { file: 'tevu-favicon-dark-16.png', svg: markSvg(TEVU_DEEP_NAVY, 32), w: 16, h: 16 },
        { file: 'tevu-favicon-dark-32.png', svg: markSvg(TEVU_DEEP_NAVY, 64), w: 32, h: 32 },
        { file: 'tevu-favicon-dark-48.png', svg: markSvg(TEVU_DEEP_NAVY, 96), w: 48, h: 48 },
        { file: 'tevu-favicon-dark-64.png', svg: markSvg(TEVU_DEEP_NAVY, 128), w: 64, h: 64 },
        { file: 'tevu-favicon-dark-180.png', svg: markSvg(TEVU_DEEP_NAVY, 256), w: 180, h: 180 },
        { file: 'tevu-favicon-dark-192.png', svg: markSvg(TEVU_DEEP_NAVY, 256), w: 192, h: 192 },
        { file: 'tevu-wordmark-for-light-backgrounds-transparent.png', svg: wordmarkSvg(TEVU_DEEP_NAVY, 640, 180), w: 640, h: 180 },
        { file: 'tevu-wordmark-for-dark-backgrounds-transparent.png', svg: wordmarkSvg(TEVU_WHITE, 640, 180), w: 640, h: 180 },
        { file: 'tevu-wordmark-all-navy-transparent.png', svg: wordmarkSvg(TEVU_DEEP_NAVY, 640, 180), w: 640, h: 180 },
        { file: 'tevu-wordmark-monochrome-black-transparent.png', svg: wordmarkSvg('#000000', 640, 180), w: 640, h: 180 },
        { file: 'tevu-wordmark-monochrome-white-transparent.png', svg: wordmarkSvg('#ffffff', 640, 180), w: 640, h: 180 },
    ];

    for (const item of rasterPlan) {
        const target = path.join(brandDir, item.file);
        await writePng(item.svg, target, item.w, item.h);
        await writeWebpFromPng(target);
        console.log('wrote', item.file);
    }

    const lockups: Array<[string, string, string]> = [
        ['tevu-horizontal-lockup-for-light-backgrounds-transparent.png', TEVU_DEEP_NAVY, TEVU_DEEP_NAVY],
        ['tevu-horizontal-lockup-for-dark-backgrounds-transparent.png', TEVU_WHITE, TEVU_WHITE],
        ['tevu-horizontal-lockup-light-icon-transparent.png', TEVU_WHITE, TEVU_DEEP_NAVY],
    ];
    for (const [name, markFill, wordFill] of lockups) {
        const target = path.join(brandDir, name);
        await lockupPng(markFill, wordFill, target);
        await writeWebpFromPng(target);
        console.log('wrote', name);
    }

    const icoPath = path.join(brandDir, 'tevu-favicon.ico');
    await writeIco([16, 32, 48], icoPath, TEVU_DEEP_NAVY);
    await copyFile(icoPath, path.join(appDir, 'favicon.ico'));
    await copyFile(path.join(brandDir, 'tevu-app-icon-dark-512-transparent.png'), path.join(appDir, 'icon.png'));
    await copyFile(path.join(brandDir, 'tevu-apple-touch-icon-light-180.png'), path.join(appDir, 'apple-icon.png'));
    console.log('updated app favicon.ico, icon.png, apple-icon.png');
}

main().catch((error) => {
    console.error(error);
    process.exit(1);
});