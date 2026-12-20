import { writeFileSync, mkdirSync, readdirSync, readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import React, { createElement } from 'react';

globalThis.React = React;
import { renderToStaticMarkup } from 'react-dom/server';
import { CostProfilePreviewBanner } from '../components/settings/cost-profile/cost-profile-preview-banner.tsx';
import { CostProfileModeSwitch } from '../components/settings/cost-profile/cost-profile-mode-switch.tsx';
import { CostProfileInput } from '../components/settings/cost-profile/cost-profile-input.tsx';
import { COST_PROFILE_DEFAULTS } from '../lib/cost-profile/defaults.ts';
import { calculateCostProfileMetrics, calculateFuelCostPerMile, deriveFixedPerMileFromSolo } from '../lib/cost-profile/calculations.ts';
import { formatCountInput, formatDecimalInput, formatMoneyInput } from '../lib/cost-profile/format.ts';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const outDir = '/opt/cursor/artifacts/cost-profile-screens';
mkdirSync(outDir, { recursive: true });

const cssDir = path.join(root, '.next/static/css');
const cssFiles = readdirSync(cssDir).filter((name) => name.endsWith('.css'));
if (cssFiles.length === 0) {
    throw new Error('Run npm run build before capturing cost profile screens.');
}
const cssInline = cssFiles.map((name) => readFileSync(path.join(cssDir, name), 'utf8')).join('\n');
const chrome = process.env.CHROME_BIN || '/usr/local/bin/google-chrome';

function breadcrumb() {
    return `<ul class="mb-5 flex space-x-2 rtl:space-x-reverse"><li><span class="text-primary">Settings</span></li><li class="before:content-['/'] ltr:before:mr-2 rtl:before:ml-2"><span class="text-white-dark">Costs</span></li></ul>`;
}

function header(mode) {
    return `<div class="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between mb-6">
    <div>
      <h1 class="text-xl font-bold text-black sm:text-[22px] dark:text-white-light">Cost Profile</h1>
      <p class="mt-1 max-w-3xl text-sm text-white-dark">Set your real operating costs so Profit Map and load reports automatically highlight profitable lanes.</p>
    </div>
    ${renderToStaticMarkup(createElement(CostProfileModeSwitch, { mode, onChange: () => {}, disabled: false }))}
  </div>`;
}

function soloCard() {
    const d = COST_PROFILE_DEFAULTS;
    const fields = [
        { id: 'solo-fuel-price', label: 'Average Fuel Price ($/gal)', value: formatDecimalInput(d.fuelPricePerGallon), prefix: '$', suffix: '/gal' },
        { id: 'solo-mpg', label: 'Average Truck MPG', value: formatDecimalInput(d.fuelMpg), suffix: 'MPG' },
        {
            id: 'solo-other',
            label: 'All Other Costs per Mile (Insurance, Permits & Maintenance)',
            value: formatDecimalInput(d.soloAllOtherPerMile),
            prefix: '$',
            suffix: '/mi',
        },
        { id: 'solo-margin', label: 'Target Profit Margin (%)', value: String(Math.round(d.targetMarginPercent)), suffix: '%' },
    ];
    const inputs = fields
        .map((field) =>
            renderToStaticMarkup(
                createElement(CostProfileInput, {
                    ...field,
                    onChange: () => {},
                    disabled: false,
                }),
            ),
        )
        .join('');
    return `<div class="panel mx-auto max-w-[720px] border border-[#e0e6ed] shadow-[0_2px_3px_rgba(0,0,0,0.04)]">
      <h2 class="text-lg font-bold text-black dark:text-white-light">Quick Cost Setup</h2>
      <p class="mt-1 text-[13px] text-white-dark">Four simple numbers are all you need to see which loads make money.</p>
      <div class="my-5 border-b border-[#e0e6ed]"></div>
      <div class="space-y-5">${inputs}</div>
      <div class="mt-6 border-t border-[#e0e6ed] pt-5 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <span class="text-[13px] font-semibold text-primary">Want to itemize insurance, permits, and payments? Switch to Full Breakdown →</span>
        <button type="button" class="btn btn-primary w-full sm:w-auto">Save Cost Profile</button>
      </div>
    </div>`;
}

function fleetCards() {
    const d = { ...COST_PROFILE_DEFAULTS, mode: 'fleet' };
    const metrics = calculateCostProfileMetrics(d);
    const fixed = deriveFixedPerMileFromSolo(d);
    const fuel = calculateFuelCostPerMile(d);
    const input = (props) => renderToStaticMarkup(createElement(CostProfileInput, { ...props, onChange: () => {}, disabled: false }));
    return `<div class="grid grid-cols-1 gap-6 xl:grid-cols-2">
      <div class="panel border border-[#e0e6ed] shadow-[0_2px_3px_rgba(0,0,0,0.04)]">
        <h2 class="text-lg font-bold">Fixed Costs</h2>
        <p class="text-[13px] text-white-dark">Spread across your estimated annual miles.</p>
        <div class="my-5 border-b border-[#e0e6ed]"></div>
        <div class="space-y-5">
          ${input({ id: 'fleet-miles', label: 'Estimated Annual Miles', value: formatCountInput(d.estimatedAnnualMiles), suffix: 'mi/yr' })}
          ${input({ id: 'fleet-insurance', label: 'Insurance (Monthly)', value: formatMoneyInput(d.insuranceMonthly), prefix: '$', suffix: '/mo' })}
          ${input({ id: 'fleet-permits', label: 'Permits, Plates & IFTA (Annual)', value: formatMoneyInput(d.permitsAnnual), prefix: '$', suffix: '/yr' })}
          ${input({ id: 'fleet-payment', label: 'Truck & Trailer Payment (Monthly)', value: formatMoneyInput(d.truckTrailerPaymentMonthly), prefix: '$', suffix: '/mo' })}
          ${input({ id: 'fleet-eld', label: 'ELD, Software & Misc Fixed (Monthly)', value: formatMoneyInput(d.eldSoftwareMonthly), prefix: '$', suffix: '/mo' })}
        </div>
        <div class="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-[#e0e6ed] pt-4">
          <p class="font-semibold text-[#3b3f5c]">Fixed costs per mile</p>
          <span class="rounded-full bg-primary/10 px-3 py-1 text-[13px] font-bold text-primary">Fixed Cost: $${fixed.toFixed(2)} /mi</span>
        </div>
      </div>
      <div class="space-y-6">
        <div class="panel border border-[#e0e6ed] shadow-[0_2px_3px_rgba(0,0,0,0.04)]">
          <h2 class="text-lg font-bold">Variable Costs</h2>
          <p class="text-[13px] text-white-dark">Costs that change with every mile you drive.</p>
          <div class="my-5 border-b border-[#e0e6ed]"></div>
          <div class="grid grid-cols-1 gap-5 sm:grid-cols-2">
            ${input({ id: 'fleet-fuel-price', label: 'Average Fuel Price', value: formatDecimalInput(d.fuelPricePerGallon), prefix: '$', suffix: '/gal' })}
            ${input({
                id: 'fleet-mpg',
                label: 'Average Fuel Economy',
                value: formatDecimalInput(d.fuelMpg),
                suffix: 'MPG',
                extraLabel: renderToStaticMarkup(
                    createElement(
                        'span',
                        { className: 'rounded-full bg-[#e0e6ed] px-3 py-1 text-[12px] font-bold text-[#3b3f5c]' },
                        `Fuel: $${fuel.toFixed(2)} /mi`,
                    ),
                ),
            })}
          </div>
          <div class="mt-5 space-y-5">
            ${input({ id: 'fleet-maintenance', label: 'Maintenance & Repairs Reserve', value: formatDecimalInput(d.maintenancePerMile), prefix: '$', suffix: '/mi' })}
            ${input({ id: 'fleet-tires', label: 'Tires & Wear', value: formatDecimalInput(d.tiresPerMile), prefix: '$', suffix: '/mi' })}
            ${input({ id: 'fleet-driver', label: 'Driver Pay / Owner Draw & Tolls', value: formatDecimalInput(d.driverPayPerMile), prefix: '$', suffix: '/mi' })}
          </div>
          <div class="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-[#e0e6ed] pt-4">
            <p class="font-semibold text-[#3b3f5c]">Variable costs per mile</p>
            <span class="rounded-full bg-primary/10 px-3 py-1 text-[13px] font-bold text-primary">Variable Cost: $${metrics.variablePerMile.toFixed(2)} /mi</span>
          </div>
        </div>
        <div class="panel border border-[#e0e6ed] shadow-[0_2px_3px_rgba(0,0,0,0.04)]">
          <h2 class="text-lg font-bold">Target Margin</h2>
          <p class="text-[13px] text-white-dark">The profit margin you want to earn above break-even.</p>
          <div class="my-5 border-b border-[#e0e6ed]"></div>
          ${input({ id: 'fleet-margin', label: 'Target Profit Margin', value: String(Math.round(d.targetMarginPercent)), suffix: '%' })}
          <p class="mt-4 text-[13px] text-white-dark">Loads at or above $${metrics.targetRatePerMile.toFixed(2)}/mi appear green on your Profit Map.</p>
        </div>
      </div>
    </div>
    <div class="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
      <button type="button" class="btn btn-outline-dark">Reset to Defaults</button>
      <button type="button" class="btn btn-primary">Save Cost Profile</button>
    </div>`;
}

function page({ mode, body, viewportWidth }) {
    const profile = mode === 'solo' ? { ...COST_PROFILE_DEFAULTS, mode: 'solo' } : { ...COST_PROFILE_DEFAULTS, mode: 'fleet' };
    const banner = renderToStaticMarkup(createElement(CostProfilePreviewBanner, { profile }));
    const pad = viewportWidth <= 400 ? 'p-4' : 'p-6';
    return `<!DOCTYPE html><html><head><meta charset="utf-8" /><style>${cssInline}</style></head>
    <body class="bg-[#fafafa] text-black"><div class="${pad} max-w-[1200px] mx-auto space-y-6">${breadcrumb()}${header(mode)}${banner}${body}</div></body></html>`;
}

function shot(name, html, viewport) {
    const htmlPath = path.join(outDir, `${name}.html`);
    const pngPath = path.join(outDir, `${name}.png`);
    writeFileSync(htmlPath, html);
    try {
        execFileSync('timeout', ['20s', chrome, '--headless=new', '--disable-gpu', `--window-size=${viewport.width},${viewport.height}`, `--screenshot=${pngPath}`, `file://${htmlPath}`], {
            stdio: 'ignore',
        });
    } catch {
        if (!existsSync(pngPath)) {
            throw new Error(`Failed to capture ${name}`);
        }
    }
}

shot('fleet-desktop', page({ mode: 'fleet', body: fleetCards(), viewportWidth: 1440 }), { width: 1440, height: 1400 });
shot('solo-desktop', page({ mode: 'solo', body: soloCard(), viewportWidth: 1440 }), { width: 1440, height: 1200 });
shot('solo-mobile', page({ mode: 'solo', body: soloCard(), viewportWidth: 390 }), { width: 390, height: 1400 });

console.log(`Wrote ${outDir}/fleet-desktop.png, solo-desktop.png, solo-mobile.png`);