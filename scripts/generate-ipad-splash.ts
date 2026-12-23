import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { IPAD_SPLASH_BACKGROUND, IPAD_STARTUP_IMAGES } from '../lib/pwa/ipad-startup-images';

const root = process.cwd();
/** White T + #2889FE wing on transparent (Figma iOS splash 4737:2). Regenerate via generate-option1-brand-assets.ts */
const logoPath = path.join(root, 'public/brand/tevu-logo/tevu-app-icon-light-512-transparent.png');
const outDir = path.join(root, 'public/splash');

async function main() {
    await mkdir(outDir, { recursive: true });
    const background = IPAD_SPLASH_BACKGROUND;

    for (const image of IPAD_STARTUP_IMAGES) {
        const shorter = Math.min(image.width, image.height);
        const logoWidth = Math.round(Math.min(shorter * 0.42, 760));
        const logo = await sharp(logoPath).resize({ width: logoWidth }).png().toBuffer();
        const file = await sharp({
            create: {
                width: image.width,
                height: image.height,
                channels: 3,
                background,
            },
        })
            .composite([{ input: logo, gravity: 'center' }])
            .png({ compressionLevel: 9, effort: 10 })
            .toBuffer();
        const filename = image.url.replace(/^\/splash\//, '');
        await writeFile(path.join(outDir, filename), file);
        console.log(`${filename} ${image.width}x${image.height} ${file.length} bytes`);
    }
}

main().catch((error) => {
    console.error(error);
    process.exit(1);
});
