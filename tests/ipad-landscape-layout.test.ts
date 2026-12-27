import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { LaunchLoader } from '../components/layouts/launch-loader';
import { TevuLoader } from '../components/elements/tevu-loader';
import {
    allocateLatestLoadsColumnWidths,
    latestLoadsDeliveryLabel,
    latestLoadsResponsiveColumnIds,
} from '../lib/fleet-overview/latest-loads-layout';

const root = process.cwd();

function read(relativePath: string) {
    return readFileSync(path.join(root, relativePath), 'utf8');
}

test('splash, loader, chart, KPI, and Latest Loads sources keep iPad landscape containment invariants', () => {
    const startup = read('lib/pwa/ipad-startup-images.ts');
    assert.match(startup, /landscapePortraitOrdered/);
    assert.match(startup, /landscapeSwapped/);
    assert.doesNotMatch(startup, /\$\{portraitOrdered\}, \$\{swapped\}/);
    assert.match(read('app/layout.tsx'), /APPLE_STARTUP_IMAGES/);

    const loader = read('components/elements/tevu-loader.tsx');
    assert.match(loader, /aspect-\[221\.59\/210\]/);
    assert.match(loader, /object-contain/);
    assert.doesNotMatch(loader, /w-full h-full/);
    const mark = read('components/brand/tevu-t-mark.tsx');
    assert.match(mark, /preserveAspectRatio="xMidYMid meet"/);
    assert.doesNotMatch(mark, /width=\{221\.59\}/);
    assert.doesNotMatch(mark, /height=\{210\}/);
    assert.match(mark, /tevuTMarkClassName/);
    assert.doesNotMatch(mark, /'h-auto w-auto/);
    assert.match(mark, /max-w-full shrink-0/);

    const charts = read('components/dashboard/fleet-overview/fleet-shared.tsx');
    assert.match(charts, /ResizeObserver/);
    assert.match(charts, /orientationchange/);
    assert.match(charts, /width=\{slotWidth\}/);
    assert.match(charts, /fleet-chart-slot/);
    assert.match(charts, /overflow-hidden/);

    const profit = read('components/dashboard/fleet-overview/fleet-profitability.tsx');
    assert.match(profit, /overflow-hidden/);
    assert.match(profit, /min-w-0/);

    const kpi = read('components/dashboard/fleet-overview/fleet-kpi-row.tsx');
    assert.match(kpi, /fleet-kpi-solo-head/);
    assert.match(kpi, /md:text-lg lg:text-xl/);
    assert.match(kpi, /shrink-0/);
    assert.doesNotMatch(kpi, /truncate text-base font-extrabold/);
    assert.doesNotMatch(kpi, /<h5 className="truncate text-xs/);

    const loads = read('components/dashboard/fleet-overview/fleet-latest-loads.tsx');
    assert.match(loads, /useFillTableColumnWidths/);
    assert.match(loads, /ResizeObserver/);
    assert.match(read('lib/fleet-overview/latest-loads-layout.ts'), /LATEST_LOADS_COMPACT_WIDTH_PX/);
    assert.match(loads, /latestLoadsResponsiveColumnIds/);
    assert.match(loads, /allocateLatestLoadsColumnWidths/);
    assert.match(loads, /Reset Defaults/);

    const css = read('styles/tailwind.css');
    assert.match(css, /\.fleet-chart-slot/);
    assert.match(css, /@container loads \(max-width: 639px\)/);
    assert.match(css, /@container kpi \(min-width: 560px\)/);
    assert.match(css, /@container kpi \(max-width: 683px\)/);
    assert.match(css, /\.fleet-kpi-solo-figure/);
    assert.doesNotMatch(css, /@media \(min-width: 1024px\) \{\s*\.fleet-kpi-solo-grid/);
    assert.doesNotMatch(css, /\.fleet-loads-route \{\s*display:\s*none/);
});

test('Latest Loads responsive columns and widths ignore hidden Route space', () => {
    const defaults = ['loadNumber', 'route', 'status', 'agent', 'deliveryLabel', 'loadedMiles', 'grossCents', 'rpm', 'truckLabel', 'driverName'];
    assert.deepEqual(latestLoadsResponsiveColumnIds(defaults, 430, true), ['loadNumber', 'status', 'agent', 'deliveryLabel']);
    assert.deepEqual(latestLoadsResponsiveColumnIds(defaults, 560, true), ['loadNumber', 'route', 'status', 'agent', 'deliveryLabel']);
    assert.equal(latestLoadsDeliveryLabel('Dec 26, 2026 · 4:00 PM', 430), 'Dec 26 · 4:00 PM');
    assert.equal(latestLoadsDeliveryLabel('Dec 26, 2026 · 4:00 PM', 732), 'Dec 26, 2026 · 4:00 PM');

    for (const width of [400, 430, 520, 556]) {
        const columns = latestLoadsResponsiveColumnIds(defaults, width, true);
        const preferred = Object.fromEntries(columns.map((id) => [id, 120]));
        const fitted = allocateLatestLoadsColumnWidths(width, columns, preferred);
        const sum = columns.reduce((total, id) => total + fitted[id], 0);
        assert.equal(sum, width, `widths sum to container at ${width}`);
        assert.equal(columns.includes('route'), width > 500);
        if (!columns.includes('route')) {
            assert.ok(fitted.loadNumber >= 96, `load number floor at ${width}`);
            assert.ok(fitted.agent >= 60, `agent floor at ${width}`);
            assert.ok(fitted.deliveryLabel >= 100, `delivery floor at ${width}`);
        }
    }
});

test('launch loader mark keeps the Option 1 aspect ratio in markup', () => {
    const html = renderToStaticMarkup(createElement(LaunchLoader));
    assert.match(html, /preserveAspectRatio="xMidYMid meet"/);
    assert.match(html, /aspect-\[221\.59\/210\]/);
    const fullscreen = renderToStaticMarkup(createElement(TevuLoader, { fullscreen: true, size: 'lg' }));
    assert.match(fullscreen, /h-16 w-auto/);
    assert.doesNotMatch(fullscreen, /w-full h-full/);
});

async function compileCss() {
    const { execFile } = await import('node:child_process');
    const { promisify } = await import('node:util');
    const execFileAsync = promisify(execFile);
    const outDir = path.join(root, '.tmp/ipad-landscape');
    mkdirSync(outDir, { recursive: true });
    const outFile = path.join(outDir, 'tailwind.css');
    await execFileAsync('npx', ['tailwindcss', '-i', './styles/tailwind.css', '-o', outFile], { cwd: root });
    return readFileSync(outFile, 'utf8');
}

function estimateLoadsTableWidth(viewportWidth: number, sidebarOpen: boolean) {
    const sidebarWidth = sidebarOpen ? 260 : 100;
    const padding = viewportWidth >= 640 ? 32 : 24;
    const fleet = Math.max(0, viewportWidth - sidebarWidth - padding);
    let main = fleet;
    if (viewportWidth >= 1024 && fleet >= 680 && fleet <= 919) {
        main = fleet - 280 - 20;
    } else if (fleet >= 920) {
        main = fleet - 360 - 20;
    }
    return Math.max(280, Math.round(main - 32));
}

function fixtureHtml(css: string, sidebarOpen: boolean, viewportWidth: number, measuredLoadsWidth?: number) {
    const shell = sidebarOpen ? 'collapsible-vertical toggle-sidebar' : 'collapsible-vertical';
    const sidebarWidth = sidebarOpen ? 260 : 100;
    const loadsWidth = measuredLoadsWidth && measuredLoadsWidth > 0 ? measuredLoadsWidth : estimateLoadsTableWidth(viewportWidth, sidebarOpen);
    const loadColumns = latestLoadsResponsiveColumnIds(
        ['loadNumber', 'route', 'status', 'agent', 'deliveryLabel', 'loadedMiles'],
        loadsWidth,
        true,
    );
    const loadWidths = allocateLatestLoadsColumnWidths(
        loadsWidth,
        loadColumns,
        Object.fromEntries(loadColumns.map((id) => [id, 120])),
    );
    const loadLabels: Record<string, string> = {
        loadNumber: 'Load #',
        route: 'Route',
        status: 'Status',
        agent: 'Agent',
        deliveryLabel: 'Delivery',
        loadedMiles: 'Miles',
    };
    const loadCells: Record<string, string> = {
        loadNumber: 'DEMO-INROUTE',
        route: 'Nashville, TN → Jacksonville, FL',
        status: 'Delivered',
        agent: 'DEM',
        deliveryLabel: latestLoadsDeliveryLabel('Dec 26, 2026 · 4:00 PM', loadsWidth),
        loadedMiles: '100 mi',
    };
    return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/>
<style>${css}
body { margin: 0; }
.sidebar { width: ${sidebarWidth}px !important; transform: none !important; }
.main-content { width: calc(100% - ${sidebarWidth}px) !important; margin-left: ${sidebarWidth}px !important; }
</style></head>
<body>
<div class="main-section ${shell} relative w-full">
  <div class="main-container min-h-screen w-full min-w-0 max-w-full overflow-x-clip">
    <nav class="sidebar fixed left-0 top-0 bottom-0 z-50 h-full bg-white"></nav>
    <div class="main-content flex min-h-screen flex-col">
      <main class="px-3 pb-5 pt-5 sm:px-4 sm:pb-6 sm:pt-6 xl:p-6">
        <div class="fleet-overview">
          <div class="fleet-overview-grid">
            <div class="fleet-upper min-w-0 max-w-full">
            <div class="fleet-span-main flex min-w-0 max-w-full flex-col gap-5">
              <div class="fleet-kpi">
                <div class="fleet-kpi-solo-grid">
                  ${[
                      { id: 'rate-per-mile', figure: '$4.84/mi', label: 'Rate per Mile' },
                      { id: 'fuel-cost', figure: '$12.1K', label: 'Fuel Cost' },
                      { id: 'cost-per-mile', figure: '$1.02/mi', label: 'Cost per Mile' },
                  ]
                      .map(
                          (card) => `<article class="panel relative flex h-full flex-col justify-between border !p-0" data-kpi-card="${card.id}">
                    <div class="fleet-kpi-solo-head px-3 pt-3 lg:px-4 lg:pt-4">
                      <div class="fleet-kpi-solo-icon flex h-8 w-8 shrink-0"></div>
                      <div class="fleet-kpi-solo-copy">
                        <p class="fleet-kpi-solo-figure text-base font-extrabold md:text-lg lg:text-xl" data-kpi-figure>${card.figure}</p>
                        <h5 class="fleet-kpi-solo-label text-xs" data-kpi-label>${card.label}</h5>
                      </div>
                      <div class="fleet-kpi-solo-period shrink-0"><button type="button" data-kpi-period class="inline-flex items-center gap-1 whitespace-nowrap text-xs">30 days</button></div>
                    </div>
                  </article>`,
                      )
                      .join('')}
                </div>
              </div>
              <div class="fleet-split">
                <div class="fleet-span-map panel" style="min-height:120px"><h5>Profit Map</h5></div>
                <div class="fleet-span-revenue panel" style="min-height:80px"><h5>Revenue</h5></div>
                <div class="fleet-span-stats panel" style="min-height:80px"><h5>Stats</h5></div>
              </div>
            </div>
            <div class="fleet-span-side min-w-0 max-w-full overflow-hidden">
              <div class="fleet-profit panel flex h-full min-w-0 max-w-full flex-col overflow-hidden !p-0">
                <div class="px-5">
                  <div class="fleet-chart-slot min-w-0 w-full max-w-full overflow-hidden" data-chart="profitability">
                    <svg data-chart-svg="profitability" class="block h-11 w-full max-w-full" viewBox="0 0 640 44" preserveAspectRatio="none"><path d="M0 30 C 80 10, 160 40, 240 18 S 400 8, 640 22" fill="none" stroke="#2889fe" stroke-width="2"/></svg>
                  </div>
                </div>
                <div class="px-5 pb-1 pt-4">
                  <div class="relative min-w-0 max-w-full overflow-hidden">
                    <div class="fleet-chart-slot min-w-0 w-full max-w-full overflow-hidden" data-chart="weekly">
                      <div data-weekly-bars class="flex h-40 w-full max-w-full items-end justify-between gap-1 overflow-hidden">
                        ${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day) => `<div class="flex min-w-0 flex-1 flex-col items-center"><span class="w-full max-w-[2.5rem] rounded bg-primary" style="height:${day === 'Sun' ? 8 : 72}px"></span><span class="text-[11px]">${day}</span></div>`).join('')}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
            </div>
            <div class="fleet-span-full w-full min-w-0 max-w-full overflow-hidden">
              <div class="fleet-loads panel min-w-0 max-w-full overflow-hidden !p-0">
                <div class="fleet-loads-table min-w-0 max-w-full px-4 pb-4">
                  <div class="min-w-0 max-w-full overflow-x-hidden" data-loads-table>
                    <table class="table-hover w-full table-fixed text-[13px] [&_td]:px-2 [&_th]:px-2">
                      <colgroup>
                        ${loadColumns.map((id) => `<col style="width:${((loadWidths[id] / loadsWidth) * 100).toFixed(2)}%" />`).join('')}
                      </colgroup>
                      <thead><tr>
                        ${loadColumns.map((id) => `<th data-load-col="${id}" class="whitespace-nowrap">${loadLabels[id]}</th>`).join('')}
                      </tr></thead>
                      <tbody><tr>
                        ${loadColumns
                            .map((id) => `<td data-load-cell="${id}" class="whitespace-nowrap"${id === 'deliveryLabel' ? ' data-delivery-cell' : ''}>${loadCells[id]}</td>`)
                            .join('')}
                      </tr></tbody>
                    </table>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  </div>
</div>
</body></html>`;
}

test('playwright: iPad landscape, desktop, and iPhone keep dashboard cards inside the viewport', async () => {
    const { chromium } = await import('playwright');
    const css = await compileCss();
    const outDir = path.join(root, '.tmp/ipad-landscape');
    mkdirSync(outDir, { recursive: true });

    const viewports = [
        { name: 'ipad-1024-open', width: 1024, height: 768, sidebarOpen: true },
        { name: 'ipad-1024-collapsed', width: 1024, height: 768, sidebarOpen: false },
        { name: 'ipad-1180-open', width: 1180, height: 820, sidebarOpen: true },
        { name: 'ipad-1180-collapsed', width: 1180, height: 820, sidebarOpen: false },
        { name: 'ipad-1194-open', width: 1194, height: 834, sidebarOpen: true },
        { name: 'ipad-1194-collapsed', width: 1194, height: 834, sidebarOpen: false },
        { name: 'desktop-1440', width: 1440, height: 900, sidebarOpen: true },
        { name: 'iphone-390', width: 390, height: 844, sidebarOpen: false },
    ];

    const browser = await chromium.launch();
    try {
        for (const viewport of viewports) {
            const htmlPath = path.join(outDir, `${viewport.name}.html`);
            writeFileSync(htmlPath, fixtureHtml(css, viewport.sidebarOpen, viewport.width));
            const page = await browser.newPage({ viewport: { width: viewport.width, height: viewport.height } });
            await page.goto(`file://${htmlPath}`);
            const measuredLoadsWidth = (await page.evaluate(`(() => {
                const loads = document.querySelector('[data-loads-table]');
                return loads ? loads.clientWidth : 0;
            })()`)) as number;
            writeFileSync(htmlPath, fixtureHtml(css, viewport.sidebarOpen, viewport.width, measuredLoadsWidth));
            await page.goto(`file://${htmlPath}`);
            const overflow = await page.evaluate(`(() => {
                const doc = document.documentElement;
                const profit = document.querySelector('.fleet-profit');
                const profitChart = document.querySelector('[data-chart="profitability"]');
                const weekly = document.querySelector('[data-chart="weekly"]');
                const loads = document.querySelector('[data-loads-table]');
                const delivery = document.querySelector('[data-delivery-cell]');
                const kpiCards = Array.from(document.querySelectorAll('[data-kpi-card]'));
                const kpiOverlap = kpiCards.some((card) => {
                    const figure = card.querySelector('[data-kpi-figure]');
                    const period = card.querySelector('[data-kpi-period]');
                    if (!figure || !period) return true;
                    const a = figure.getBoundingClientRect();
                    const b = period.getBoundingClientRect();
                    return !(a.right <= b.left + 0.5 || b.right <= a.left + 0.5 || a.bottom <= b.top + 0.5 || b.bottom <= a.top + 0.5);
                });
                const kpiTruncated = kpiCards.some((card) => {
                    const figure = card.querySelector('[data-kpi-figure]');
                    const label = card.querySelector('[data-kpi-label]');
                    if (!figure || !label) return true;
                    return figure.scrollWidth > figure.clientWidth + 1 || label.scrollWidth > label.clientWidth + 1;
                });
                const kpiText = kpiCards.map((card) => ({
                    figure: (card.querySelector('[data-kpi-figure]') || {}).textContent || '',
                    label: (card.querySelector('[data-kpi-label]') || {}).textContent || '',
                }));
                const loadHeaders = Array.from(document.querySelectorAll('[data-load-col]'));
                const loadHeaderClipped = loadHeaders.some((header) => header.scrollWidth > header.clientWidth + 1);
                const deliveryCell = document.querySelector('[data-delivery-cell]');
                const deliveryClipped = Boolean(deliveryCell && deliveryCell.scrollWidth > deliveryCell.clientWidth + 1);
                const table = loads ? loads.querySelector('table') : null;
                const tableGap = table && loads ? loads.getBoundingClientRect().right - table.getBoundingClientRect().right : 0;
                const routeHeader = document.querySelector('[data-load-col="route"]');
                const inside = (inner, outer) =>
                    Boolean(inner && outer && inner.getBoundingClientRect().right <= outer.getBoundingClientRect().right + 1 && inner.getBoundingClientRect().left >= outer.getBoundingClientRect().left - 1);
                return {
                    pageOverflow: doc.scrollWidth - doc.clientWidth,
                    profitChartInside: inside(profitChart, profit),
                    weeklyInside: inside(weekly, profit),
                    deliveryInside: inside(delivery, loads),
                    kpiOverlap,
                    kpiTruncated,
                    kpiText,
                    loadHeaderClipped,
                    deliveryClipped,
                    tableGap,
                    routeVisible: Boolean(routeHeader),
                    weeklyDays: Array.from(document.querySelectorAll('[data-weekly-bars] span')).filter((node) => /Sun|Mon|Tue|Wed|Thu|Fri|Sat/.test(node.textContent || '')).length,
                };
            })()`) as {
                pageOverflow: number;
                profitChartInside: boolean;
                weeklyInside: boolean;
                deliveryInside: boolean;
                kpiOverlap: boolean;
                kpiTruncated: boolean;
                kpiText: Array<{ figure: string; label: string }>;
                loadHeaderClipped: boolean;
                deliveryClipped: boolean;
                tableGap: number;
                routeVisible: boolean;
                weeklyDays: number;
            };
            assert.equal(overflow.pageOverflow <= 1, true, `${viewport.name} page overflow ${overflow.pageOverflow}`);
            if (viewport.width >= 1024) {
                assert.equal(overflow.profitChartInside, true, `${viewport.name} profitability chart overflow`);
                assert.equal(overflow.weeklyInside, true, `${viewport.name} weekly profit overflow`);
                assert.equal(overflow.deliveryInside, true, `${viewport.name} delivery column overflow`);
                assert.equal(overflow.kpiOverlap, false, `${viewport.name} KPI value overlaps period`);
                assert.equal(overflow.kpiTruncated, false, `${viewport.name} KPI value or label truncated`);
                assert.deepEqual(
                    overflow.kpiText,
                    [
                        { figure: '$4.84/mi', label: 'Rate per Mile' },
                        { figure: '$12.1K', label: 'Fuel Cost' },
                        { figure: '$1.02/mi', label: 'Cost per Mile' },
                    ],
                    `${viewport.name} KPI copy`,
                );
                assert.equal(overflow.loadHeaderClipped, false, `${viewport.name} Latest Loads header clipped`);
                assert.equal(overflow.deliveryClipped, false, `${viewport.name} delivery value clipped`);
                assert.equal(overflow.tableGap <= 2, true, `${viewport.name} Latest Loads dead space ${overflow.tableGap}`);
                assert.equal(overflow.weeklyDays, 7, `${viewport.name} weekly days`);
            }
            await page.close();
        }

        const loaderPage = await browser.newPage({ viewport: { width: 1194, height: 834 } });
        const loaderHtml = `<!DOCTYPE html><html><head><style>
          .aspect-\\[221\\.59\\/210\\] { aspect-ratio: 221.59 / 210; }
          .h-16 { height: 4rem; }
          .w-auto { width: auto; }
          .max-w-full { max-width: 100%; }
          svg { display: block; }
        </style></head><body>${renderToStaticMarkup(createElement(LaunchLoader))}</body></html>`;
        const loaderPath = path.join(outDir, 'loader.html');
        writeFileSync(loaderPath, loaderHtml);
        await loaderPage.goto(`file://${loaderPath}`);
        const ratio = await loaderPage.evaluate(`(() => {
            const svg = document.querySelector('[data-tevu-t-mark]');
            if (!svg) return 0;
            const box = svg.getBoundingClientRect();
            return box.height > 0 ? box.width / box.height : 0;
        })()`) as number;
        assert.equal(Math.abs(ratio - 221.59 / 210) < 0.03, true, `loader mark aspect ${ratio}`);
        await loaderPage.close();
    } finally {
        await browser.close();
    }
});
