import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime.js';
import LoadDetail from '../components/loads/load-detail';
import {
    applyMarkDelivered,
    applyMarkPickedUp,
    canSignLoadDocument,
    canViewLoadFinancials,
    driverPayloadExposesSecrets,
    driverStatusAction,
    formatDetailTimestamp,
    loadVisibleToActor,
    presentLoadDetail,
    revenuePerMile,
    stepperForStatus,
    totalRevenueCents,
    type LoadDetailInput,
    type LoadDetailView,
} from '../lib/loads/detail';

const root = process.cwd();

function read(relativePath: string): string {
    return readFileSync(path.join(root, relativePath), 'utf8');
}

const router = {
    back() {},
    forward() {},
    refresh() {},
    push() {},
    replace() {},
    prefetch() {},
};

function render(node: ReactNode): string {
    return renderToStaticMarkup(createElement(AppRouterContext.Provider, { value: router as never }, node));
}

function sample(patch: Partial<LoadDetailInput> = {}): LoadDetailInput {
    return {
        id: '11111111-1111-4111-8111-111111111111',
        loadNumber: '7155562',
        status: 'in_route',
        agentCode: 'LTL',
        brokerOrAgent: 'North Agent',
        driverName: 'Nielson Paula',
        truckNumber: '317',
        originCity: 'Fort Smith',
        originState: 'AR',
        destinationCity: 'Sunrise',
        destinationState: 'FL',
        pickedUpAt: '2026-12-23T13:42:00.000Z',
        deliveredAt: null,
        loadedMiles: 898,
        linehaulCents: 185000,
        fscCents: 24000,
        accessorialsCents: 7500,
        bcoSharePercent: 65,
        bcoGrossCents: 151250,
        rpm: 1.6841,
        documents: [
            { id: 'rc-1', docType: 'rate_confirmation', fileName: 'RateCon_7155562.pdf' },
            { id: 'bol-1', docType: 'bol', fileName: 'BOL-7155562.pdf' },
        ],
        ...patch,
    };
}

const TENANT_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const TENANT_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

test('financial roles match the app role list', () => {
    for (const role of ['platform_super_admin', 'tenant_owner', 'dispatcher'] as const) {
        assert.equal(canViewLoadFinancials(role), true);
        assert.equal(canSignLoadDocument(role, 'rate_confirmation'), true);
    }
    assert.equal(canViewLoadFinancials('driver'), false);
    assert.equal(canViewLoadFinancials('unassigned'), false);
    assert.equal(canSignLoadDocument('driver', 'rate_confirmation'), false);
    assert.equal(canSignLoadDocument('driver', 'bol'), true);
    assert.equal(canSignLoadDocument('driver', 'pod'), true);
    assert.equal(canSignLoadDocument('unassigned', 'pod'), false);
});

test('a driver load detail payload omits rate confirmation and money', () => {
    const view = presentLoadDetail(sample(), 'driver');
    assert.equal(view.showFinancials, false);
    assert.equal(view.financials, null);
    assert.equal(view.rateConfirmation, null);
    assert.equal(view.showDriverActions, true);
    assert.equal(view.showSettledPill, false);
    assert.deepEqual(
        view.documents.map((document) => document.kind),
        ['bol', 'pod'],
    );
    assert.equal(view.documents.find((document) => document.kind === 'pod')?.pill?.label, 'POD Pending');
    assert.equal(
        driverPayloadExposesSecrets(view, ['RateCon_7155562.pdf', '185000', '151250', '$1,850.00', '$2,165.00', 'bcoSharePercent']),
        false,
    );
});

test('office roles see the rate confirmation, revenue, and settled pill', () => {
    const delivered = sample({
        status: 'settled',
        deliveredAt: '2026-12-24T19:15:00.000Z',
        documents: [
            { id: 'rc-1', docType: 'rate_confirmation', fileName: 'RateCon_7155562.pdf' },
            { id: 'bol-1', docType: 'bol', fileName: 'BOL-7155562.pdf' },
            { id: 'pod-1', docType: 'pod', fileName: 'POD-7155562.jpg' },
        ],
    });
    for (const role of ['tenant_owner', 'dispatcher', 'platform_super_admin'] as const) {
        const view = presentLoadDetail(delivered, role);
        assert.equal(view.showFinancials, true);
        assert.equal(view.showDriverActions, false);
        assert.equal(view.showSettledPill, true);
        assert.equal(view.rateConfirmation?.fileName, 'RateCon_7155562.pdf');
        assert.equal(view.rateConfirmation?.subtitle, 'PDF · attached from import');
        assert.equal(view.financials?.linehaul, '$1,850.00');
        assert.equal(view.financials?.fuelSurcharge, '$240.00');
        assert.equal(view.financials?.accessorials, '$75.00');
        assert.equal(view.financials?.totalRevenue, '$2,165.00');
        assert.equal(view.financials?.ratePerMile, '$2.41');
        assert.equal(view.financials?.deadheadMiles, '—');
        assert.equal(view.hazmat, false);
        assert.equal(view.documents.find((document) => document.kind === 'rate_confirmation')?.pill?.label, 'Reviewed');
        assert.equal(view.documents.find((document) => document.kind === 'pod')?.pill?.label, 'POD Uploaded');
        assert.equal(view.statusPill.label, 'Delivered');
    }
    assert.equal(totalRevenueCents({ linehaulCents: 185000, fscCents: 24000, accessorialsCents: 7500 }), 216500);
    assert.equal(revenuePerMile(216500, 898), 2.41);
});

