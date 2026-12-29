import assert from 'node:assert/strict';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime.js';
import { PathnameContext, SearchParamsContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime.js';
import { QuickBooksDetail } from '../components/settings/marketplace/quickbooks-detail';
import { canAccessPath, isPublicPath } from '../lib/auth/access';
import { denyHiddenIntegration, type MarketplaceActor } from '../lib/integrations/access';
import { exchangeQuickBooksToken, parseAttachableUpload } from '../lib/integrations/quickbooks/client';
import { QUICKBOOKS_AUTHORIZE_URL, quickBooksApiBase, quickBooksAuthorizeUrl, readQuickBooksConfig } from '../lib/integrations/quickbooks/config';
import {
    buildInvoicePayload,
    classTrackingEnabled,
    classifyQboError,
    invoiceIdsFromPayment,
    invoicePaymentStatus,
    matchCustomer,
    parseCdcEntities,
    settlementHasBillableAmount,
    shouldRecordPaymentHistory,
} from '../lib/integrations/quickbooks/invoice';
import { buildQuickBooksFeedRows, displayStatusForFeed } from '../lib/integrations/quickbooks/permissions';
import {
    accountOptionLabel,
    applySuggestedMappings,
    parseQuickBooksSyncSettings,
    uniqueQuickBooksAccounts,
} from '../lib/integrations/quickbooks/settings';
import { quickBooksWebhookSignature, quickBooksWebhookSignatureMatches } from '../lib/integrations/quickbooks/webhook-signature';
import { canOpenIntegration, visibleIntegrations } from '../lib/integrations/registry';
import { DEFAULT_MOTIVE_SYNC_SETTINGS } from '../lib/integrations/sync-settings';
import type { TenantIntegrationPublic } from '../lib/integrations/store';

const root = process.cwd();

function read(relativePath: string) {
    return readFileSync(path.join(root, relativePath), 'utf8');
}

function actor(partial: Partial<MarketplaceActor> & Pick<MarketplaceActor, 'role' | 'operatingMode'>): MarketplaceActor {
    return {
        userId: '00000000-0000-4000-8000-0000000000a1',
        tenantId: '00000000-0000-4000-8000-0000000000b1',
        ...partial,
    };
}

test('QuickBooks is available for leased-on and own-authority companies', () => {
    const leased = visibleIntegrations({ role: 'tenant_owner', operatingMode: 'leased_on' }).map((item) => item.slug);
    const owned = visibleIntegrations({ role: 'tenant_owner', operatingMode: 'own_authority' }).map((item) => item.slug);
    assert.equal(leased.includes('quickbooks'), true);
    assert.equal(owned.includes('quickbooks'), true);
    assert.equal(canOpenIntegration({ slug: 'quickbooks', role: 'tenant_owner', operatingMode: 'leased_on' }), true);
    assert.equal(denyHiddenIntegration(actor({ role: 'tenant_owner', operatingMode: 'leased_on' }), 'quickbooks'), null);
    assert.equal(canAccessPath('tenant_owner', '/api/integrations/quickbooks/sync'), true);
    assert.equal(isPublicPath('/api/integrations/quickbooks/webhook'), true);
    assert.equal(isPublicPath('/api/cron/quickbooks-sync'), true);
});

test('QuickBooks OAuth uses Intuit authorize URL, sandbox host, and accounting scope', () => {
    process.env.QUICKBOOKS_CLIENT_ID = 'client';
    process.env.QUICKBOOKS_CLIENT_SECRET = 'secret';
    process.env.QUICKBOOKS_REDIRECT_URI = 'https://dev.tevu.app/api/integrations/quickbooks/callback';
    process.env.QUICKBOOKS_ENVIRONMENT = 'sandbox';
    process.env.INTEGRATIONS_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
    const config = readQuickBooksConfig();
    assert.ok(config);
    assert.equal(config?.apiBase, 'https://sandbox-quickbooks.api.intuit.com');
    assert.equal(quickBooksApiBase('production'), 'https://quickbooks.api.intuit.com');
    const url = new URL(quickBooksAuthorizeUrl(config!, 'state-1'));
    assert.equal(url.origin + url.pathname, QUICKBOOKS_AUTHORIZE_URL);
    assert.equal(url.searchParams.get('scope'), 'com.intuit.quickbooks.accounting');
    assert.equal(url.searchParams.get('state'), 'state-1');
});

test('QuickBooks token exchange and refresh rotation keep the new refresh token', async () => {
    process.env.QUICKBOOKS_CLIENT_ID = 'client';
    process.env.QUICKBOOKS_CLIENT_SECRET = 'secret';
    process.env.QUICKBOOKS_REDIRECT_URI = 'https://dev.tevu.app/api/integrations/quickbooks/callback';
    process.env.INTEGRATIONS_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
    const config = readQuickBooksConfig();
    assert.ok(config);
    const calls: Array<{ url: string; body: string; authorization: string | null }> = [];
    const fetchImpl: typeof fetch = async (input, init) => {
        calls.push({
            url: String(input),
            body: String(init?.body ?? ''),
            authorization: new Headers(init?.headers).get('authorization'),
        });
        const grant = new URLSearchParams(String(init?.body ?? '')).get('grant_type');
        if (grant === 'refresh_token') {
            return new Response(JSON.stringify({ access_token: 'access-2', refresh_token: 'refresh-2', expires_in: 3600 }), { status: 200 });
        }
        return new Response(JSON.stringify({ access_token: 'access-1', refresh_token: 'refresh-1', expires_in: 3600 }), { status: 200 });
    };
    const first = await exchangeQuickBooksToken(config!, { grant_type: 'authorization_code', code: 'abc' }, fetchImpl);
    assert.equal(first.access_token, 'access-1');
    const refreshed = await exchangeQuickBooksToken(config!, { grant_type: 'refresh_token', refresh_token: 'refresh-1' }, fetchImpl);
    assert.equal(refreshed.refresh_token, 'refresh-2');
    assert.match(calls[0]?.authorization ?? '', /^Basic /);
    assert.match(read('lib/integrations/quickbooks/tokens.ts'), /refreshed\.refresh_token \?\? refreshToken/);
    assert.match(read('lib/integrations/quickbooks/tokens.ts'), /invalid_grant/);
});

test('invoice payload is idempotent when a QuickBooks id and SyncToken are stored', () => {
    const created = buildInvoicePayload({
        customerQboId: '9',
        docNumber: '10482',
        lines: [
            { description: 'Linehaul', amountCents: 200000, itemId: '11', accountId: '1' },
            { description: 'Fuel surcharge', amountCents: 25000, itemId: '12', accountId: '2' },
        ],
    });
    assert.equal(created.DocNumber, '10482');
    assert.equal(created.Id, undefined);
    const createdLines = created.Line as Array<{ SalesItemLineDetail?: { ItemRef?: { value?: string } } }>;
    assert.equal(createdLines[0]?.SalesItemLineDetail?.ItemRef?.value, '11');
    const updated = buildInvoicePayload({
        customerQboId: '9',
        docNumber: '10482',
        existingId: '55',
        syncToken: '3',
        lines: [{ description: 'Linehaul', amountCents: 200000, itemId: '11', accountId: '1' }],
    });
    assert.equal(updated.Id, '55');
    assert.equal(updated.SyncToken, '3');
    assert.equal(updated.sparse, true);
});

test('CDC payment pull-back maps Paid, Partially paid, and Overdue', () => {
    const parsed = parseCdcEntities({
        CDCResponse: [
            {
                QueryResponse: [
                    {
                        Invoice: [{ Id: '55', DocNumber: '10471', TotalAmt: 1980, Balance: 0, SyncToken: '2' }],
                        Payment: [{ Id: '77', TotalAmt: 1980 }],
                    },
                ],
            },
        ],
    });
    assert.equal(parsed.invoices.length, 1);
    assert.equal(parsed.payments.length, 1);
    assert.equal(invoicePaymentStatus({ totalCents: 198000, balanceCents: 0, dueDate: '2026-12-01', todayIso: '2026-12-29' }), 'paid');
    assert.equal(invoicePaymentStatus({ totalCents: 198000, balanceCents: 50000, dueDate: '2026-12-31', todayIso: '2026-12-29' }), 'partially_paid');
    assert.equal(invoicePaymentStatus({ totalCents: 198000, balanceCents: 198000, dueDate: '2026-12-01', todayIso: '2026-12-29' }), 'overdue');
});

test('error queue classifies duplicate DocNumber and duplicate name', () => {
    assert.match(classifyQboError('Duplicate Document Number Error').hint, /invoice number/i);
    assert.match(classifyQboError('Duplicate Name Exists Error').hint, /name already exists/i);
});

test('Classes feed is not_in_plan when the company cannot track classes', () => {
    assert.equal(classTrackingEnabled({ Preferences: { AccountingInfoPrefs: { ClassTrackingPerTxn: false } } }), false);
    assert.equal(classTrackingEnabled({ Preferences: { AccountingInfoPrefs: { ClassTrackingPerTxnLine: true } } }), true);
    const status = displayStatusForFeed({ connectionStatus: 'connected', feedStatus: 'not_in_plan' });
    assert.equal(status.displayStatus, 'not_in_plan');
    assert.match(read('lib/integrations/quickbooks/sync.ts'), /not_in_plan/);
});

test('customer match prefers email, then DisplayName', () => {
    const matched = matchCustomer(
        [
            { Id: '2', DisplayName: 'Broker Co' },
            { Id: '1', DisplayName: 'Other', PrimaryEmailAddr: { Address: 'a@tevu.test' } },
        ],
        { displayName: 'Broker Co', email: 'a@tevu.test' },
    );
    assert.equal(matched?.Id, '1');
});

test('QuickBooks webhook signatures use HMAC-SHA256 of the raw body', () => {
    const body = '{"eventNotifications":[]}';
    const token = 'verifier-token';
    const signature = quickBooksWebhookSignature(body, token);
    assert.equal(quickBooksWebhookSignatureMatches(body, token, signature), true);
    assert.equal(quickBooksWebhookSignatureMatches(body, token, 'nope'), false);
});

test('QuickBooks sync settings default to hourly automatic sync', () => {
    const parsed = parseQuickBooksSyncSettings({});
    assert.equal(parsed.frequency, 'hourly');
    assert.equal(parsed.createInvoiceOnDelivered, true);
    assert.equal(parsed.tagTruckClass, false);
    assert.equal(parseQuickBooksSyncSettings({ frequency: 'manual' }).frequency, 'manual');
});

test('finished QuickBooks feeds leave Syncing and keep Last synced', () => {
    const running = displayStatusForFeed({ connectionStatus: 'connected', feedStatus: 'ok', logStatus: 'running', syncRunning: true });
    assert.equal(running.displayStatus, 'syncing');
    const synced = displayStatusForFeed({ connectionStatus: 'connected', feedStatus: 'ok', logStatus: 'success', recordsUpserted: 10 });
    assert.equal(synced.displayStatus, 'synced');
    assert.equal(synced.statusLabel, 'Synced');
    const empty = displayStatusForFeed({ connectionStatus: 'connected', feedStatus: 'ok', logStatus: 'success', recordsUpserted: 0 });
    assert.equal(empty.displayStatus, 'waiting_for_data');
    const attention = displayStatusForFeed({ connectionStatus: 'connected', feedStatus: 'error', logStatus: 'error' });
    assert.equal(attention.displayStatus, 'needs_attention');
    const rows = buildQuickBooksFeedRows({
        connectionStatus: 'connected',
        feedStatus: { payments: 'ok', fuel_expenses: 'ok', settlements: 'ok', documents: 'ok', accounts: 'ok', customers_invoices: 'ok' },
        logsByFeed: {
            payments: { status: 'success', recordsUpserted: 0, finishedAt: '2026-12-29T14:04:00.000Z' },
            fuel_expenses: { status: 'success', recordsUpserted: 10, finishedAt: '2026-12-29T14:04:00.000Z' },
            settlements: { status: 'success', recordsUpserted: 2, finishedAt: '2026-12-29T14:04:00.000Z' },
            documents: { status: 'success', recordsUpserted: 0, finishedAt: '2026-12-29T14:04:00.000Z' },
        },
        lastSyncedAt: '2026-12-29T14:04:00.000Z',
    });
    assert.equal(rows.every((row) => row.displayStatus !== 'syncing'), true);
    assert.equal(rows.find((row) => row.id === 'fuel_expenses')?.displayStatus, 'synced');
    assert.match(rows.find((row) => row.id === 'payments')?.lastSyncedLabel ?? '', /Last synced:/);
    assert.doesNotMatch(rows.find((row) => row.id === 'payments')?.lastSyncedLabel ?? '', /Never/);
    assert.match(read('lib/integrations/quickbooks/sync.ts'), /finishFeed\('payments'/);
    assert.match(read('lib/integrations/quickbooks/sync.ts'), /finishFeed\('fuel_expenses'/);
    assert.match(read('lib/integrations/quickbooks/sync.ts'), /finishFeed\('settlements'/);
    assert.match(read('lib/integrations/quickbooks/sync.ts'), /finishFeed\('documents'/);
});

test('payment pull records real amounts and skips empty unpaid history', () => {
    assert.equal(shouldRecordPaymentHistory('unpaid', 0), false);
    assert.equal(shouldRecordPaymentHistory('paid', 198000), true);
    assert.equal(shouldRecordPaymentHistory('partially_paid', 50000), true);
    const parsed = parseCdcEntities({
        CDCResponse: [{ QueryResponse: { Invoice: { Id: '55', TotalAmt: 1980, Balance: 0 }, Payment: { Id: '77', Line: [{ LinkedTxn: [{ TxnId: '55', TxnType: 'Invoice' }] }] } } }],
    });
    assert.equal(parsed.invoices[0]?.Id, '55');
    assert.deepEqual(invoiceIdsFromPayment(parsed.payments[0] ?? {}), ['55']);
    assert.match(read('lib/integrations/quickbooks/sync.ts'), /shouldRecordPaymentHistory/);
    assert.match(read('lib/integrations/quickbooks/sync.ts'), /\/invoice\/\$\{encodeURIComponent\(qboId\)\}/);
});

test('$0 settlements are skipped instead of posting a bill', () => {
    assert.equal(settlementHasBillableAmount(0, [0, 0]), false);
    assert.equal(settlementHasBillableAmount(0, [12500]), true);
    assert.equal(settlementHasBillableAmount(84000, []), true);
    assert.match(read('lib/integrations/quickbooks/sync.ts'), /settlementHasBillableAmount/);
    assert.match(read('lib/integrations/quickbooks/sync.ts'), /This settlement is \$0\.00/);
});

const SANDBOX_CHART_OF_ACCOUNTS = [
    { qboId: '35', name: 'Checking', accountType: 'Bank' },
    { qboId: '36', name: 'Savings', accountType: 'Bank' },
    { qboId: '84', name: 'Accounts Receivable (A/R)', accountType: 'Accounts Receivable' },
    { qboId: '81', name: 'Inventory Asset', accountType: 'Other Current Asset' },
    { qboId: '3', name: 'Undeposited Funds', accountType: 'Other Current Asset', accountSubType: 'UndepositedFunds' },
    { qboId: '1', name: 'Services', accountType: 'Income' },
    { qboId: '45', name: 'Design income', accountType: 'Income' },
    { qboId: '48', name: 'Landscaping Services', accountType: 'Income' },
    { qboId: '49', name: 'Landscaping Services:Job Materials', accountType: 'Income' },
    { qboId: '50', name: 'Landscaping Services:Labor:Maintenance and Repair', accountType: 'Income' },
    { qboId: '51', name: 'Pest Control Services', accountType: 'Income' },
    { qboId: '52', name: 'Sales of Product Income', accountType: 'Income' },
    { qboId: '53', name: 'Billable Expense Income', accountType: 'Income' },
    { qboId: '54', name: 'Other Income', accountType: 'Other Income' },
    { qboId: '80', name: 'Cost of Goods Sold', accountType: 'Cost of Goods Sold' },
    { qboId: '55', name: 'Advertising', accountType: 'Expense' },
    { qboId: '56', name: 'Automobile', accountType: 'Expense' },
    { qboId: '57', name: 'Automobile:Fuel', accountType: 'Expense' },
    { qboId: '58', name: 'Fuel', accountType: 'Expense' },
    { qboId: '59', name: 'Bank Charges', accountType: 'Expense' },
    { qboId: '60', name: 'Job Expenses:Maintenance and Repair', accountType: 'Expense' },
    { qboId: '61', name: 'Maintenance and Repair', accountType: 'Expense' },
    { qboId: '62', name: 'Maintenance and Repair', accountType: 'Expense' },
    { qboId: '63', name: 'Depreciation', accountType: 'Other Expense' },
    { qboId: '64', name: 'Landscaping:Depreciation', accountType: 'Other Expense' },
    { qboId: '65', name: 'Commissions & fees', accountType: 'Expense' },
];

test('account mapping suggests sandbox defaults and keeps dropdown labels distinct', () => {
    const accounts = uniqueQuickBooksAccounts(SANDBOX_CHART_OF_ACCOUNTS);
    assert.equal(accounts.length, SANDBOX_CHART_OF_ACCOUNTS.length);
    assert.equal(accountOptionLabel(accounts.find((account) => account.qboId === '45')!), 'Design income · Income');
    const mapped = applySuggestedMappings(
        {
            linehaulIncome: null,
            fuelSurchargeIncome: null,
            accessorialIncome: null,
            fuelExpense: null,
            repairsExpense: null,
            factoringFees: null,
            undepositedFunds: null,
        },
        accounts,
    );
    const byId = new Map(accounts.map((account) => [account.qboId, account]));
    const fuel = byId.get(mapped.fuelExpense ?? '');
    assert.ok(fuel);
    assert.equal(fuel?.accountType, 'Expense');
    assert.ok(fuel?.name === 'Automobile:Fuel' || fuel?.name === 'Fuel');
    assert.equal(byId.get(mapped.undepositedFunds ?? '')?.name, 'Undeposited Funds');
    assert.equal(byId.get(mapped.undepositedFunds ?? '')?.accountType, 'Other Current Asset');
    for (const key of ['linehaulIncome', 'fuelSurchargeIncome', 'accessorialIncome'] as const) {
        const account = byId.get(mapped[key] ?? '');
        assert.ok(account, `${key} should be suggested`);
        assert.notEqual(account?.accountType, 'Expense');
        assert.ok(account?.accountType === 'Income' || account?.accountType === 'Other Income');
    }
    assert.equal(byId.get(mapped.repairsExpense ?? '')?.accountType, 'Expense');
    assert.match(byId.get(mapped.repairsExpense ?? '')?.name ?? '', /repair|maintenance/i);
    assert.equal(byId.get(mapped.factoringFees ?? '')?.name, 'Bank Charges');
    assert.equal(mapped.fuelSurchargeIncome, mapped.linehaulIncome);
    assert.equal(parseAttachableUpload({ AttachableResponse: [{ Attachable: { Id: '91', SyncToken: '0' } }] })?.Id, '91');
    assert.match(read('components/settings/marketplace/quickbooks-detail.tsx'), /accountOptionLabel/);
    assert.match(read('components/settings/marketplace/quickbooks-detail.tsx'), /pb-28/);
    assert.match(read('app/api/integrations/quickbooks/sync/route.ts'), /export async function GET/);
});

test('QuickBooks migration is idempotent and isolates tenants', async () => {
    const db = new PGlite({ extensions: { pgcrypto } });
    try {
        await db.exec(read('supabase/tests/bootstrap_auth_stub.sql'));
        await db.exec(read('supabase/migrations/20261217183000_create_tenants.sql'));
        await db.exec(read('supabase/migrations/20261218043000_create_user_access.sql'));
        await db.exec(read('supabase/migrations/20261218060000_create_loads_and_documents.sql'));
        await db.exec(read('supabase/migrations/20270101120000_public_api_v1.sql'));
        await db.exec(read('supabase/migrations/20271226120000_create_equipment_maintenance.sql'));
        await db.exec(read('supabase/migrations/20271227120000_create_gps_breadcrumbs.sql'));
        await db.exec(read('supabase/migrations/20270202120000_create_fuel_purchases.sql'));
        await db.exec(read('supabase/migrations/20271228120000_integrations_marketplace.sql'));
        await db.exec(read('supabase/migrations/20271229120000_motive_tms_feeds.sql'));
        await db.exec(read('supabase/migrations/20271230120000_quickbooks_online.sql'));
        await db.exec(read('supabase/migrations/20271230120000_quickbooks_online.sql'));
        await db.exec(read('supabase/migrations/20271230130000_quickbooks_deposit_kind.sql'));
        await db.exec(read('supabase/migrations/20271230130000_quickbooks_deposit_kind.sql'));
        await db.exec(read('supabase/tests/rls_quickbooks.sql'));
    } finally {
        await db.close();
    }
});

function readNextBuiltCss() {
    const cssDir = path.join(root, '.next/static/css');
    const chunks = readdirSync(cssDir)
        .filter((name) => name.endsWith('.css'))
        .sort()
        .map((name) => readFileSync(path.join(cssDir, name), 'utf8'));
    assert.ok(chunks.length > 0, 'run next build before playwright screenshots');
    return chunks.join('\n');
}

const router = {
    back() {},
    forward() {},
    refresh() {},
    push() {},
    replace() {},
    prefetch() {},
};

function renderMarketplace(node: ReturnType<typeof createElement>, pathname: string, search = '') {
    return renderToStaticMarkup(
        createElement(
            PathnameContext.Provider,
            { value: pathname },
            createElement(
                SearchParamsContext.Provider,
                { value: new URLSearchParams(search) },
                createElement(AppRouterContext.Provider, { value: router as never }, node),
            ),
        ),
    );
}

test('playwright: QuickBooks Overview and Configuration at desktop and mobile', async () => {
    const { chromium } = await import('playwright');
    const artifactDir = '/opt/cursor/artifacts';
    mkdirSync(artifactDir, { recursive: true });
    const css = readNextBuiltCss();
    const connected: TenantIntegrationPublic = {
        id: '00000000-0000-4000-8000-0000000000c1',
        tenantId: '00000000-0000-4000-8000-0000000000b1',
        provider: 'quickbooks',
        status: 'connected',
        externalCompanyId: 'realm-1',
        externalCompanyName: 'Tevu Trucking LLC',
        scopes: ['com.intuit.quickbooks.accounting'],
        tokenExpiresAt: null,
        syncSettings: DEFAULT_MOTIVE_SYNC_SETTINGS,
        lastSyncedAt: '2026-12-29T14:04:00.000Z',
        connectedBy: '00000000-0000-4000-8000-0000000000a1',
        feedStatus: { customers_invoices: 'ok', payments: 'ok', fuel_expenses: 'ok', settlements: 'ok', accounts: 'ok', documents: 'ok' },
    };
    const settings = parseQuickBooksSyncSettings({
        companyPlan: 'QuickBooks Online Plus',
        classTracking: true,
        mappings: {
            linehaulIncome: null,
            fuelSurchargeIncome: null,
            accessorialIncome: null,
            fuelExpense: null,
            repairsExpense: null,
            factoringFees: null,
            undepositedFunds: null,
        },
    });
    const accounts = SANDBOX_CHART_OF_ACCOUNTS;
    const pages = [
        { name: 'quickbooks-overview-1440', width: 1440, height: 900, search: '', connected: false },
        { name: 'quickbooks-overview-390', width: 390, height: 844, search: '', connected: false },
        { name: 'quickbooks-configuration-mapping-1440', width: 1440, height: 1600, search: 'tab=configuration', connected: true },
        { name: 'quickbooks-configuration-mapping-390', width: 390, height: 1400, search: 'tab=configuration', connected: true },
    ] as const;

    const browser = await chromium.launch();
    try {
        for (const shot of pages) {
            const htmlPath = path.join(root, `.tmp/${shot.name}.html`);
            mkdirSync(path.dirname(htmlPath), { recursive: true });
            const html = renderMarketplace(
                createElement(QuickBooksDetail, {
                    connection: shot.connected ? connected : null,
                    canManage: true,
                    quickbooksConfigured: true,
                    settings,
                    accounts,
                    reviews: [],
                    history: shot.connected
                        ? [
                              {
                                  id: 'h1',
                                  occurredAt: '2026-12-29T14:04:00.000Z',
                                  itemLabel: 'Invoice 10490 · Load 10490',
                                  direction: 'to_quickbooks',
                                  result: 'synced',
                                  amountCents: 245000,
                              },
                              {
                                  id: 'h2',
                                  occurredAt: '2026-12-29T14:04:00.000Z',
                                  itemLabel: 'Payment · Invoice 10471',
                                  direction: 'from_quickbooks',
                                  result: 'paid',
                                  amountCents: 198000,
                              },
                              {
                                  id: 'h3',
                                  occurredAt: '2026-12-28T21:15:00.000Z',
                                  itemLabel: 'Fuel purchase · Pilot #4412',
                                  direction: 'to_quickbooks',
                                  result: 'synced',
                                  amountCents: 61240,
                              },
                              {
                                  id: 'h4',
                                  occurredAt: '2026-12-29T14:04:00.000Z',
                                  itemLabel: 'POD · pod-10490.pdf',
                                  direction: 'to_quickbooks',
                                  result: 'synced',
                                  amountCents: null,
                              },
                          ]
                        : [],
                    syncLogsByFeed: {
                        customers_invoices: { feed: 'customers_invoices', status: 'success', recordsUpserted: 23, finishedAt: '2026-12-29T14:04:00.000Z', error: null },
                        payments: { feed: 'payments', status: 'success', recordsUpserted: 1, finishedAt: '2026-12-29T14:04:00.000Z', error: null },
                        fuel_expenses: { feed: 'fuel_expenses', status: 'success', recordsUpserted: 10, finishedAt: '2026-12-29T14:04:00.000Z', error: null },
                        settlements: { feed: 'settlements', status: 'success', recordsUpserted: 2, finishedAt: '2026-12-29T14:04:00.000Z', error: null },
                        accounts: { feed: 'accounts', status: 'success', recordsUpserted: 26, finishedAt: '2026-12-29T14:04:00.000Z', error: null },
                        documents: { feed: 'documents', status: 'success', recordsUpserted: 2, finishedAt: '2026-12-29T14:04:00.000Z', error: null },
                    },
                    syncRunning: false,
                }),
                '/settings/marketplace/quickbooks',
                shot.search,
            );
            writeFileSync(
                htmlPath,
                `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><style>${css}</style></head><body class="bg-[#fafafa] p-6">${html}</body></html>`,
            );
            const page = await browser.newPage({ viewport: { width: shot.width, height: shot.height } });
            await page.goto(`file://${htmlPath}`);
            const text = await page.locator('[data-quickbooks-detail]').innerText();
            assert.match(text, /QuickBooks Online/);
            if (shot.search.includes('configuration')) {
                assert.match(text, /What Tevu sends to \/ receives from QuickBooks/);
                assert.match(text, /Account Mapping/);
                assert.match(text, /Needs Review/);
                assert.match(text, /Sync History/);
                assert.match(text, /Synced/);
                assert.doesNotMatch(text, /Syncing/);
                assert.doesNotMatch(text, /Last synced: Never/);
                assert.match(text, /Design income · Income/);
                assert.match(text, /Automobile:Fuel · Expense/);
                assert.match(text, /Undeposited Funds · Other Current Asset/);
                assert.match(text, /Maintenance and Repair · Expense/);
                assert.match(text, /Bank Charges · Expense/);
                assert.match(text, /POD · pod-10490.pdf/);
                const mapping = await page.locator('select.form-select').evaluateAll((nodes) =>
                    nodes.map((node) => {
                        const select = node as HTMLSelectElement;
                        return select.options[select.selectedIndex]?.text ?? '';
                    }),
                );
                const accountPicks = mapping.filter((label) => label.includes(' · '));
                assert.equal(accountPicks.length, 7);
                assert.ok(accountPicks.some((label) => label === 'Automobile:Fuel · Expense' || label === 'Fuel · Expense'));
                assert.ok(accountPicks.some((label) => label.startsWith('Undeposited Funds · Other Current Asset')));
                assert.equal(accountPicks.filter((label) => label.endsWith(' · Expense') && /income/i.test(label)).length, 0);
                assert.equal(accountPicks.slice(0, 3).every((label) => label.endsWith(' · Income') || label.endsWith(' · Other Income')), true);
            } else {
                assert.match(text, /What syncs/);
                assert.match(text, /Connect with QuickBooks/);
                assert.match(text, /not affiliated with or endorsed by Intuit/);
            }
            await page.screenshot({ path: path.join(artifactDir, `${shot.name}.png`), fullPage: true });
            await page.close();
        }
    } finally {
        await browser.close();
    }
});
