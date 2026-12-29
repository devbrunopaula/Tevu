import assert from 'node:assert/strict';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime.js';
import { PathnameContext, SearchParamsContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime.js';
import { FuelScreen } from '../components/fuel/fuel-screen';
import { IftaWorkspace } from '../components/ifta/ifta-workspace';
import type { DieselPriceSnapshot } from '../lib/fuel/state-diesel-types';
import type { IftaQuarterReport } from '../lib/ifta/reports';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { fuelPurchaseMatches } from '../lib/integrations/motive/fuel-dedupe';
import { iftaBackfillWindow, quarterForDate } from '../lib/ifta/quarters';
import { locksFromConnection } from '../lib/integrations/motive/locks';
import { iftaConflictKey } from '../lib/integrations/motive/merge';
import { DEFAULT_MOTIVE_SYNC_SETTINGS } from '../lib/integrations/sync-settings';
import { motiveWebhookSignature, motiveWebhookSignatureMatches } from '../lib/integrations/motive/webhook-signature';
import { MOTIVE_DEFAULT_SCOPES } from '../lib/integrations/motive/config';
import { calculateHos } from '../lib/freight-intel/hos';
import { parseMotiveSyncSettings } from '../lib/integrations/sync-settings';
import { canAccessPath, isPublicPath } from '../lib/auth/access';
import { matchMotiveDriver, matchMotiveTruck } from '../lib/integrations/motive/match';
import { allocateIftaTrips } from '../lib/ifta/allocate';
import { loadReadyForEldMiles, milesFromEldPoints } from '../lib/integrations/motive/load-miles';
import { MOTIVE_WEBHOOK_ACTIONS, motiveWebhookRegistrationUrl } from '../lib/integrations/motive/webhooks';

const root = process.cwd();

function read(relativePath: string) {
    return readFileSync(path.join(root, relativePath), 'utf8');
}

test('Motive default scopes include the TMS feed read scopes', () => {
    for (const scope of [
        'users.read',
        'locations.vehicle_locations_list',
        'locations.vehicle_locations_single',
        'driving_periods.read',
        'hos_logs.available_time',
        'inspection_reports.read',
        'fault_codes.read',
        'hos_logs.hos_violation',
    ]) {
        assert.match(MOTIVE_DEFAULT_SCOPES, new RegExp(scope.replace('.', '\\.')));
    }
});

test('sync settings keep a toggle per feed and a real frequency', () => {
    const parsed = parseMotiveSyncSettings({ frequency: 'manual', hos: false });
    assert.equal(parsed.frequency, 'manual');
    assert.equal(parsed.hos, false);
    assert.equal(parsed.drivers, true);
    assert.equal(parsed.locations, true);
    assert.equal(parseMotiveSyncSettings({}).frequency, 'scheduled');
});

test('fuel de-dupe matches the same day, gallons, and location', () => {
    assert.equal(
        fuelPurchaseMatches(
            { purchasedAt: '2026-12-20T15:00:00.000Z', gallons: 80, jurisdiction: 'TX', vendor: 'Pilot', stationCity: null },
            { purchasedAt: '2026-12-20T18:10:00.000Z', gallons: 80.2, jurisdiction: 'TX', vendor: 'Pilot', stationCity: null },
        ),
        true,
    );
    assert.equal(
        fuelPurchaseMatches(
            { purchasedAt: '2026-12-20T15:00:00.000Z', gallons: 80, jurisdiction: 'TX', vendor: 'Pilot', stationCity: null },
            { purchasedAt: '2026-12-21T15:00:00.000Z', gallons: 80, jurisdiction: 'TX', vendor: 'Pilot', stationCity: null },
        ),
        false,
    );
});

test('Motive webhook signatures use HMAC-SHA1 of the raw body', () => {
    const body = '["fault_code_closed"]';
    const secret = 'f04a8386a21a6cba0447024e83b3f0983352bb72';
    const signature = motiveWebhookSignature(body, secret);
    assert.equal(signature, '7395d181ea84dc0dd2b2b62a00fc2c8a1f54d010');
    assert.equal(motiveWebhookSignatureMatches(body, secret, signature), true);
    assert.equal(motiveWebhookSignatureMatches(body, secret, 'nope'), false);
});

test('remaining Motive drive hours can make a solo first shift infeasible', () => {
    const open = calculateHos(650, 1);
    assert.equal(open.feasibleSolo, true);
    const tight = calculateHos(650, 1, 4);
    assert.equal(tight.feasibleSolo, false);
});

test('first Motive connect backfills the current and previous IFTA quarter', () => {
    const window = iftaBackfillWindow(new Date('2026-12-29T12:00:00.000Z'));
    assert.equal(window.current.key, '2026-Q4');
    assert.equal(window.previous.key, '2026-Q3');
    assert.equal(window.start, '2026-07-01');
    assert.equal(quarterForDate('2026-01-15').key, '2026-Q1');
});

test('Motive locks hide manual entry only while the feed stays connected', () => {
    const locked = locksFromConnection('connected', DEFAULT_MOTIVE_SYNC_SETTINGS);
    assert.equal(locked.fuel, true);
    assert.equal(locked.ifta, true);
    const off = locksFromConnection('connected', { ...DEFAULT_MOTIVE_SYNC_SETTINGS, fuel: false });
    assert.equal(off.fuel, false);
    assert.equal(locksFromConnection('disconnected', DEFAULT_MOTIVE_SYNC_SETTINGS).ifta, false);
    assert.equal(iftaConflictKey({ date: '2026-12-20', truck: '101', state: 'tx' }), '2026-12-20|101|TX');
});

test('Motive webhook and cron routes are reachable without a browser session', () => {
    assert.equal(isPublicPath('/api/integrations/motive/webhook'), true);
    assert.equal(isPublicPath('/api/cron/motive-locations'), true);
    assert.equal(canAccessPath('driver', '/api/integrations/motive/sync'), false);
    const vercel = JSON.parse(read('vercel.json')) as { crons: Array<{ path: string; schedule: string }> };
    assert.ok(vercel.crons.some((cron) => cron.path === '/api/cron/motive-locations' && cron.schedule === '*/5 * * * *'));
    assert.ok(vercel.crons.some((cron) => cron.path === '/api/cron/motive-hos' && cron.schedule === '*/15 * * * *'));
    assert.ok(vercel.crons.some((cron) => cron.path === '/api/cron/motive-sync' && cron.schedule === '0 */6 * * *'));
});

test('Motive TMS feed migration isolates tenants and hides leased-on rows', async () => {
    const db = new PGlite({ extensions: { pgcrypto } });
    try {
        await db.exec(read('supabase/tests/bootstrap_auth_stub.sql'));
        await db.exec(read('supabase/migrations/20261217183000_create_tenants.sql'));
        await db.exec(read('supabase/migrations/20261218043000_create_user_access.sql'));
        await db.exec(read('supabase/migrations/20270101120000_public_api_v1.sql'));
        await db.exec(read('supabase/migrations/20271226120000_create_equipment_maintenance.sql'));
        await db.exec(read('supabase/migrations/20271227120000_create_gps_breadcrumbs.sql'));
        await db.exec(read('supabase/migrations/20270202120000_create_fuel_purchases.sql'));
        await db.exec(read('supabase/migrations/20271228120000_integrations_marketplace.sql'));
        await db.exec(read('supabase/migrations/20271229120000_motive_tms_feeds.sql'));
        await db.exec(read('supabase/migrations/20271229120000_motive_tms_feeds.sql'));
        await db.exec(read('supabase/tests/rls_motive_tms_feeds.sql'));
        await db.exec(read('supabase/migrations/20261218060000_create_loads_and_documents.sql'));
        await db.exec(read('supabase/migrations/20271229140000_motive_source_locks.sql'));
        await db.exec(read('supabase/migrations/20271229140000_motive_source_locks.sql'));
        await db.exec(read('supabase/tests/rls_motive_source_locks.sql'));
        await db.exec(read('supabase/migrations/20271229160000_motive_match_and_load_miles.sql'));
        await db.exec(read('supabase/migrations/20271229160000_motive_match_and_load_miles.sql'));
        await db.exec(read('supabase/tests/rls_motive_match.sql'));
        await db.exec(read('supabase/migrations/20271229170000_motive_sync_not_in_plan.sql'));
    } finally {
        await db.close();
    }
});

const router = {
    back() {},
    forward() {},
    refresh() {},
    push() {},
    replace() {},
    prefetch() {},
};

function renderPage(node: ReturnType<typeof createElement>, pathname: string) {
    return renderToStaticMarkup(
        createElement(
            PathnameContext.Provider,
            { value: pathname },
            createElement(
                SearchParamsContext.Provider,
                { value: new URLSearchParams() },
                createElement(AppRouterContext.Provider, { value: router as never }, node),
            ),
        ),
    );
}

function readNextBuiltCss() {
    const cssDir = path.join(root, '.next/static/css');
    const chunks = readdirSync(cssDir)
        .filter((name) => name.endsWith('.css'))
        .sort()
        .map((name) => readFileSync(path.join(cssDir, name), 'utf8'));
    assert.ok(chunks.length > 0, 'run next build before playwright screenshots');
    return chunks.join('\n');
}

const snapshot: DieselPriceSnapshot = {
    asOfDate: '2026-12-21',
    syncedAt: '2026-12-22T11:00:00.000Z',
    source: 'eia_fallback',
    nationalWeekChange: -0.2,
    national: { stateCode: 'US', pumpPrice: 4.78, iftaTaxRate: 0, netAfterIfta: 4.78, change7d: -0.2, source: 'eia_fallback', asOfDate: '2026-12-21', syncedAt: '2026-12-22T11:00:00.000Z' },
    states: [],
};

const report: IftaQuarterReport = {
    quarter: { key: '2026-Q4', year: 2026, quarter: 4, start: '2026-10-01', end: '2026-12-31' },
    trips: [
        {
            id: 'trip-1',
            logDate: '2026-12-20',
            jurisdiction: 'TX',
            miles: 214.4,
            vehicleId: '11',
            unitNumber: '101',
            source: 'motive',
            externalId: '9001',
            notes: null,
        },
    ],
    milesByState: [{ jurisdiction: 'TX', miles: 214.4, source: 'motive' }],
    milesByTruck: [{ unitNumber: '101', miles: 214.4 }],
    fuelByState: [{ jurisdiction: 'TX', gallons: 80, totalCents: 32000 }],
    filing: [{ jurisdiction: 'TX', miles: 214.4, gallons: 80, mpg: 2.68, taxableGallons: 80, taxRate: 0.2, taxDue: 0 }],
};

test('Motive trucks match by stored id, then VIN, then unit number, and ambiguous rows need review', () => {
    const units = [
        { id: 'a', motiveVehicleId: '11', vin: 'VIN-A', unitNumber: '101', status: 'active' },
        { id: 'b', motiveVehicleId: null, vin: 'VIN-B', unitNumber: '102', status: 'active' },
        { id: 'c', motiveVehicleId: null, vin: null, unitNumber: '103', status: 'active' },
        { id: 'd', motiveVehicleId: null, vin: null, unitNumber: '103', status: 'active' },
    ];
    assert.equal(matchMotiveTruck({ motiveId: '11', vin: 'VIN-B', unitNumber: '102' }, units).kind, 'match');
    const byVin = matchMotiveTruck({ motiveId: '99', vin: 'VIN-B', unitNumber: '999' }, units);
    assert.equal(byVin.kind, 'match');
    if (byVin.kind === 'match') {
        assert.equal(byVin.matchedBy, 'vin');
    }
    const byUnit = matchMotiveTruck({ motiveId: '98', vin: null, unitNumber: '102' }, units);
    assert.equal(byUnit.kind, 'match');
    if (byUnit.kind === 'match') {
        assert.equal(byUnit.matchedBy, 'unit_number');
    }
    assert.equal(matchMotiveTruck({ motiveId: '97', vin: null, unitNumber: '103' }, units).kind, 'review');
    assert.equal(matchMotiveTruck({ motiveId: '96', vin: null, unitNumber: '404' }, units).kind, 'create');
});

test('Motive drivers match by email, then username or phone, and ambiguous rows need review', () => {
    const people = [
        { userId: '1', email: 'ann@fleet.test', phone: '5125550100', username: 'ann' },
        { userId: '2', email: 'bob@fleet.test', phone: '5125550101', username: 'bob' },
        { userId: '3', email: 'cara@fleet.test', phone: '5125550101', username: 'cara' },
    ];
    const byEmail = matchMotiveDriver({ email: 'ann@fleet.test', username: 'bob', phone: '5125550101' }, people);
    assert.equal(byEmail.kind, 'match');
    if (byEmail.kind === 'match') {
        assert.equal(byEmail.matchedBy, 'email');
    }
    const byUsername = matchMotiveDriver({ email: null, username: 'bob', phone: null }, people);
    assert.equal(byUsername.kind, 'match');
    if (byUsername.kind === 'match') {
        assert.equal(byUsername.matchedBy, 'username');
    }
    assert.equal(matchMotiveDriver({ email: null, username: null, phone: '512-555-0101' }, people).kind, 'review');
    assert.equal(matchMotiveDriver({ email: 'nobody@fleet.test', username: 'nobody', phone: null }, people).kind, 'none');
});

test('per-load IFTA miles plus unassigned miles reconcile exactly to the Motive quarter summary', () => {
    const allocation = allocateIftaTrips(
        [
            { id: 't1', date: '2026-12-20', miles: 120.4, vehicleId: '11' },
            { id: 't2', date: '2026-12-21', miles: 80.1, vehicleId: '11' },
            { id: 't3', date: '2026-12-22', miles: 40.5, vehicleId: '11' },
        ],
        [{ loadId: 'load-1', vehicleId: '11', start: '2026-12-20T08:00:00.000Z', end: '2026-12-21T18:00:00.000Z' }],
        241,
    );
    assert.equal(allocation.loadMiles['load-1'], 200.5);
    assert.equal(allocation.unassignedMiles, 40.5);
    assert.equal(allocation.allocatedMiles + allocation.unassignedMiles, allocation.summaryMiles);
    assert.equal(allocation.reconciles, true);
    const broken = allocateIftaTrips([{ id: 't1', date: '2026-12-20', miles: 10, vehicleId: '11' }], [], 12);
    assert.equal(broken.reconciles, false);
});

test('missing ELD readings stay missing instead of becoming zero miles', () => {
    assert.deepEqual(milesFromEldPoints([]), { status: 'missing', miles: null });
    assert.deepEqual(
        milesFromEldPoints([
            { recordedAt: '2026-12-20T08:00:00.000Z', lat: 30.2, lon: -97.7, odometer: 1000 },
            { recordedAt: '2026-12-20T12:00:00.000Z', lat: 30.2, lon: -97.7, odometer: 1000 },
        ]),
        { status: 'missing', miles: null },
    );
    const ready = milesFromEldPoints([
        { recordedAt: '2026-12-20T08:00:00.000Z', lat: 30.2, lon: -97.7, odometer: 1000 },
        { recordedAt: '2026-12-20T12:00:00.000Z', lat: 31.2, lon: -97.6, odometer: 1184.2 },
    ]);
    assert.equal(ready.status, 'ready');
    assert.equal(ready.miles, 184.2);
    assert.equal(loadReadyForEldMiles('2026-12-20T12:00:00.000Z', new Date('2026-12-20T12:14:00.000Z')), false);
    assert.equal(loadReadyForEldMiles('2026-12-20T12:00:00.000Z', new Date('2026-12-20T12:15:00.000Z')), true);
});

test('Motive webhook registration lists the required events and needs a 20-character secret', () => {
    assert.deepEqual([...MOTIVE_WEBHOOK_ACTIONS], [
        'vehicle_upserted',
        'user_upserted',
        'vehicle_location_updated',
        'user_duty_status_updated',
        'inspection_report_upserted',
        'fault_code_opened',
        'fault_code_closed',
        'hos_violation_upserted',
    ]);
    assert.equal(motiveWebhookRegistrationUrl({ url: 'https://dev.tevu.app/api/integrations/motive/webhook', secret: 'short' }), null);
    const url = motiveWebhookRegistrationUrl({ url: 'https://dev.tevu.app/api/integrations/motive/webhook', secret: '12345678901234567890' });
    assert.ok(url?.startsWith('https://api.gomotive.com/v1/company_webhooks?'));
    assert.match(url ?? '', /hos_violation_upserted/);
    assert.match(read('lib/integrations/motive/sync.ts'), /needs_reauth/);
    assert.match(read('components/settings/marketplace/marketplace-catalog.tsx'), /Needs attention/);
    assert.match(read('lib/integrations/store.ts'), /Reconnect Motive/);
});

test('playwright: IFTA and Fuel pages show the Motive badge and locked state', async () => {
    const { chromium } = await import('playwright');
    const artifactDir = '/opt/cursor/artifacts';
    mkdirSync(artifactDir, { recursive: true });
    const css = readNextBuiltCss();
    const pages = [
        {
            name: 'ifta-report-motive-locked-1440',
            html: renderPage(createElement(IftaWorkspace, { title: 'IFTA Report', report, view: 'report', iftaLocked: true }), '/ifta'),
            marker: '[data-ifta-workspace="report"]',
        },
        {
            name: 'fuel-list-motive-badge-1440',
            html: renderPage(
                createElement(FuelScreen, {
                    snapshot,
                    fuelLocked: true,
                    iftaLocked: true,
                    fuelRows: [
                        {
                            id: 'fuel-1',
                            purchasedAt: '2026-12-20T15:00:00.000Z',
                            gallons: 80,
                            totalCents: 32000,
                            jurisdiction: 'TX',
                            vendor: 'Pilot',
                            stationCity: 'Dallas',
                            odometer: 412880,
                            source: 'motive',
                            notes: null,
                        },
                    ],
                }),
                '/fuel',
            ),
            marker: '[data-fuel-log]',
        },
        {
            name: 'fuel-list-motive-badge-390',
            html: renderPage(
                createElement(FuelScreen, {
                    snapshot,
                    fuelLocked: false,
                    iftaLocked: false,
                    fuelRows: [
                        {
                            id: 'fuel-1',
                            purchasedAt: '2026-12-20T15:00:00.000Z',
                            gallons: 80,
                            totalCents: 32000,
                            jurisdiction: 'TX',
                            vendor: 'Pilot',
                            stationCity: 'Dallas',
                            odometer: 412880,
                            source: 'motive',
                            notes: null,
                        },
                    ],
                }),
                '/fuel',
            ),
            marker: '[data-fuel-log]',
            width: 390,
        },
    ] as const;

    const browser = await chromium.launch();
    try {
        for (const shot of pages) {
            const htmlPath = path.join(root, `.tmp/${shot.name}.html`);
            mkdirSync(path.dirname(htmlPath), { recursive: true });
            writeFileSync(
                htmlPath,
                `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><style>${css}</style></head><body class="bg-[#fafafa] p-6">${shot.html}</body></html>`,
            );
            const page = await browser.newPage({ viewport: { width: shot.width ?? 1440, height: 900 } });
            await page.goto(`file://${htmlPath}`);
            const text = await page.locator(shot.marker).innerText();
            assert.match(text, /Synced from Motive/);
            if (shot.name === 'ifta-report-motive-locked-1440') {
                assert.match(text, /Synced automatically from Motive/);
            }
            if (shot.name === 'fuel-list-motive-badge-1440') {
                assert.match(text, /Synced automatically from Motive/);
                assert.equal(await page.locator('button:has-text("Add fuel")').isDisabled(), true);
            }
            await page.screenshot({ path: path.join(artifactDir, `${shot.name}.png`), fullPage: true });
            await page.close();
        }
    } finally {
        await browser.close();
    }
});