test('mark picked up and mark delivered follow the cab transitions', () => {
    assert.deepEqual(applyMarkPickedUp('booked'), { ok: true, status: 'in_route' });
    assert.equal(applyMarkPickedUp('picked_up').ok, false);
    assert.equal(applyMarkPickedUp('in_route').ok, false);
    assert.equal(applyMarkPickedUp('delivered').ok, false);
    assert.equal(applyMarkPickedUp('settled').ok, false);
    assert.deepEqual(applyMarkDelivered('in_route'), { ok: true, status: 'delivered' });
    assert.equal(applyMarkDelivered('booked').ok, false);
    assert.equal(applyMarkDelivered('picked_up').ok, false);
    assert.equal(applyMarkDelivered('delivered').ok, false);
    assert.equal(applyMarkDelivered('settled').ok, false);
    assert.equal(driverStatusAction('booked'), 'mark-picked-up');
    assert.equal(driverStatusAction('picked_up'), 'none');
    assert.equal(driverStatusAction('in_route'), 'mark-delivered');
    assert.equal(driverStatusAction('delivered'), 'delivered-banner');
    assert.equal(driverStatusAction('settled'), 'delivered-banner');
});

test('the stepper stays at four steps and never includes settled', () => {
    for (const status of ['booked', 'picked_up', 'in_route', 'delivered', 'settled']) {
        const steps = stepperForStatus(status);
        assert.deepEqual(
            steps.map((step) => step.label),
            ['Booked', 'Picked Up', 'En Route', 'Delivered'],
        );
    }
    const booked = stepperForStatus('booked');
    assert.equal(booked[0]?.phase, 'current');
    assert.equal(booked[1]?.phase, 'upcoming');
    const enRoute = stepperForStatus('in_route');
    assert.equal(enRoute[0]?.phase, 'complete');
    assert.equal(enRoute[1]?.phase, 'complete');
    assert.equal(enRoute[2]?.phase, 'current');
    assert.equal(enRoute[3]?.phase, 'upcoming');
    const delivered = stepperForStatus('delivered');
    assert.ok(delivered.every((step) => step.phase === 'complete'));
});

test('recorded timestamps use the approved date and time shape', () => {
    assert.equal(formatDetailTimestamp('2026-12-23T13:42:00.000Z', 'America/New_York'), 'Dec 23, 2026 · 8:42 AM');
    assert.equal(formatDetailTimestamp('2026-12-24T19:15:00.000Z', 'America/New_York'), 'Dec 24, 2026 · 2:15 PM');
});

test('one carrier cannot read another carrier load', () => {
    assert.equal(loadVisibleToActor({ role: 'driver', tenantId: TENANT_A }, TENANT_B), false);
    assert.equal(loadVisibleToActor({ role: 'tenant_owner', tenantId: TENANT_A }, TENANT_B), false);
    assert.equal(loadVisibleToActor({ role: 'dispatcher', tenantId: TENANT_A }, TENANT_A), true);
    assert.equal(loadVisibleToActor({ role: 'platform_super_admin', tenantId: null }, TENANT_B), true);
    assert.equal(loadVisibleToActor({ role: 'driver', tenantId: null }, TENANT_A), false);
});

