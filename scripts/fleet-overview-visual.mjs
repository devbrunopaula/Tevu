import { writeFileSync, mkdirSync, readdirSync, readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import React, { createElement } from 'react';

globalThis.React = React;
import { renderToStaticMarkup } from 'react-dom/server';
import { chromium, devices } from 'playwright';
import dashModule from '../components/dashboard/components-dashboard-fleet-overview.tsx';
import { buildFleetOverviewMetrics } from '../lib/fleet-overview/metrics.ts';
import store from '../store/index.tsx';
import { Provider } from 'react-redux';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime.js';

const ComponentsDashboardFleetOverview = dashModule.default ?? dashModule;
const reduxStore = 'getState' in store ? store : store.default;
const router = { back() {}, forward() {}, refresh() {}, push() {}, replace() {}, prefetch() {} };

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = '/opt/cursor/artifacts/fleet-overview-screens';
mkdirSync(outDir, { recursive: true });

const cssDir = path.join(root, '.next/static/css');
const cssFiles = readdirSync(cssDir).filter((name) => name.endsWith('.css'));
if (cssFiles.length === 0) {
    throw new Error('Run npm run build before capturing fleet overview screens.');
}
const cssInline = cssFiles.map((name) => readFileSync(path.join(cssDir, name), 'utf8')).join('\n');

function sampleLoad(id, patch = {}) {
    return {
        loadNumber: '7155562',
        status: 'in_route',
        agentCode: 'KCH',
        driverName: 'Demo Driver',
        dispatchStatus: 'confirmed',
        originCity: 'Fort Smith',
        originState: 'AR',
        destinationCity: 'Sunrise',
        destinationState: 'FL',
        pickupDate: '2026-12-18',
        deliveryDate: '2026-12-22',
        pickupAt: null,
        deliveryAt: '2026-12-22T15:30:00',
        loadedMiles: 1100,
        linehaulCents: 220000,
        fscCents: 35000,
        accessorialsCents: 0,
        bcoSharePercent: 65,
        bcoGrossCents: 178000,
        rpm: 1.62,
        brokerOrAgent: 'Agency',
        stopCount: 2,
        stops: [],
        hasPod: false,
        rateConfirmationId: 'doc-rc',
        documents: [{ id: 'doc-rc', docType: 'rate_confirmation', fileName: 'RC-7155562.pdf' }],
        createdAt: '2026-12-18T10:00:00Z',
        updatedAt: '2026-12-18T10:00:00Z',
        id,
        ...patch,
    };
}

const now = new Date(2026, 11, 20, 12, 0, 0);
const metrics = buildFleetOverviewMetrics({
    loads: [
        sampleLoad('a'),
        sampleLoad('b', {
            status: 'delivered',
            loadNumber: '7602152',
            deliveryAt: '2026-12-15T08:00:00',
            documents: [{ id: 'doc-pod', docType: 'pod', fileName: 'POD-7602152.pdf' }],
        }),
        sampleLoad('c', {
            loadNumber: '8801024',
            documents: [{ id: 'doc-rc2', docType: 'rate_confirmation', fileName: 'RC-8801024-very-long-filename-truncate.pdf' }],
        }),
    ],
    fleetTruckCount: 2,
    truckUnitLabel: '104',
    members: new Map(),
    compliance: { truckUnitLabel: '104', dotInspectionDueOn: null, operators: [] },
    now,
});

const dashboardHtml = renderToStaticMarkup(
    createElement(
        AppRouterContext.Provider,
        { value: router },
        createElement(Provider, { store: reduxStore }, createElement(ComponentsDashboardFleetOverview, { metrics, showBreadcrumb: false })),
    ),
);

function shellPage() {
    return `<!DOCTYPE html>
<html lang="en" dir="ltr">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <style>${cssInline}</style>
</head>
<body class="vertical overflow-x-clip bg-[#fafafa] text-black">
  <div class="main-container min-h-screen w-full min-w-0 max-w-full overflow-x-clip">
    <nav class="sidebar fixed bottom-0 top-0 z-50 h-full min-h-screen w-[260px] bg-white shadow-md"></nav>
    <div class="main-content flex min-h-screen min-w-0 max-w-full flex-col transition-all duration-300 lg:ltr:ml-[260px]">
      <header class="sticky top-0 z-40 h-16 shrink-0 border-b border-[#ebedf2] bg-white"></header>
      <div class="min-w-0 max-w-full p-6">${dashboardHtml}</div>
    </div>
  </div>
</body>
</html>`;
}

const htmlPath = path.join(outDir, 'fleet-overview-fixture.html');
writeFileSync(htmlPath, shellPage());

const viewports = [
    { name: 'ipad-1024-landscape', width: 1024, height: 768, device: devices['iPad (gen 7)'] },
    { name: 'ipad-1180-landscape', width: 1180, height: 820, device: null },
    { name: 'laptop-1280-sidebar', width: 1280, height: 800, device: null },
    { name: 'mobile-390', width: 390, height: 844, device: devices['iPhone 13'] },
];

const browser = await chromium.launch();
for (const vp of viewports) {
    const context = await browser.newContext({
        ...(vp.device ? { ...vp.device, viewport: { width: vp.width, height: vp.height } } : { viewport: { width: vp.width, height: vp.height } }),
        deviceScaleFactor: 2,
    });
    const page = await context.newPage();
    await page.goto(`file://${htmlPath}`, { waitUntil: 'load' });
    await page.waitForTimeout(400);
    const pngPath = path.join(outDir, `${vp.name}.png`);
    await page.screenshot({ path: pngPath, fullPage: true });
    await context.close();
    if (!existsSync(pngPath)) {
        throw new Error(`Missing screenshot ${pngPath}`);
    }
}

await browser.close();
console.log(`Wrote screenshots to ${outDir}`);