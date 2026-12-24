import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { LaunchLoader } from '../components/layouts/launch-loader';
import { TevuLoader } from '../components/elements/tevu-loader';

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
    assert.match(mark, /width=\{221\.59\}/);
    assert.match(mark, /height=\{210\}/);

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
    assert.match(kpi, /flex flex-wrap items-start justify-between gap-2/);
    assert.match(kpi, /md:text-lg lg:text-xl/);
    assert.match(kpi, /shrink-0/);

    const loads = read('components/dashboard/fleet-overview/fleet-latest-loads.tsx');
    assert.match(loads, /useFillTableColumnWidths/);
    assert.match(loads, /ResizeObserver/);
    assert.match(loads, /COMPACT_LOADS_WIDTH_PX/);
    assert.match(loads, /Reset Defaults/);

    const css = read('styles/tailwind.css');
    assert.match(css, /\.fleet-chart-slot/);
    assert.match(css, /@container loads \(max-width: 639px\)/);
    assert.match(css, /@container kpi \(min-width: 560px\)/);
    assert.doesNotMatch(css, /@media \(min-width: 1024px\) \{\s*\.fleet-kpi-solo-grid/);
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

function fixtureHtml(css: string, sidebarOpen: boolean) {
    const shell = sidebarOpen ? 'collapsible-vertical toggle-sidebar' : 'collapsible-vertical';
    const sidebarWidth = sidebarOpen ? 260 : 100;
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
            <div class="fleet-span-main min-w-0 max-w-full">
              <div class="fleet-kpi">
                <div class="fleet-kpi-solo-grid">
                  ${['rate-per-mile', 'fuel-cost', 'cost-per-mile']
                      .map(
                          (id, index) => `<article class="panel relative flex h-full flex-col justify-between border !p-0" data-kpi-card="${id}">
                    <div class="flex flex-wrap items-start justify-between gap-2 px-3 pt-3 lg:px-4 lg:pt-4">
                      <div class="flex min-w-0 flex-1 items-center gap-2">
                        <div class="flex h-8 w-8 shrink-0"></div>
                        <div class="min-w-0">
                          <p class="truncate text-base font-extrabold md:text-lg lg:text-xl" data-kpi-figure>${index === 1 ? '$12.1K' : '$4.84/mi'}</p>
                          <h5 class="truncate text-xs">Rate per Mile</h5>
                        </div>
                      </div>
                      <div class="shrink-0"><button type="button" data-kpi-period class="inline-flex items-center gap-1 whitespace-nowrap text-xs">30 days</button></div>
                    </div>
                  </article>`,
                      )
                      .join('')}
                </div>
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
            <div class="fleet-span-main min-w-0 max-w-full overflow-hidden">
              <div class="fleet-loads panel min-w-0 max-w-full overflow-hidden !p-0">
                <div class="fleet-loads-table min-w-0 max-w-full px-4 pb-4">
                  <div class="min-w-0 max-w-full overflow-x-hidden" data-loads-table>
                    <table class="table-hover w-full table-fixed text-[13px]">
                      <thead><tr>
                        <th>Load #</th><th>Route</th><th>Status</th><th>Agent</th><th data-delivery-col>Delivery</th>
                        <th class="fleet-loads-optional">Miles</th>
                      </tr></thead>
                      <tbody><tr>
                        <td>DEMO-SAT</td><td>Nashville, TN → Jacksonville, FL</td><td>Delivered</td><td>DEM</td><td data-delivery-cell>Dec 26, 2026 · 4:00 PM</td>
                        <td class="fleet-loads-optional">100 mi</td>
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
            writeFileSync(htmlPath, fixtureHtml(css, viewport.sidebarOpen));
            const page = await browser.newPage({ viewport: { width: viewport.width, height: viewport.height } });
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
                const inside = (inner, outer) =>
                    Boolean(inner && outer && inner.getBoundingClientRect().right <= outer.getBoundingClientRect().right + 1 && inner.getBoundingClientRect().left >= outer.getBoundingClientRect().left - 1);
                return {
                    pageOverflow: doc.scrollWidth - doc.clientWidth,
                    profitChartInside: inside(profitChart, profit),
                    weeklyInside: inside(weekly, profit),
                    deliveryInside: inside(delivery, loads),
                    kpiOverlap,
                    weeklyDays: Array.from(document.querySelectorAll('[data-weekly-bars] span')).filter((node) => /Sun|Mon|Tue|Wed|Thu|Fri|Sat/.test(node.textContent || '')).length,
                };
            })()`) as {
                pageOverflow: number;
                profitChartInside: boolean;
                weeklyInside: boolean;
                deliveryInside: boolean;
                kpiOverlap: boolean;
                weeklyDays: number;
            };
            assert.equal(overflow.pageOverflow <= 1, true, `${viewport.name} page overflow ${overflow.pageOverflow}`);
            if (viewport.width >= 1024) {
                assert.equal(overflow.profitChartInside, true, `${viewport.name} profitability chart overflow`);
                assert.equal(overflow.weeklyInside, true, `${viewport.name} weekly profit overflow`);
                assert.equal(overflow.deliveryInside, true, `${viewport.name} delivery column overflow`);
                assert.equal(overflow.kpiOverlap, false, `${viewport.name} KPI value overlaps period`);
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
