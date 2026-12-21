import fs from 'node:fs';
import { PNG } from 'pngjs';

function isEyePixel(r, g, b, a) {
    if (a < 40) return false;
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    if (lum > 48) return false;
    if (r > 70 || g > 70) return false;
    return true;
}

function labelComponents(mask, width, height) {
    const labels = new Int32Array(width * height);
    let current = 0;
    const components = [];
    const idx = (x, y) => y * width + x;
    for (let y = 0; y < height; y += 1) {
        for (let x = 0; x < width; x += 1) {
            const start = idx(x, y);
            if (!mask[start] || labels[start] !== 0) continue;
            current += 1;
            const pixels = [];
            const stack = [[x, y]];
            labels[start] = current;
            while (stack.length) {
                const [cx, cy] = stack.pop();
                pixels.push({ x: cx, y: cy });
                for (const [nx, ny] of [[cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]]) {
                    if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
                    const ni = idx(nx, ny);
                    if (!mask[ni] || labels[ni] !== 0) continue;
                    labels[ni] = current;
                    stack.push([nx, ny]);
                }
            }
            components.push({ pixels });
        }
    }
    return components;
}

function bounds(pixels) {
    const xs = pixels.map((p) => p.x);
    const ys = pixels.map((p) => p.y);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    return {
        minX,
        maxX,
        minY,
        maxY,
        cx: (minX + maxX) / 2,
        cy: (minY + maxY) / 2,
        rx: (maxX - minX + 1) / 2,
        ry: (maxY - minY + 1) / 2,
        count: pixels.length,
    };
}

function lidCovers(x, y, eye) {
    const nx = (x - eye.cx) / eye.rx;
    const ny = (y - eye.cy) / eye.ry;
    return nx * nx + ny * ny <= 1;
}

function coverageForEye(data, width, eye, seed) {
    const pad = 2;
    let dark = 0;
    let covered = 0;
    for (let y = seed.minY - pad; y <= seed.maxY + pad; y += 1) {
        for (let x = seed.minX - pad; x <= seed.maxX + pad; x += 1) {
            if (x < 0 || y < 0 || x >= width) continue;
            const i = (width * y + x) * 4;
            if (!isEyePixel(data[i], data[i + 1], data[i + 2], data[i + 3])) continue;
            dark += 1;
            if (lidCovers(x, y, eye)) covered += 1;
        }
    }
    return dark === 0 ? 1 : covered / dark;
}

function fitLid(seed, data, width) {
    const eye = { ...seed };
    for (let pass = 0; pass < 32; pass += 1) {
        const ratio = coverageForEye(data, width, eye, seed);
        if (ratio >= 0.96) break;
        eye.rx += 0.25;
        eye.ry += 0.35;
        eye.cy += 0.12;
    }
    return { cx: round1(eye.cx), cy: round1(eye.cy), rx: round1(eye.rx), ry: round1(eye.ry) };
}

function analyze(file, yMin = 112, yMax = 156) {
    const png = PNG.sync.read(fs.readFileSync(file));
    const { width, height, data } = png;
    const mask = new Uint8Array(width * height);
    for (let y = yMin; y <= yMax; y += 1) {
        for (let x = 0; x < width; x += 1) {
            const i = (width * y + x) * 4;
            mask[y * width + x] = isEyePixel(data[i], data[i + 1], data[i + 2], data[i + 3]) ? 1 : 0;
        }
    }

    const components = labelComponents(mask, width, height)
        .map((c) => bounds(c.pixels))
        .filter((c) => c.count >= 60 && c.count <= 1200)
        .filter((c) => c.rx >= 6 && c.rx <= 22 && c.ry >= 8 && c.ry <= 24)
        .sort((a, b) => a.cx - b.cx);

    const leftSeed = components[0];
    const rightSeed = components[components.length - 1];
    const left = leftSeed ? fitLid(leftSeed, data, width) : null;
    const right = rightSeed ? fitLid(rightSeed, data, width) : null;

    let skin = null;
    if (leftSeed) {
        const sx = Math.round(leftSeed.cx);
        for (let sy = Math.round(leftSeed.minY - 4); sy >= yMin - 20; sy -= 1) {
            if (sy < 0) break;
            const i = (width * sy + sx) * 4;
            const r = data[i];
            const g = data[i + 1];
            const b = data[i + 2];
            const lum = 0.299 * r + 0.587 * g + 0.114 * b;
            if (lum > 175 && r > g - 20) {
                skin = { hex: rgbHex(r, g, b) };
                break;
            }
        }
    }

    return { file, width, height, left, right, skin };
}

function rgbHex(r, g, b) {
    return `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

function round1(n) {
    return Math.round(n * 10) / 10;
}

for (const file of [
    'public/assets/images/bruno/bruno-stage1.png',
    'public/assets/images/bruno/bruno-stage2.png',
    'public/assets/images/bruno/bruno-stage4.png',
]) {
    console.log(JSON.stringify(analyze(file), null, 2));
}