import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';
import { BRUNO_LAUNCHER_BLINK, brunoBlinkLashPath } from '../lib/assistant/bruno-launcher-blink.ts';

const root = process.cwd();
const outDir = path.join(root, '.tmp/bruno-blink-verify');
fs.mkdirSync(outDir, { recursive: true });

function fillEllipse(data, width, height, cx, cy, rx, ry, color) {
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y += 1) {
        for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x += 1) {
            if (x < 0 || y < 0 || x >= width || y >= height) {
                continue;
            }
            const nx = (x - cx) / rx;
            const ny = (y - cy) / ry;
            if (nx * nx + ny * ny <= 1) {
                const i = (width * y + x) * 4;
                data[i] = color[0];
                data[i + 1] = color[1];
                data[i + 2] = color[2];
                data[i + 3] = 255;
            }
        }
    }
}

function hexRgb(hex) {
    const v = hex.replace('#', '');
    return [parseInt(v.slice(0, 2), 16), parseInt(v.slice(2, 4), 16), parseInt(v.slice(4, 6), 16)];
}

const sources = {
    idle: 'public/assets/images/bruno/bruno-stage1.png',
    listening: 'public/assets/images/bruno/bruno-stage2.png',
    ready: 'public/assets/images/bruno/bruno-stage4.png',
};

for (const [pose, spec] of Object.entries(BRUNO_LAUNCHER_BLINK)) {
    const src = PNG.sync.read(fs.readFileSync(path.join(root, sources[pose])));
    const overlay = new PNG({ width: src.width, height: src.height });
    const skin = hexRgb(spec.skin);
    fillEllipse(overlay.data, overlay.width, overlay.height, spec.left.cx, spec.left.cy, spec.left.rx, spec.left.ry, skin);
    fillEllipse(overlay.data, overlay.width, overlay.height, spec.right.cx, spec.right.cy, spec.right.rx, spec.right.ry, skin);

    const openPath = path.join(outDir, `${pose}-open.png`);
    fs.writeFileSync(openPath, PNG.sync.write(src));

    const blink = new PNG({ width: src.width, height: src.height });
    for (let i = 0; i < src.data.length; i += 4) {
        const a = src.data[i + 3] / 255;
        const oa = overlay.data[i + 3] / 255;
        if (oa > 0.5) {
            blink.data[i] = overlay.data[i];
            blink.data[i + 1] = overlay.data[i + 1];
            blink.data[i + 2] = overlay.data[i + 2];
            blink.data[i + 3] = 255;
        } else if (a > 0) {
            blink.data[i] = src.data[i];
            blink.data[i + 1] = src.data[i + 1];
            blink.data[i + 2] = src.data[i + 2];
            blink.data[i + 3] = src.data[i + 3];
        }
    }
    const blinkPath = path.join(outDir, `${pose}-blink.png`);
    fs.writeFileSync(blinkPath, PNG.sync.write(blink));

    console.log(`${pose}: open=${openPath} blink=${blinkPath} lash-left=${brunoBlinkLashPath(spec.left)}`);
}