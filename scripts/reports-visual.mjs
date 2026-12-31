/** Capture Reports screenshots from the visual fixture. Run after `npm run build`. */
import { mkdirSync, readdirSync, readFileSync, writeFileSync, copyFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'node:http';
import { chromium } from 'playwright';
import * as esbuild from 'esbuild';
import { PDFDocument } from 'pdf-lib';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = '/opt/cursor/artifacts';
const storeDir = '/cursor/stores/self/artifacts';
mkdirSync(outDir, { recursive: true });
mkdirSync(storeDir, { recursive: true });

const cssDir = path.join(root, '.next/static/css');
const cssFiles = readdirSync(cssDir).filter((name) => name.endsWith('.css'));
if (cssFiles.length === 0) {
    throw new Error('Run npm run build before capturing Reports screens.');
}
const cssInline = cssFiles.map((name) => readFileSync(path.join(cssDir, name), 'utf8')).join('\n');

const bundlePath = path.join(outDir, 'reports-visual.js');
await esbuild.build({
    absWorkingDir: root,
    entryPoints: [path.join(root, 'scripts/reports-visual-entry.tsx')],
    bundle: true,
    outfile: bundlePath,
    format: 'iife',
    jsx: 'automatic',
    platform: 'browser',
    alias: {
        '@': root,
        'next/link': path.join(root, 'scripts/reports-visual-mocks/next-link.tsx'),
        'next/navigation': path.join(root, 'scripts/reports-visual-mocks/next-navigation.ts'),
        'next/dynamic': path.join(root, 'scripts/reports-visual-mocks/next-dynamic.tsx'),
    },
    loader: { '.png': 'file', '.svg': 'file', '.webp': 'file' },
    define: { 'process.env.NODE_ENV': '"production"' },
});

const html = `<!DOCTYPE html>
<html lang="en" dir="ltr">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <style>${cssInline}</style>
</head>
<body class="bg-[#fafafa] text-black">
  <div id="root"></div>
  <script src="/reports-visual.js"></script>
</body>
</html>`;

const server = createServer((req, res) => {
    if (req.url?.startsWith('/reports-visual.js')) {
        res.writeHead(200, { 'content-type': 'application/javascript' });
        res.end(readFileSync(bundlePath));
        return;
    }
    res.writeHead(200, { 'content-type': 'text/html' });
    res.end(html);
});
await new Promise((resolve) => server.listen(4177, '127.0.0.1', resolve));

const browser = await chromium.launch();

async function capture(name, { width, height, view, after }) {
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2 });
    const page = await context.newPage();
    await page.goto(`http://127.0.0.1:4177/?view=${view}`, { waitUntil: 'networkidle' });
    await page.waitForSelector(view === 'print' ? '[data-print-preview]' : '[data-reports-page]', { timeout: 15000 });
    await page.waitForTimeout(1200);
    if (after) {
        await after(page);
    }
    const pngPath = path.join(outDir, name);
    await page.screenshot({ path: pngPath, fullPage: true });
    copyFileSync(pngPath, path.join(storeDir, name));
    await context.close();
    return pngPath;
}

const shots = [];
shots.push(await capture('reports-overview-1440.png', { width: 1440, height: 1100, view: 'overview' }));
shots.push(await capture('reports-overview-390.png', { width: 390, height: 844, view: 'overview' }));
shots.push(await capture('reports-settlements-annual-1440.png', { width: 1440, height: 1100, view: 'settlements' }));
shots.push(
    await capture('reports-export-menu-1440.png', {
        width: 1440,
        height: 1100,
        view: 'overview',
        after: async (page) => {
            await page.click('[data-export-toggle]');
            await page.waitForSelector('[data-export-menu]');
        },
    }),
);
shots.push(await capture('reports-print-preview-1440.png', { width: 1440, height: 1100, view: 'print' }));

await browser.close();
server.close();

const { reportsVisualSnapshot } = await import('../lib/reports/visual-fixture.ts');
const { buildReportPdfBytes } = await import('../lib/reports/pdf.ts');
const snapshot = reportsVisualSnapshot({ week: '2026-12-21' });
const pdfBytes = await buildReportPdfBytes({ snapshot, paper: 'letter' });
const pdfPath = path.join(outDir, 'reports-letter.pdf');
writeFileSync(pdfPath, pdfBytes);
copyFileSync(pdfPath, path.join(storeDir, 'reports-letter.pdf'));

const pdf = await PDFDocument.load(pdfBytes);
const pageCount = pdf.getPageCount();
const pngFromPdf = path.join(outDir, 'reports-pdf-page-1.png');
const { spawnSync } = await import('node:child_process');
const rendered = spawnSync('pdftoppm', ['-png', '-f', '1', '-l', '1', '-r', '144', pdfPath, path.join(outDir, 'reports-pdf-page')], { encoding: 'utf8' });
if (rendered.status !== 0) {
    const fallback = await chromium.launch();
    const context = await fallback.newContext({ viewport: { width: 900, height: 1200 } });
    const page = await context.newPage();
    await page.goto(`file://${pdfPath}`, { waitUntil: 'load' });
    await page.screenshot({ path: pngFromPdf, fullPage: true });
    await fallback.close();
} else if (existsSync(path.join(outDir, 'reports-pdf-page-1.png'))) {
    copyFileSync(path.join(outDir, 'reports-pdf-page-1.png'), path.join(storeDir, 'reports-pdf-page-1.png'));
} else if (existsSync(path.join(outDir, 'reports-pdf-page-01.png'))) {
    copyFileSync(path.join(outDir, 'reports-pdf-page-01.png'), pngFromPdf);
    copyFileSync(pngFromPdf, path.join(storeDir, 'reports-pdf-page-1.png'));
}

console.log(JSON.stringify({ shots, pdfPath, pageCount, pngFromPdf }, null, 2));
