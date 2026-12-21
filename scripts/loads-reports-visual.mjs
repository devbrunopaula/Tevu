/** node --import tsx --import ./scripts/ignore-css-register.mjs scripts/loads-reports-visual.mjs */
import { writeFileSync, mkdirSync, readdirSync, readFileSync, existsSync, copyFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import React, { createElement } from 'react';

globalThis.React = React;
import { renderToStaticMarkup } from 'react-dom/server';
import { chromium, devices } from 'playwright';
import sidebarModule from '../components/layouts/sidebar.tsx';
import reportsBoardModule from '../components/loads/reports-board.tsx';
import { COST_PROFILE_DEFAULTS } from '../lib/cost-profile/defaults.ts';
import { LOADS_VISUAL_FIXTURE_TENANT_ID, LOADS_VISUAL_FIXTURE_USER_ID } from '../lib/loads/visual-fixture-loads.ts';
import store from '../store/index.tsx';
import { Provider } from 'react-redux';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime.js';
import { PathnameContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime.js';

const Sidebar = sidebarModule.default ?? sidebarModule;
const ReportsBoard = reportsBoardModule.ReportsBoard ?? reportsBoardModule.default;
const reduxStore = 'getState' in store ? store : store.default;
const router = { back() {}, forward() {}, refresh() {}, push() {}, replace() {}, prefetch() {} };

const owner = {
    name: 'Ada Owner',
    email: 'ada@tevu.app',
    role: 'tenant_owner',
    roleLabel: 'BCO Tenant Owner',
    avatarUrl: null,
};

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = '/opt/cursor/artifacts/loads-reports-screens';
const storeDir = '/cursor/stores/self/artifacts/loads-reports-screens';
mkdirSync(outDir, { recursive: true });
mkdirSync(storeDir, { recursive: true });

const cssDir = path.join(root, '.next/static/css');
const cssFiles = readdirSync(cssDir).filter((name) => name.endsWith('.css'));
if (cssFiles.length === 0) {
    throw new Error('Run npm run build before capturing Reports screens.');
}
const cssInline = cssFiles.map((name) => readFileSync(path.join(cssDir, name), 'utf8')).join('\n');

function wrap(node) {
    return createElement(
        PathnameContext.Provider,
        { value: '/loads/reports' },
        createElement(AppRouterContext.Provider, { value: router }, createElement(Provider, { store: reduxStore }, node)),
    );
}

function visualLoad(patch) {
    return {
        loadNumber: patch.id,
        status: 'delivered',
        agentCode: 'HEM',
        driverName: 'Alex',
        dispatchStatus: 'confirmed',
        originCity: 'Austin',
        originState: 'TX',
        destinationCity: 'Dallas',
        destinationState: 'TX',
        pickupDate: '2026-12-10',
        deliveryDate: '2026-12-12',
        pickupAt: null,
        deliveryAt: '2026-12-12T15:00:00',
        loadedMiles: 1000,
        deadheadMiles: 100,
        linehaulCents: 200000,
        fscCents: 0,
        accessorialsCents: 0,
        bcoSharePercent: 100,
        bcoGrossCents: 200000,
        rpm: 2,
        brokerOrAgent: null,
        referenceNumber: null,
        poNumber: null,
        truckNumber: 'TRK-104',
        trailerNumber: null,
        customerName: null,
        stopCount: null,
        stops: [],
        hasPod: true,
        rateConfirmationId: null,
        documents: [],
        createdAt: '2026-12-10T10:00:00Z',
        updatedAt: '2026-12-12T15:00:00Z',
        ...patch,
    };
}

const fixtureLoads = [
    visualLoad({ id: '104-a', truckNumber: 'TRK-104', loadedMiles: 1100, deadheadMiles: 130, bcoGrossCents: 307000 }),
    visualLoad({ id: '104-b', truckNumber: 'TRK-104', loadedMiles: 980, deadheadMiles: 140, bcoGrossCents: 307000 }),
    visualLoad({ id: '104-c', truckNumber: 'TRK-104', loadedMiles: 1020, deadheadMiles: 120, bcoGrossCents: 307000 }),
    visualLoad({ id: '104-d', truckNumber: 'TRK-104', loadedMiles: 990, deadheadMiles: 110, bcoGrossCents: 307000 }),
    visualLoad({ id: '104-e', truckNumber: 'TRK-104', loadedMiles: 1010, deadheadMiles: 125, bcoGrossCents: 307000 }),
    visualLoad({ id: '104-f', truckNumber: 'TRK-104', loadedMiles: 1080, deadheadMiles: 155, bcoGrossCents: 307000 }),
    visualLoad({ id: '208-a', truckNumber: 'TRK-208', loadedMiles: 1080, deadheadMiles: 130, bcoGrossCents: 312800 }),
    visualLoad({ id: '208-b', truckNumber: 'TRK-208', loadedMiles: 1060, deadheadMiles: 140, bcoGrossCents: 312800 }),
    visualLoad({ id: '208-c', truckNumber: 'TRK-208', loadedMiles: 1100, deadheadMiles: 120, bcoGrossCents: 312800 }),
    visualLoad({ id: '208-d', truckNumber: 'TRK-208', loadedMiles: 1040, deadheadMiles: 115, bcoGrossCents: 312800 }),
    visualLoad({ id: '208-e', truckNumber: 'TRK-208', loadedMiles: 1080, deadheadMiles: 135, bcoGrossCents: 312800 }),
    visualLoad({ id: '312-a', truckNumber: 'TRK-312', loadedMiles: 1080, deadheadMiles: 140, bcoGrossCents: 293333 }),
    visualLoad({ id: '312-b', truckNumber: 'TRK-312', loadedMiles: 1100, deadheadMiles: 150, bcoGrossCents: 293333 }),
    visualLoad({ id: '312-c', truckNumber: 'TRK-312', loadedMiles: 1060, deadheadMiles: 130, bcoGrossCents: 293334 }),
];

const sidebarHtml = renderToStaticMarkup(wrap(createElement(Sidebar, { account: owner })));

function layoutBucketForWidth(width) {
    return width >= 1200 ? 'desktop' : 'tablet';
}

function estimateTableContainerWidth(width, sidebarOpen) {
    const lg = width >= 1024;
    const sidebar = sidebarOpen ? (lg ? 260 : width >= 768 ? 260 : 0) : lg ? 72 : width >= 768 ? 78 : 0;
    const outerPad = width >= 1280 ? 48 : width >= 640 ? 32 : 24;
    const panelPad = width >= 1280 ? 40 : 24;
    return Math.max(320, Math.round(width - sidebar - outerPad * 2 - panelPad * 2));
}

function renderReportsHtml(fixture) {
    return renderToStaticMarkup(
        wrap(
            createElement(ReportsBoard, {
                loads: fixtureLoads,
                purchases: [],
                costProfile: COST_PROFILE_DEFAULTS,
                fallbackTruckUnit: null,
                error: null,
                hasCarrier: true,
                tenantId: LOADS_VISUAL_FIXTURE_TENANT_ID,
                userId: LOADS_VISUAL_FIXTURE_USER_ID,
                ssrLayoutBucket: layoutBucketForWidth(fixture.width),
                ssrTableContainerWidth: estimateTableContainerWidth(fixture.width, fixture.sidebarOpen),
                visualInlineChrome: true,
            }),
        ),
    );
}

function shellClass(width, sidebarOpen) {
    const parts = ['vertical'];
    const lg = width >= 1024;
    if (sidebarOpen) {
        if (!lg) {
            parts.push('toggle-sidebar');
        }
    } else if (lg) {
        parts.push('hide-left-nav');
    }
    return parts.join(' ');
}

const brunoHtml = `<button type="button" class="bruno-launcher" data-testid="bruno-launcher" aria-label="Ask Bruno">
  <span class="bruno-launcher-float"><span class="bruno-launcher-body" style="width:56px;height:76px;border-radius:16px;background:#4361ee"></span></span>
</button>`;

const footerHtml = `<div data-app-footer class="mt-auto px-6 pb-[7.5rem] pt-0 text-center dark:text-white-dark ltr:sm:text-left rtl:sm:text-right md:pb-6">© 2026 Tevu. All rights reserved.</div>`;

function page({ width, sidebarOpen, reportsHtml }) {
    const shell = shellClass(width, sidebarOpen);
    return `<!DOCTYPE html>
<html lang="en" dir="ltr">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <style>${cssInline}
    .datatables .mantine-datatable-footer td { background:#f6f8fa; font-weight:700; }
  </style>
</head>
<body class="bg-[#fafafa] text-black">
  <div class="main-section ${shell} relative w-full max-w-full overflow-x-clip font-nunito text-sm font-normal antialiased">
    <div class="main-container min-h-screen w-full min-w-0 max-w-full overflow-x-clip">
      ${sidebarHtml}
      <div class="main-content flex min-h-screen min-w-0 max-w-full flex-col">
        <header class="sticky top-0 z-40 h-16 shrink-0 border-b border-[#ebedf2] bg-white"></header>
        <div class="min-w-0 max-w-full px-3 pb-5 pt-5 sm:px-4 sm:pb-6 sm:pt-6 xl:p-6">${reportsHtml}</div>
        ${footerHtml}
        ${brunoHtml}
      </div>
    </div>
  </div>
</body>
</html>`;
}

const fixtures = [
    { name: 'reports-desktop-1440-sidebar-open', width: 1440, height: 900, sidebarOpen: true, expect: 'table' },
    { name: 'reports-ipad-portrait-768-sidebar-open', width: 768, height: 1024, device: devices['iPad Mini'], sidebarOpen: true, expect: 'table' },
    { name: 'reports-ipad-portrait-768-sidebar-closed', width: 768, height: 1024, device: devices['iPad Mini'], sidebarOpen: false, expect: 'table' },
    { name: 'reports-ipad-landscape-1024-sidebar-open', width: 1024, height: 768, device: devices['iPad Mini'], sidebarOpen: true, expect: 'table' },
    { name: 'reports-ipad-landscape-1024-sidebar-closed', width: 1024, height: 768, device: devices['iPad Mini'], sidebarOpen: false, expect: 'table' },
    { name: 'reports-iphone-portrait-390', width: 390, height: 844, device: devices['iPhone 13'], sidebarOpen: false, expect: 'cards' },
    { name: 'reports-iphone-landscape-844', width: 844, height: 390, device: devices['iPhone 13'], sidebarOpen: false, expect: 'cards' },
];

const prSnapshotNames = [
    'reports-desktop-1440-sidebar-open',
    'reports-ipad-portrait-768-sidebar-open',
    'reports-ipad-landscape-1024-sidebar-open',
    'reports-ipad-landscape-1024-sidebar-closed',
    'reports-iphone-portrait-390',
    'reports-iphone-portrait-390-bottom',
];

const HEADER_LABELS = ['Truck', 'Loads', 'Miles', 'Revenue', 'Driver', 'Fuel', 'Truck Cost', 'Net Earnings', 'Net / Mile'];

async function assertReportsLayout(pageRef, fixture) {
    const problems = await pageRef.evaluate(
        ({ expect, headers }) => {
            const out = [];
            const heading = document.querySelector('h1');
            if (heading?.textContent?.trim() !== 'Reports') {
                out.push(`heading:${heading?.textContent}`);
            }
            const selected = document.querySelector('[role="tab"][aria-selected="true"]');
            if (!selected?.textContent?.includes('Reports')) {
                out.push(`active-tab:${selected?.textContent}`);
            }
            const helper = Array.from(document.querySelectorAll('p')).find((el) => el.textContent?.includes('Changing the date range'));
            if (helper?.textContent?.trim() !== 'Changing the date range updates the 4 cards above and this table.') {
                out.push(`helper:${helper?.textContent}`);
            }
            const table = document.querySelector('.reports-profit-table');
            const cards = document.querySelector('.reports-profit-cards');
            const tableShown = table && getComputedStyle(table).display !== 'none';
            const cardsShown = cards && getComputedStyle(cards).display !== 'none';
            if (expect === 'table' && !tableShown) {
                out.push('expected-table');
            }
            if (expect === 'cards' && !cardsShown) {
                out.push('expected-cards');
            }
            if (expect === 'table' && cardsShown) {
                out.push('cards-visible-on-table-viewport');
            }
            if (expect === 'cards' && tableShown) {
                out.push('table-visible-on-phone');
            }
            const labels = Array.from(document.querySelectorAll('article p')).map((el) => el.textContent?.trim());
            for (const label of ['Gross', 'Loaded Miles', 'Deadhead Miles', 'Rate per Mile']) {
                if (!labels.includes(label)) {
                    out.push(`missing-kpi:${label}`);
                }
            }
            if (expect === 'table') {
                const ths = Array.from(document.querySelectorAll('.reports-profit-table th'));
                const texts = ths.map((th) => th.textContent?.replace(/\s+/g, ' ').trim() ?? '');
                for (const label of headers) {
                    if (!texts.some((text) => text.includes(label))) {
                        out.push(`missing-header:${label}`);
                    }
                }
                for (const th of ths) {
                    const style = getComputedStyle(th);
                    if (style.textOverflow === 'ellipsis') {
                        out.push(`ellipsis-style:${th.textContent}`);
                    }
                    const labelEl = th.querySelector('.loads-col-header > span') ?? th;
                    if (labelEl.scrollWidth > labelEl.clientWidth + 1) {
                        out.push(`truncated:${th.textContent?.trim()}:${labelEl.scrollWidth}>${labelEl.clientWidth}`);
                    }
                }
            }
            const doc = document.documentElement;
            if (expect !== 'table' && doc.scrollWidth > doc.clientWidth + 1) {
                out.push(`overflow:${doc.scrollWidth - doc.clientWidth}`);
            }
            return out;
        },
        { expect: fixture.expect, headers: HEADER_LABELS },
    );
    if (problems.length > 0) {
        throw new Error(`${fixture.name}: ${JSON.stringify(problems)}`);
    }
}

async function assertBrunoClearsFootnote(pageRef, fixtureName) {
    await pageRef.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await pageRef.waitForTimeout(200);
    const problems = await pageRef.evaluate(() => {
        const out = [];
        const footnote = Array.from(document.querySelectorAll('p')).find((el) => el.textContent?.includes('Miles = loaded + deadhead'));
        const footer = document.querySelector('[data-app-footer]');
        const launcher = document.querySelector('[data-testid="bruno-launcher"]');
        if (!footnote) {
            out.push('missing-footnote');
        }
        if (!footer) {
            out.push('missing-footer');
        }
        if (!launcher) {
            out.push('missing-bruno');
        }
        if (footnote && launcher) {
            const note = footnote.getBoundingClientRect();
            const bruno = launcher.getBoundingClientRect();
            if (note.bottom > bruno.top + 1) {
                out.push(`footnote-covered:${Math.round(note.bottom)}>${Math.round(bruno.top)}`);
            }
        }
        if (footer && launcher) {
            const range = document.createRange();
            range.selectNodeContents(footer);
            const copy = range.getBoundingClientRect();
            const bruno = launcher.getBoundingClientRect();
            if (copy.bottom > bruno.top + 1) {
                out.push(`footer-covered:${Math.round(copy.bottom)}>${Math.round(bruno.top)}`);
            }
        }
        return out;
    });
    if (problems.length > 0) {
        throw new Error(`${fixtureName}: ${JSON.stringify(problems)}`);
    }
}

const browser = await chromium.launch();
const failures = [];

for (const fixture of fixtures) {
    const reportsHtml = renderReportsHtml(fixture);
    const html = page({ width: fixture.width, sidebarOpen: fixture.sidebarOpen, reportsHtml });
    const htmlPath = path.join(outDir, `${fixture.name}.html`);
    writeFileSync(htmlPath, html);
    const context = await browser.newContext({
        ...(fixture.device ? { ...fixture.device, viewport: { width: fixture.width, height: fixture.height } } : { viewport: { width: fixture.width, height: fixture.height } }),
        deviceScaleFactor: 2,
        hasTouch: Boolean(fixture.device),
    });
    const pageRef = await context.newPage();
    try {
        await pageRef.goto(`file://${htmlPath}`, { waitUntil: 'load' });
        await pageRef.waitForSelector('[data-reports-board]', { timeout: 8000 });
        await pageRef.waitForTimeout(400);
        await assertReportsLayout(pageRef, fixture);
        const pngPath = path.join(outDir, `${fixture.name}.png`);
        await pageRef.screenshot({ path: pngPath, fullPage: true });
        if (!existsSync(pngPath)) {
            throw new Error(`Missing screenshot ${pngPath}`);
        }
        if (fixture.name === 'reports-iphone-portrait-390') {
            await assertBrunoClearsFootnote(pageRef, fixture.name);
            await pageRef.evaluate(() => {
                document.querySelector('[data-app-footer]')?.scrollIntoView({ block: 'end' });
            });
            await pageRef.waitForTimeout(250);
            const bottomPath = path.join(outDir, 'reports-iphone-portrait-390-bottom.png');
            await pageRef.screenshot({ path: bottomPath, fullPage: false });
        }
    } catch (error) {
        failures.push({ fixture: fixture.name, error: error instanceof Error ? error.message : String(error) });
        try {
            await pageRef.screenshot({ path: path.join(outDir, `${fixture.name}-failure.png`), fullPage: true });
        } catch {
            /* ignore */
        }
    } finally {
        await context.close();
    }
}

await browser.close();

if (failures.length > 0) {
    console.error('Visual capture failures:', failures);
    process.exit(1);
}

for (const name of prSnapshotNames) {
    const src = path.join(outDir, `${name}.png`);
    if (existsSync(src)) {
        copyFileSync(src, path.join(storeDir, `${name}.png`));
    }
}

console.log(`Wrote ${fixtures.length} screenshots to ${outDir}`);
