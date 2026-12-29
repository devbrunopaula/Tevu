import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MotiveApiError } from '../lib/integrations/motive/client';
import {
    buildMotivePermissionRows,
    classifyMotiveFeedFailure,
    drivingPeriodsScopeGranted,
    formatPermissionLastSynced,
    permissionStatusLabel,
    scopesGrantedForPermission,
} from '../lib/integrations/motive/permissions';
import { MotiveLockedInput } from '../components/integrations/motive-locked-field';
import { MotiveSyncBadge } from '../components/integrations/motive-sync-badge';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
const root = process.cwd();

function readNextBuiltCss() {
    const cssDir = path.join(root, '.next/static/css');
    const chunks = readdirSync(cssDir)
        .filter((name) => name.endsWith('.css'))
        .sort()
        .map((name) => readFileSync(path.join(cssDir, name), 'utf8'));
    if (chunks.length === 0) {
        throw new Error('run next build before playwright screenshots');
    }
    return chunks.join('\n');
}

test('classifyMotiveFeedFailure maps granted-scope 403 to not_in_plan without bare Not authorized', () => {
    const scopes = ['ifta_reports.trips', 'ifta_reports.summary', 'vehicles.read', 'companies.read'];
    const failure = classifyMotiveFeedFailure(new MotiveApiError('denied', 403, 'not_authorized'), scopes, 'ifta');
    assert.equal(failure.feedStatus, 'not_in_plan');
    assert.equal(failure.logStatus, 'not_in_plan');
    assert.equal(failure.message, 'Not included in your Motive plan');
    assert.doesNotMatch(failure.message, /Not authorized/i);
});

test('classifyMotiveFeedFailure maps missing scope to needs-reconnect copy', () => {
    const failure = classifyMotiveFeedFailure(new MotiveApiError('denied', 403, 'not_authorized'), ['vehicles.read'], 'ifta');
    assert.equal(failure.feedStatus, 'not_authorized');
    assert.equal(failure.message, 'Needs reconnect');
});

test('permission rows show syncing, waiting, and plan-blocked states from logs', () => {
    const scopes = [
        'companies.read',
        'vehicles.read',
        'locations.vehicle_locations_list',
        'ifta_reports.trips',
        'ifta_reports.summary',
        'fuel_purchases.read',
        'users.read',
        'hos_logs.available_time',
        'inspection_reports.read',
        'fault_codes.read',
    ];
    const rows = buildMotivePermissionRows({
        scopes,
        connectionStatus: 'connected',
        feedStatus: { ifta: 'not_in_plan', vehicles: 'ok' },
        logsByFeed: {
            vehicles: { status: 'success', recordsUpserted: 1, finishedAt: '2026-12-29T14:04:00.000Z' },
            locations: { status: 'success', recordsUpserted: 0, finishedAt: '2026-12-29T14:04:00.000Z' },
            ifta: { status: 'not_in_plan', recordsUpserted: 0, finishedAt: '2026-12-29T14:04:00.000Z' },
        },
        now: new Date('2026-12-29T15:00:00.000Z'),
    });
    const trucks = rows.find((row) => row.id === 'trucks');
    const locations = rows.find((row) => row.id === 'locations');
    const ifta = rows.find((row) => row.id === 'ifta');
    assert.equal(trucks?.displayStatus, 'syncing');
    assert.equal(locations?.displayStatus, 'waiting_for_data');
    assert.equal(ifta?.displayStatus, 'not_in_plan');
    assert.equal(permissionStatusLabel('not_in_plan'), 'Not included in your Motive plan');
});

test('driving periods scope helper gates the HOS driving-periods toggle', () => {
    assert.equal(drivingPeriodsScopeGranted(['hos_logs.available_time']), false);
    assert.equal(drivingPeriodsScopeGranted(['driving_periods.read', 'hos_logs.available_time']), true);
});

test('formatPermissionLastSynced uses Today for same-day syncs', () => {
    const label = formatPermissionLastSynced('2026-12-29T14:04:00.000Z', new Date('2026-12-29T16:00:00.000Z'));
    assert.match(label, /^Today,/);
});

test('MotiveSyncBadge renders only for motive-sourced rows', () => {
    const badge = renderToStaticMarkup(createElement(MotiveSyncBadge, { source: 'motive' }));
    assert.match(badge, /Synced from Motive/);
    assert.equal(renderToStaticMarkup(createElement(MotiveSyncBadge, { source: 'manual' })), '');
});

test('scopesGrantedForPermission requires both inspection scopes', () => {
    assert.equal(scopesGrantedForPermission('inspections', ['inspection_reports.read']), false);
    assert.equal(scopesGrantedForPermission('inspections', ['inspection_reports.read', 'fault_codes.read']), true);
});

test('playwright: equipment edit dialog shows locked Motive field styling', async () => {
    const { chromium } = await import('playwright');
    const artifactDir = '/opt/cursor/artifacts';
    mkdirSync(artifactDir, { recursive: true });
    const css = readNextBuiltCss();
    const html = renderToStaticMarkup(
        createElement(
            'div',
            { className: 'panel max-w-lg rounded-lg border border-[#e0e6ed] bg-white p-5' },
            createElement('h2', { className: 'text-lg font-semibold' }, 'Edit Unit'),
            createElement(
                'form',
                { className: 'mt-4 grid gap-3', 'data-equipment-unit-form': true },
                createElement(MotiveSyncBadge, { source: 'motive' }),
                createElement(MotiveLockedInput, { locked: true, value: '581906', readOnly: true, placeholder: 'Unit #' }),
                createElement(MotiveLockedInput, { locked: true, value: 'Freightliner', readOnly: true, placeholder: 'Make' }),
                createElement(MotiveLockedInput, { locked: true, value: '412880', readOnly: true, placeholder: 'Odometer' }),
            ),
        ),
    );
    const htmlPath = path.join(root, '.tmp/equipment-edit-motive-1440.html');
    mkdirSync(path.dirname(htmlPath), { recursive: true });
    writeFileSync(
        htmlPath,
        `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><style>${css}</style></head><body class="bg-[#fafafa]">${html}</body></html>`,
    );
    const browser = await chromium.launch();
    try {
        const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
        await page.goto(`file://${htmlPath}`);
        const form = page.locator('[data-equipment-unit-form]');
        await form.waitFor();
        assert.match(await form.innerText(), /Synced from Motive/);
        await page.screenshot({ path: path.join(artifactDir, 'equipment-edit-motive-locked-1440.png'), fullPage: true });
        await page.close();
    } finally {
        await browser.close();
    }
});