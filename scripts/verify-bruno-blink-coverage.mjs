import fs from 'node:fs';
import { PNG } from 'pngjs';
import { BRUNO_LAUNCHER_BLINK } from '../lib/assistant/bruno-launcher-blink.ts';

const sources = {
    idle: 'public/assets/images/bruno/bruno-stage1.png',
    listening: 'public/assets/images/bruno/bruno-stage2.png',
    ready: 'public/assets/images/bruno/bruno-stage4.png',
};

function isDarkEye(r, g, b, a) {
    if (a < 40) return false;
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    return lum < 48 && r < 85 && g < 85;
}

function lidCovers(px, py, eye) {
    const nx = (px - eye.cx) / eye.rx;
    const ny = (py - eye.cy) / eye.ry;
    return nx * nx + ny * ny <= 1;
}

function eyeCoverage(png, eye) {
    let dark = 0;
    let covered = 0;
    for (let y = 0; y < png.height; y += 1) {
        for (let x = 0; x < png.width; x += 1) {
            const i = (png.width * y + x) * 4;
            if (!isDarkEye(png.data[i], png.data[i + 1], png.data[i + 2], png.data[i + 3])) continue;
            if (Math.hypot(x - eye.cx, y - eye.cy) > Math.max(eye.rx, eye.ry) + 10) continue;
            dark += 1;
            if (lidCovers(x, y, eye)) covered += 1;
        }
    }
    return { dark, covered, ratio: dark === 0 ? 1 : covered / dark };
}

for (const [pose, spec] of Object.entries(BRUNO_LAUNCHER_BLINK)) {
    const png = PNG.sync.read(fs.readFileSync(sources[pose]));
    const left = eyeCoverage(png, spec.left);
    const right = eyeCoverage(png, spec.right);
    console.log(`${pose} left=${left.ratio.toFixed(3)} right=${right.ratio.toFixed(3)}`);
    if (left.ratio < 0.93 || right.ratio < 0.93) process.exitCode = 1;
}