test('driver screens show the next cab action and hide billing', () => {
    const booked = render(createElement(LoadDetail, { view: presentLoadDetail(sample({ status: 'booked', pickedUpAt: null }), 'driver') }));
    assert.match(booked, /Mark Picked Up/);
    assert.doesNotMatch(booked, /Mark Delivered &amp; Scan POD/);
    assert.match(booked, /data-driver-actions="mark-picked-up"/);
    assert.match(booked, /xl:hidden/);
    assert.match(booked, /Pending · recorded on tap/);
    assert.doesNotMatch(booked, /Financial Summary/);
    assert.doesNotMatch(booked, /Rate Confirmation/);

    const enRoute = render(createElement(LoadDetail, { view: presentLoadDetail(sample(), 'driver') }));
    assert.match(enRoute, /Mark Delivered &amp; Scan POD/);
    assert.doesNotMatch(enRoute, /Mark Picked Up/);
    assert.match(enRoute, /data-load-detail="driver"/);

    const pickedUp = render(createElement(LoadDetail, { view: presentLoadDetail(sample({ status: 'picked_up' }), 'driver') }));
    assert.doesNotMatch(pickedUp, /Mark Picked Up/);
    assert.doesNotMatch(pickedUp, /Mark Delivered &amp; Scan POD/);
    assert.match(pickedUp, /data-driver-actions="none"/);

    const delivered = render(
        createElement(LoadDetail, {
            view: presentLoadDetail(sample({ status: 'delivered', deliveredAt: '2026-12-24T19:15:00.000Z', documents: sample().documents }), 'driver'),
        }),
    );
    assert.match(delivered, />Delivered</);
    assert.doesNotMatch(delivered, /Mark Delivered &amp; Scan POD/);
    assert.match(delivered, /POD Missing/);
    assert.doesNotMatch(delivered, />Settled</);

    const skipped = render(
        createElement(LoadDetail, {
            view: presentLoadDetail(
                sample({
                    status: 'delivered',
                    deliveredAt: '2026-12-24T19:15:00.000Z',
                    documents: [...sample().documents, { id: 'pod-1', docType: 'pod', fileName: 'pod.jpg' }],
                }),
                'driver',
            ),
        }),
    );
    assert.match(skipped, /POD Uploaded/);
});

test('office screens show billing and omit driver action buttons', () => {
    const view: LoadDetailView = presentLoadDetail(
        sample({
            status: 'settled',
            deliveredAt: '2026-12-24T19:15:00.000Z',
            documents: [...sample().documents, { id: 'pod-1', docType: 'pod', fileName: 'pod.jpg' }],
        }),
        'dispatcher',
    );
    const html = render(createElement(LoadDetail, { view }));
    assert.match(html, /data-load-detail="office"/);
    assert.match(html, /Financial Summary/);
    assert.match(html, /Rate Confirmation/);
    assert.match(html, /View PDF/);
    assert.match(html, /Rate Confirmed/);
    assert.match(html, />Settled</);
    assert.match(html, /\$2,165\.00/);
    assert.match(html, /Deadhead Miles/);
    assert.doesNotMatch(html, /Mark Picked Up/);
    assert.doesNotMatch(html, /Mark Delivered &amp; Scan POD/);
    assert.doesNotMatch(html, /data-driver-actions/);
    assert.doesNotMatch(html, /Office only/);
    assert.doesNotMatch(html, /Hidden from Drivers/);
    assert.doesNotMatch(html, /Status view only/);
    assert.doesNotMatch(html, /billing staff only/);
});

test('load detail wiring strips billing on the server and denies rate confirmation links', () => {
    const page = read('app/(defaults)/loads/[id]/page.tsx');
    const actions = read('app/(defaults)/loads/actions.ts');
    const queries = read('lib/loads/queries.ts');
    const migration = read('supabase/migrations/20271221120000_load_detail_timestamps.sql');
    const shell = read('components/loads/loads-shell.tsx');
    const loading = read('app/(defaults)/loads/[id]/loading.tsx');
    const detail = read('components/loads/load-detail.tsx');

    assert.match(page, /presentLoadDetail\(/);
    assert.match(page, /getTenantLoad\(params\.id, \{ role: access\.role/);
    assert.match(queries, /LOAD_OPERATIONAL_COLUMNS/);
    assert.match(queries, /doc_type !== 'rate_confirmation'/);
    assert.match(actions, /canSignLoadDocument\(access\.role, row\.doc_type\)/);
    assert.match(actions, /applyMarkPickedUp\(row\.status\)/);
    assert.match(actions, /applyMarkDelivered\(row\.status\)/);
    assert.match(actions, /picked_up_at: row\.picked_up_at/);
    assert.match(actions, /delivered_at: row\.delivered_at/);
    assert.match(actions, /access\.role === 'driver' && nextStatus != null/);
    assert.match(actions, /Skip for now|uploadLoadPod/);
    assert.match(migration, /picked_up_at timestamptz/);
    assert.match(migration, /delivered_at timestamptz/);
    assert.match(migration, /ADD COLUMN IF NOT EXISTS picked_up_at/);
    assert.match(migration, /position\('\/rate-confirmations\/' IN name\) = 0/);
    assert.match(migration, /drivers cannot settle a load/);
    assert.doesNotMatch(migration, /Landstar/i);
    assert.match(shell, /LOAD_DETAIL_PATH/);
    assert.match(loading, /TevuLoader/);
    assert.doesNotMatch(loading, /Loading\.\.\./);
    assert.match(detail, /whitespace-nowrap/);
    assert.match(detail, /Skip for now/);
    assert.match(detail, /capture="environment"/);
    assert.doesNotMatch(detail, /tenant_id|RLS|multi-tenant|Office only/);
    assert.equal((detail.match(/label="Settled"/g) ?? []).length, 1);
    assert.doesNotMatch(detail, /Settled tag/);
});
