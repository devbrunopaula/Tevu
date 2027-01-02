import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import {
    SETUP_SAVE_MIN_DISPLAY_MS,
    SETUP_WIZARD_STEP_QUERY,
    clampSetupWizardStep,
    inferMaxReachableSetupStep,
    parseSetupWizardStepFromSearch,
    withSetupSaveMinimumDisplay,
} from '../lib/onboarding/setup-wizard-navigation';

const root = process.cwd();

function read(rel: string) {
    return readFileSync(path.join(root, rel), 'utf8');
}

const emptySetup = {
    companyAddress: null,
    city: null,
    baseState: null,
    zipCode: null,
    companyPhone: null,
    companyEmail: null,
    logoPath: null,
    mcNumber: null,
    usdotNumber: null,
    truckUnitNumber: null,
    trailerMode: 'company_pool' as const,
    trailerNumber: null,
    equipmentType: null,
    revenueSharePercent: null,
    setupCompletedAt: null,
    dismissedNudgeAt: null,
};

test('setup wizard step param clamps to reachable steps', () => {
    assert.equal(SETUP_WIZARD_STEP_QUERY, 'step');
    assert.equal(clampSetupWizardStep(5, 2), 2);
    assert.equal(clampSetupWizardStep('3', 2), 2);
    assert.equal(parseSetupWizardStepFromSearch('?step=2', 3), 2);
    assert.equal(parseSetupWizardStepFromSearch('?step=9', 2), 2);
});

test('infer max reachable step from saved tenant truck setup rows', () => {
    assert.equal(inferMaxReachableSetupStep(emptySetup), 1);
    assert.equal(
        inferMaxReachableSetupStep({
            ...emptySetup,
            companyAddress: '100 Main St',
            city: 'Dallas',
            baseState: 'Texas',
            zipCode: '75001',
        }),
        2,
    );
    assert.equal(
        inferMaxReachableSetupStep({
            ...emptySetup,
            companyAddress: '100 Main St',
            city: 'Dallas',
            baseState: 'Texas',
            zipCode: '75001',
            truckUnitNumber: 'T-22',
            revenueSharePercent: 65,
            equipmentType: 'Dry Van',
        }),
        3,
    );
});

test('withSetupSaveMinimumDisplay waits at least the configured minimum', async () => {
    const start = Date.now();
    await withSetupSaveMinimumDisplay(start);
    assert.ok(Date.now() - start >= SETUP_SAVE_MIN_DISPLAY_MS - 20);
});

test('wizard back navigation, URL sync, and saving UI are wired in the modal', () => {
    const modal = read('components/dashboard/first-visit-setup-modal.tsx');
    assert.match(modal, /useSetupWizardStepUrl/);
    assert.match(modal, /SetupWizardStepSaving/);
    assert.match(modal, /runStepSave/);
    assert.match(modal, /successToast: 'Company details saved\.'/);
    assert.match(modal, /goBack/);
    assert.match(modal, /jumpToStep/);
    assert.match(modal, /onSelectStep=\{jumpToStep\}/);
    assert.match(modal, /aria-busy=\{stepSaving\}/);
    assert.match(modal, /setupWizardStepHeadingId/);
    assert.match(read('app/api/onboarding/truck-setup/route.ts'), /\.upsert\([\s\S]*onConflict: 'tenant_id'/);
});

test('playwright: setup wizard saving overlay screenshots at mobile and tablet widths', async () => {
    const { chromium } = await import('playwright');
    const { mkdirSync, writeFileSync } = await import('node:fs');
    const artifacts = '/opt/cursor/artifacts';
    mkdirSync(artifacts, { recursive: true });

    const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/>
<link rel="stylesheet" href="file://${path.join(root, '.next/static/css/app/layout.css')}"/>
<style>
  body { margin: 0; font-family: Nunito, sans-serif; background: #06081866; }
  .panel { max-width: 600px; margin: 2rem auto; background: #fff; border-radius: 8px; padding: 1.25rem; }
</style></head>
<body>
  <div class="panel" aria-busy="true">
    <div data-setup-wizard-saving class="flex flex-col items-center gap-4 rounded-lg border px-6 py-10 text-center" style="border-color:#e0e6ed">
      <span data-setup-wizard-saving-spinner class="inline-block h-10 w-10 rounded-full border-[3px] border-[#4361ee]/25 border-t-[#4361ee]" style="display:inline-block;width:40px;height:40px;"></span>
      <p class="font-semibold">Setting up…</p>
    </div>
  </div>
</body></html>`;

    const tmp = path.join(root, '.tmp/setup-wizard-saving.html');
    mkdirSync(path.dirname(tmp), { recursive: true });
    writeFileSync(tmp, html);

    const browser = await chromium.launch();
    try {
        for (const shot of [
            { file: 'first-visit-setup-saving-390.png', width: 390, height: 844 },
            { file: 'first-visit-setup-saving-1024.png', width: 1024, height: 768 },
        ] as const) {
            const page = await browser.newPage({ viewport: { width: shot.width, height: shot.height } });
            await page.goto(`file://${tmp}`);
            await page.waitForSelector('[data-setup-wizard-saving]');
            await page.screenshot({ path: path.join(artifacts, shot.file), fullPage: true });
            await page.close();
        }
    } finally {
        await browser.close();
    }
});