import { mkdirSync, readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import React, { createElement } from 'react';

globalThis.React = React;
import { renderToStaticMarkup } from 'react-dom/server';
import FleetFuelMpgSnapshotModule from '../components/dashboard/fleet-overview/fleet-fuel-mpg-snapshot.tsx';

const FleetFuelMpgSnapshot = FleetFuelMpgSnapshotModule.default ?? FleetFuelMpgSnapshotModule;

const repoRoot = process.cwd();
const outDir = '/opt/cursor/artifacts/fuel-mpg-snapshot-screens';
mkdirSync(outDir, { recursive: true });

const cssDir = path.join(repoRoot, '.next/static/css');
const cssFiles = readdirSync(cssDir).filter((name) => name.endsWith('.css'));
if (cssFiles.length === 0) {
    throw new Error('Run npm run build before capturing fuel snapshot screens.');
}
const cssInline = cssFiles.map((name) => readFileSync(path.join(cssDir, name), 'utf8')).join('\n');

function demoSlice() {
    return {
        gallons: 412,
        avgPricePerGallon: 3.79,
        mpg: 7.1,
        fuelSpendCents: 156_100,
        grossRevenueCents: 628_500,
        fuelCostSharePct: 24.8,
        nationalAvgPerGallon: 3.94,
        vsNationalCents: -15,
        nationalPeriodDeltaCents: -4,
        nationalTrend: 'down',
        sparklineNational: [4.02, 3.99, 3.97, 3.95, 3.94, 3.93, 3.92, 3.94],
        sparklineCompany: [3.85, 3.82, 3.8, 3.78, 3.79, 3.77, 3.79, 3.79],
    };
}

const slice = demoSlice();
const snapshot = {
    byPeriod: {
        week: slice,
        month: { ...slice, nationalPeriodDeltaCents: -6 },
        last_month: { ...slice, nationalPeriodDeltaCents: 2, nationalTrend: 'up' },
        '30_days': slice,
        ytd: { ...slice, nationalPeriodDeltaCents: -12 },
    },
};

const widgetHtml = renderToStaticMarkup(createElement(FleetFuelMpgSnapshot, { snapshot }));

function profitabilityShell(inner, { dark, width, sidebar }) {
    const sidebarCol = sidebar
        ? `<aside class="hidden w-[260px] shrink-0 border-r border-[#e0e6ed] bg-white dark:border-[#1b2e4b] dark:bg-[#0e1726] lg:block"><div class="p-4 text-xs font-semibold text-[#888ea8]">Sidebar</div></aside>`
        : '';
    const darkClass = dark ? 'dark' : '';
    return `<!DOCTYPE html><html class="${darkClass}"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" /><style>${cssInline}</style></head>
<body class="bg-[#fafafa] text-black dark:bg-[#060818] dark:text-white-light">
<div class="flex min-h-screen">
${sidebarCol}
<main class="min-w-0 flex-1 p-4 lg:p-6">
<div class="mx-auto" style="max-width:${width}px">
<div class="panel fleet-profit flex h-full min-w-0 flex-col border border-[#e0e6ed] !p-0 shadow-[0_2px_6px_rgba(0,0,0,0.04)] dark:border-[#1b2e4b]">
<div class="border-t border-white-light px-5 py-4 dark:border-[#1b2e4b]">${inner}</div>
<div class="fleet-docs-inline mt-auto border-t border-[#ebedf2] px-5 py-4 dark:border-[#1b2e4b]"><h6 class="mb-2 text-[15px] font-bold">Recent Documents</h6><p class="text-xs text-[#888ea8]">Placeholder row</p></div>
</div>
</div>
</main>
</div>
</body></html>`;
}

const configs = [
    { name: 'desktop-1440-sidebar-light', width: 1440, viewport: { width: 1440, height: 900 }, dark: false, sidebar: true, contentWidth: 420 },
    { name: 'desktop-1280-sidebar-light', width: 1280, viewport: { width: 1280, height: 900 }, dark: false, sidebar: true, contentWidth: 400 },
    { name: 'ipad-768-light', width: 768, viewport: { width: 768, height: 1024 }, dark: false, sidebar: false, contentWidth: 720 },
    { name: 'mobile-390-light', width: 390, viewport: { width: 390, height: 844 }, dark: false, sidebar: false, contentWidth: 358 },
    { name: 'desktop-1440-sidebar-dark', width: 1440, viewport: { width: 1440, height: 900 }, dark: true, sidebar: true, contentWidth: 420 },
    { name: 'mobile-390-dark', width: 390, viewport: { width: 390, height: 844 }, dark: true, sidebar: false, contentWidth: 358 },
];

async function main() {
    const { chromium } = await import('playwright');
    const browser = await chromium.launch({ headless: true });
    for (const cfg of configs) {
        const html = profitabilityShell(widgetHtml, cfg);
        const htmlPath = path.join(outDir, `${cfg.name}.html`);
        const pngPath = path.join(outDir, `${cfg.name}.png`);
        writeFileSync(htmlPath, html);
        const page = await browser.newPage({ viewport: cfg.viewport });
        await page.goto(`file://${htmlPath}`, { waitUntil: 'load' });
        await page.screenshot({ path: pngPath, fullPage: true });
        await page.close();
        if (!existsSync(pngPath)) {
            throw new Error(`Missing screenshot ${cfg.name}`);
        }
    }
    await browser.close();
    console.log(`Wrote ${configs.length} screenshots under ${outDir}`);
}

main().catch((error) => {
    console.error(error);
    process.exit(1);
});