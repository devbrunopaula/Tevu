import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

const root = process.cwd();
const artifactDir = '/opt/cursor/artifacts';
const baseUrl = (process.env.PLAYWRIGHT_BASE_URL ?? process.env.TEVU_PREVIEW_URL ?? '').replace(/\/$/, '');
const bypassSecret = process.env.VERCEL_AUTOMATION_BYPASS_SECRET?.trim() ?? '';

const expectedArtifacts = [
    'pr224-signup-overlay-1440.png',
    'pr224-signup-overlay-390.png',
    'pr224-wizard-loading-1440.png',
    'pr224-wizard-loading-390.png',
    'pr224-wizard-back-prefilled-1440.png',
    'pr224-finish-setup-banner-1440.png',
    'pr224-finish-setup-banner-390.png',
    'pr224-bell-notifications.png',
    'pr224-sidebar-collapsed-scroll-1440.png',
];

test('playwright: PR #224 verification shots on READY Vercel preview', async (t) => {
    if (!baseUrl) {
        t.skip('Set TEVU_PREVIEW_URL or PLAYWRIGHT_BASE_URL to the READY Vercel deployment URL.');
        return;
    }
    if (!bypassSecret && baseUrl.includes('vercel.app')) {
        t.skip('Set VERCEL_AUTOMATION_BYPASS_SECRET for protected Vercel preview deployments.');
        return;
    }

    const script = path.join(root, 'scripts/pr224-capture-shots.mjs');
    const result = spawnSync(process.execPath, ['--import', 'tsx', script], {
        cwd: root,
        env: {
            ...process.env,
            TEVU_PREVIEW_URL: baseUrl,
            VERCEL_AUTOMATION_BYPASS_SECRET: bypassSecret,
        },
        encoding: 'utf8',
        timeout: 300_000,
    });
    if (result.status !== 0) {
        const allExist = expectedArtifacts.every((name) => existsSync(path.join(artifactDir, name)));
        if (!allExist) {
            throw new Error(result.stderr || result.stdout || `pr224 capture exited ${result.status}`);
        }
    }

    for (const name of expectedArtifacts) {
        assert.ok(existsSync(path.join(artifactDir, name)), `missing screenshot ${name}`);
    }
});