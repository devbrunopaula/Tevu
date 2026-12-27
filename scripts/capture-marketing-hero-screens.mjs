/** node --import tsx scripts/capture-marketing-hero-screens.mjs — requires npm run build first */
import { mkdirSync, readdirSync, readFileSync, existsSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import React, { createElement } from 'react';

globalThis.React = React;
import { renderToStaticMarkup } from 'react-dom/server';
import { chromium } from 'playwright';
import sidebarModule from '../components/layouts/sidebar.tsx';
import headerModule from '../components/layouts/header.tsx';
import dashModule from '../components/dashboard/components-dashboard-fleet-overview.tsx';
import calculatorModule from '../components/freight-intel/calculator-screen.tsx';
import { buildFleetOverviewMetrics } from '../lib/fleet-overview/metrics.ts';
import { ratesFromCostProfile, calculateLoad } from '../lib/freight-intel/calculator.ts';
import { COST_PROFILE_DEFAULTS } from '../lib/cost-profile/defaults.ts';
import store from '../store/index.tsx';
import { Provider } from 'react-redux';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime.js';
import { PathnameContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime.js';

const Sidebar = sidebarModule.default ?? sidebarModule;
const Header = headerModule.default ?? headerModule;
const ComponentsDashboardFleetOverview = dashModule.default ?? dashModule;
const { CalculatorScreen } = calculatorModule;

const reduxStore = 'getState' in store ? store : store.default;
const router = { back() {}, forward() {}, refresh() {}, push() {}, replace() {}, prefetch() {} };

const owner = {
    name: 'Fleet Owner',
    email: 'owner@tevu.app',
    role: 'tenant_owner',
    roleLabel: 'Carrier Owner',
    avatarUrl: null,
};

const FORBIDDEN = ['Landstar', 'BCODash', 'Dashve', 'Varius Express'];

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDashboard = path.join(root, 'public/assets/images/marketing/hero-dashboard-light.png');
const outMobile = path.join(root, 'public/assets/images/marketing/hero-mobile-light.png');
mkdirSync(path.dirname(outDashboard), { recursive: true });

const cssDir = path.join(root, '.next/static/css');
const cssFiles = readdirSync(cssDir).filter((name) => name.endsWith('.css'));
if (cssFiles.length === 0) {
    throw new Error('Run npm run build before capturing marketing hero screens.');
}
const cssInline = cssFiles.map((name) => readFileSync(path.join(cssDir, name), 'utf8')).join('\n');

function wrap(pathname, node) {
    return createElement(
        PathnameContext.Provider,
        { value: pathname },
        createElement(AppRouterContext.Provider, { value: router }, createElement(Provider, { store: reduxStore }, node)),
    );
}

function sampleLoad(id, patch = {}) {
    return {
        loadNumber: `LD-${id}`,
        status: 'in_route',
        agentCode: 'MID',
        driverName: 'Sample Driver',
        dispatchStatus: 'confirmed',
        originCity: 'Atlanta',
        originState: 'GA',
        destinationCity: 'Dallas',
        destinationState: 'TX',
        pickupDate: '2026-12-18',
        deliveryDate: '2026-12-21',
        pickupAt: null,
        deliveryAt: '2026-12-21T14:00:00',
        loadedMiles: 780,
        linehaulCents: 210000,
        fscCents: 28000,
        accessorialsCents: 0,
        bcoSharePercent: 100,
        bcoGrossCents: 238000,
        rpm: 3.05,
        brokerOrAgent: 'Sample Agency',
        stopCount: 2,
        stops: [],
        hasPod: false,
        rateConfirmationId: 'doc-rc',
        documents: [{ id: 'doc-rc', docType: 'rate_confirmation', fileName: `RC-LD-${id}.pdf` }],
        createdAt: '2026-12-18T10:00:00Z',
        updatedAt: '2026-12-18T10:00:00Z',
        id,
        ...patch,
    };
}

const now = new Date(2026, 11, 22, 12, 0, 0);
const metrics = buildFleetOverviewMetrics({
    loads: [
        sampleLoad('101'),
        sampleLoad('102', {
            status: 'delivered',
            originCity: 'Chicago',
            originState: 'IL',
            destinationCity: 'Phoenix',
            destinationState: 'AZ',
            loadedMiles: 920,
            deliveryAt: '2026-12-14T10:00:00',
            documents: [{ id: 'doc-pod', docType: 'pod', fileName: 'POD-LD-102.pdf' }],
        }),
        sampleLoad('103', {
            status: 'booked',
            originCity: 'Denver',
            originState: 'CO',
            destinationCity: 'Kansas City',
            destinationState: 'MO',
            loadedMiles: 600,
            deliveryAt: '2026-12-28T10:00:00',
        }),
        sampleLoad('104', {
            status: 'delivered',
            originCity: 'Nashville',
            originState: 'TN',
            destinationCity: 'Charlotte',
            destinationState: 'NC',
            loadedMiles: 410,
            deliveryAt: '2026-11-28T09:00:00',
        }),
    ],
    fleetTruckCount: 3,
    truckUnitLabel: '201',
    members: new Map([
        [
            'driver-1',
            {
                userId: 'driver-1',
                name: 'Sample Driver',
                avatarUrl: null,
            },
        ],
    ]),
    compliance: {
        truckUnitLabel: '201',
        dotInspectionDueOn: '2027-03-01',
        pmServiceDueOn: '2027-02-15',
        pmServiceLabel: 'PM Service',
        operators: [],
    },
    now,
});

const sidebarHtml = renderToStaticMarkup(wrap('/', createElement(Sidebar, { account: owner })));
const headerHtml = renderToStaticMarkup(wrap('/', createElement(Header, { account: owner, userId: 'user-marketing' })));
const dashboardBody = renderToStaticMarkup(
    wrap('/', createElement(ComponentsDashboardFleetOverview, { metrics, showBreadcrumb: false })),
);

const rates = ratesFromCostProfile({
    breakEvenPerMile: COST_PROFILE_DEFAULTS.breakEvenPerMile,
    fuelPricePerGallon: COST_PROFILE_DEFAULTS.fuelPricePerGallon,
    fuelMpg: COST_PROFILE_DEFAULTS.fuelMpg,
    targetRatePerMile: COST_PROFILE_DEFAULTS.targetRatePerMile,
});

const marketingPreview = {
    pickup: 'Atlanta, GA',
    dropoff: 'Dallas, TX',
    offer: '2680',
    loadedMiles: '780',
    deadhead: '42',
    tripDays: '1.5',
};

const previewCheck = calculateLoad(
    {
        pickup: marketingPreview.pickup,
        dropoff: marketingPreview.dropoff,
        offer: Number(marketingPreview.offer),
        loadedMiles: Number(marketingPreview.loadedMiles),
        deadheadMiles: Number(marketingPreview.deadhead),
        tripDays: Number(marketingPreview.tripDays),
    },
    rates,
    { bailOut: 14, exitDh: 48 },
);
if (previewCheck.verdict !== 'good') {
    throw new Error(`Marketing calculator preview expected good verdict, got ${previewCheck.verdict}`);
}

const calculatorHtml = renderToStaticMarkup(
    wrap(
        '/freight-intel/calculator',
        createElement(CalculatorScreen, {
            rates,
            loads: [],
            inOutStates: [],
            marketingPreview,
        }),
    ),
);

function assertNoForbidden(html) {
    for (const term of FORBIDDEN) {
        if (html.includes(term)) {
            throw new Error(`Forbidden marketing term in capture HTML: ${term}`);
        }
    }
}

assertNoForbidden(sidebarHtml + headerHtml + dashboardBody + calculatorHtml);

function desktopShell(inner) {
    return `<!DOCTYPE html>
<html lang="en" dir="ltr">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <style>${cssInline}</style>
</head>
<body class="bg-[#fafafa] text-black">
  <div class="main-section collapsible-vertical toggle-sidebar relative w-full max-w-full overflow-x-clip font-nunito text-sm font-normal antialiased">
    <div class="navbar-sticky main-container min-h-screen w-full min-w-0 max-w-full overflow-x-clip">
      ${sidebarHtml}
      <div class="main-content flex min-h-screen min-w-0 max-w-full flex-col">
        ${headerHtml}
        <div class="min-w-0 max-w-full flex-1 px-3 pb-5 pt-5 sm:px-4 sm:pb-6 sm:pt-6 xl:p-6">${inner}</div>
      </div>
    </div>
  </div>
</body>
</html>`;
}

function mobileShell(inner) {
    return `<!DOCTYPE html>
<html lang="en" dir="ltr">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <style>${cssInline}</style>
</head>
<body class="bg-[#fafafa] text-black overflow-x-hidden">
  <div class="main-section vertical relative w-full max-w-full overflow-x-clip font-nunito text-sm font-normal antialiased">
    <div class="main-container min-h-screen w-full min-w-0 max-w-full overflow-x-clip">
      <div class="main-content flex min-h-screen min-w-0 max-w-full flex-col">
        ${headerHtml}
        <div class="min-w-0 max-w-full flex-1 px-3 pb-4 pt-3 sm:px-4">${inner}</div>
      </div>
    </div>
  </div>
</body>
</html>`;
}

const tmpDir = path.join(root, '.tmp');
mkdirSync(tmpDir, { recursive: true });
const dashboardHtmlPath = path.join(tmpDir, 'marketing-hero-dashboard.html');
const mobileHtmlPath = path.join(tmpDir, 'marketing-hero-mobile.html');
writeFileSync(dashboardHtmlPath, desktopShell(dashboardBody));
writeFileSync(mobileHtmlPath, mobileShell(calculatorHtml));

const brandCss = `
  img[src^="/brand/"], img[src^="/assets/"] { image-rendering: auto; }
`;

const browser = await chromium.launch();
try {
    const dashboardContext = await browser.newContext({
        viewport: { width: 1440, height: 900 },
        deviceScaleFactor: 2,
        colorScheme: 'light',
    });
    const dashboardPage = await dashboardContext.newPage();
    await dashboardPage.goto(`file://${dashboardHtmlPath}`, { waitUntil: 'load' });
    await dashboardPage.addStyleTag({ content: brandCss });
    await dashboardPage.waitForTimeout(500);
    await dashboardPage.screenshot({ path: outDashboard, fullPage: false, type: 'png' });
    await dashboardContext.close();
    console.log('Wrote', outDashboard);

    const mobileContext = await browser.newContext({
        viewport: { width: 390, height: 844 },
        deviceScaleFactor: 2,
        colorScheme: 'light',
    });
    const mobilePage = await mobileContext.newPage();
    await mobilePage.goto(`file://${mobileHtmlPath}`, { waitUntil: 'load' });
    await mobilePage.addStyleTag({ content: brandCss });
    await mobilePage.waitForTimeout(500);
    await mobilePage.screenshot({ path: outMobile, fullPage: false, type: 'png' });
    await mobileContext.close();
    console.log('Wrote', outMobile);
} finally {
    await browser.close();
}