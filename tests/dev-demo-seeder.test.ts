import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { canUseDevToolsRole, isDevToolsEnabled } from '../lib/dev-tools/env';
import {
    buildDemoLoads,
    demoLoadStatesInDataset,
    demoLoadStatusesInDataset,
    DEMO_LOAD_TARGET,
} from '../lib/dev-tools/generator';
import { isClearlyNonDemoSample, isDemoLoadNumber, isDemoTaggedText } from '../lib/dev-tools/tagging';
import { authorizeDevToolsApi, devToolsForbiddenResponse } from '../lib/dev-tools/api';

const root = process.cwd();

test('isDevToolsEnabled is false on production hosts and VERCEL_ENV=production', () => {
    const disabled = [
        { host: 'tevu.app', vercelEnv: 'production' },
        { host: 'www.tevu.app', vercelEnv: 'development' },
        { host: 'dev.tevu.app', vercelEnv: 'production' },
        { forwardedHost: 'dev.tevu.app', host: 'tevu.app', vercelEnv: 'preview' },
    ];
    for (const context of disabled) {
        assert.equal(isDevToolsEnabled(context), false, JSON.stringify(context));
    }
    assert.equal(isDevToolsEnabled({ host: 'dev.tevu.app', vercelEnv: 'preview' }), true);
});

test('dev tools API returns 403 before auth when environment is production', async () => {
    const previous = process.env.VERCEL_ENV;
    process.env.VERCEL_ENV = 'production';
    try {
        const response = devToolsForbiddenResponse();
        assert.equal(response.status, 403);
        const auth = await authorizeDevToolsApi(new Request('https://tevu.app/api/dev-tools/demo-data/counts?tenantId=x', { headers: { host: 'tevu.app' } }));
        assert.equal(auth.ok, false);
        if (!auth.ok) {
            assert.equal(auth.response.status, 403);
        }
    } finally {
        process.env.VERCEL_ENV = previous;
    }
});

test('demo tagging matches only demo records', () => {
    assert.equal(isDemoLoadNumber('DEMO-0001'), true);
    assert.equal(isDemoLoadNumber('DEMO-INROUTE'), true);
    assert.equal(isDemoLoadNumber('LD-8821'), false);
    assert.equal(isDemoTaggedText('Summit Freight'), false);
    assert.equal(isDemoTaggedText('[DEMO] Dana Brooks'), true);
    assert.equal(
        isClearlyNonDemoSample({
            loadNumber: '88214',
            contactName: 'Ada Owner',
            fileName: 'ratecon.pdf',
            receiptNumber: 'RC-991',
        }),
        true,
    );
    assert.equal(
        isClearlyNonDemoSample({
            loadNumber: 'DEMO-0001',
            contactName: 'Ada Owner',
            fileName: 'ratecon.pdf',
            receiptNumber: 'RC-991',
        }),
        false,
    );
});

test('demo load generator spans states and load statuses', () => {
    const now = new Date('2026-12-24T12:00:00.000Z');
    const loads = buildDemoLoads(now, DEMO_LOAD_TARGET);
    assert.equal(loads.length, DEMO_LOAD_TARGET);
    const states = demoLoadStatesInDataset(loads);
    assert.ok(states.size >= 15, `expected 15+ states, got ${states.size}`);
    const statuses = demoLoadStatusesInDataset(loads);
    for (const status of ['booked', 'picked_up', 'in_route', 'delivered', 'settled'] as const) {
        assert.ok(statuses.has(status), status);
    }
});

test('only tenant owners and platform admins may use dev tools', () => {
    assert.equal(canUseDevToolsRole('tenant_owner'), true);
    assert.equal(canUseDevToolsRole('platform_super_admin'), true);
    assert.equal(canUseDevToolsRole('dispatcher'), false);
    assert.equal(canUseDevToolsRole('driver'), false);
});

test('playwright: dev tools settings card layout in dark mode', async () => {
    const { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } = await import('node:fs');
    const cssDir = path.join(root, '.next/static/css');
    if (!existsSync(cssDir)) {
        return;
    }
    const cssFile = readdirSync(cssDir).find((name) => name.endsWith('.css'));
    if (!cssFile) {
        return;
    }
    const css = readFileSync(path.join(cssDir, cssFile), 'utf8');
    const artifactDir = '/opt/cursor/artifacts';
    mkdirSync(artifactDir, { recursive: true });
    const html = `<!DOCTYPE html><html class="dark"><head><meta charset="utf-8"/><style>${css}</style></head>
<body class="dark bg-[#060818] p-6"><section class="panel max-w-3xl" data-dev-tools-card>
<div class="mb-4 flex flex-wrap items-center gap-3"><h2 class="text-lg font-semibold text-black dark:text-white-light">Dev Tools</h2>
<span class="tevu-dev-only-badge">DEV ONLY</span></div>
<p class="mb-5 text-sm text-white-dark">Seed or remove tagged demo records.</p>
<div class="flex flex-wrap gap-3"><button type="button" class="btn btn-primary">Seed demo data</button>
<button type="button" class="btn btn-outline-danger">Clear demo data</button></div></section></body></html>`;
    const htmlPath = path.join(root, '.tmp/dev-tools-card.html');
    mkdirSync(path.dirname(htmlPath), { recursive: true });
    writeFileSync(htmlPath, html);
    const { chromium } = await import('playwright');
    const browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 1180, height: 820 }, colorScheme: 'dark' });
    try {
        await page.goto(`file://${htmlPath}`);
        const card = page.locator('[data-dev-tools-card]');
        await card.waitFor({ state: 'visible' });
        const box = await card.boundingBox();
        assert.ok(box && box.width > 200);
        await page.screenshot({ path: path.join(artifactDir, 'settings-dev-tools-card-dark.png'), fullPage: false });
    } finally {
        await browser.close();
    }
});

test('settings dev tools page and API routes are wired', () => {
    const page = readFileSync(path.join(root, 'app/(defaults)/settings/dev-tools/page.tsx'), 'utf8');
    assert.match(page, /devToolsEnabledForPage/);
    assert.match(page, /DevToolsSettingsCard/);
    const api = readFileSync(path.join(root, 'app/api/dev-tools/demo-data/seed/route.ts'), 'utf8');
    assert.match(api, /authorizeDevToolsApi/);
    assert.match(readFileSync(path.join(root, 'lib/app-version.ts'), 'utf8'), /1\.12\.0/);
});