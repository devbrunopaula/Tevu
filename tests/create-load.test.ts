import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { isOnBillingBoard } from '../lib/loads/billing';
import {
    contactEmailError,
    contactPhoneError,
    createLoadSummary,
    emptyCreateLoadForm,
    estimatedCreateLoadRpm,
    formFromPayload,
    formatCreateLoadPhone,
    formatMilesInput,
    formatRateInput,
    formatStopDate,
    formatWeightDisplay,
    intermediateStops,
    relativeSavedLabel,
    isCreateLoadDraftStatus,
    newCreateLoadStop,
    parseStopPlace,
    trailerBadgeLabel,
    validateCreateLoadPublish,
} from '../lib/loads/create-form';
import type { DispatchLoad } from '../lib/loads/dispatch';

const root = process.cwd();

function read(relativePath: string): string {
    return readFileSync(path.join(root, relativePath), 'utf8');
}

function readSql(relativePath: string): string {
    return readFileSync(path.join(root, relativePath), 'utf8');
}

function load(patch: Partial<DispatchLoad> & Pick<DispatchLoad, 'id'>): DispatchLoad {
    return {
        loadNumber: patch.id,
        status: 'delivered',
        agentCode: null,
        driverName: null,
        dispatchStatus: 'not_sent',
        originCity: null,
        originState: null,
        destinationCity: null,
        destinationState: null,
        pickupDate: null,
        deliveryDate: '2026-12-10',
        pickupAt: null,
        deliveryAt: null,
        loadedMiles: 860,
        linehaulCents: 213500,
        fscCents: null,
        accessorialsCents: null,
        bcoSharePercent: null,
        bcoGrossCents: 213500,
        rpm: 2.48,
        brokerOrAgent: null,
        referenceNumber: null,
        poNumber: null,
        truckNumber: null,
        trailerNumber: null,
        customerName: null,
        stopCount: null,
        stops: [],
        hasPod: false,
        rateConfirmationId: null,
        documents: [],
        createdAt: null,
        updatedAt: null,
        ...patch,
    };
}

test('create load customer validators and US phone formatter', () => {
    assert.equal(formatCreateLoadPhone('3055550148'), '(305) 555-0148');
    assert.equal(contactPhoneError(''), 'Enter a contact phone number.');
    assert.equal(contactPhoneError('305-555-014'), 'Enter a 10-digit US phone number.');
    assert.equal(contactPhoneError('(305) 555-0148'), null);
    assert.equal(contactEmailError('not-an-email'), 'Enter a valid email address.');
    assert.equal(contactEmailError('dispatch@hemagency.com'), null);
});

test('create load publish requires customer fields, pickup, and numeric miles', () => {
    const errors = validateCreateLoadPublish(emptyCreateLoadForm());
    assert.equal(errors.agencyName, 'Enter an agency or customer name.');
    assert.equal(errors.contactName, 'Enter a contact name.');
    assert.equal(errors.contactPhone, 'Enter a contact phone number.');
    assert.equal(errors.contactEmail, 'Enter a contact email.');
    assert.equal(errors.loadNumber, 'Enter a freight bill number.');
    assert.equal(errors.stops, 'Add a pickup location.');
});

test('create load formatters match Figma field suffixes', () => {
    assert.equal(formatMilesInput('860'), '860 mi');
    assert.equal(formatMilesInput('860 mi'), '860 mi');
    assert.equal(formatRateInput('2135'), '$2,135.00');
    assert.equal(formatRateInput('$2,135.00'), '$2,135.00');
    assert.equal(formatWeightDisplay('38400'), '38,400 lb');
    assert.equal(formatStopDate('2026-12-23'), 'Dec 23, 2026');
});

test('deadhead miles show in summary while Est RPM uses dispatch miles only', () => {
    const form = emptyCreateLoadForm();
    form.agencyName = 'HEM Agency';
    form.contactName = 'Maria Lopez';
    form.contactPhone = '(305) 555-0148';
    form.contactEmail = 'dispatch@hemagency.com';
    form.loadNumber = '7602152';
    form.dispatchMiles = '860';
    form.deadheadMiles = '45';
    form.rateDollars = '2135';
    form.equipmentType = 'Dry Van';
    form.hazmat = true;
    const pickup = newCreateLoadStop('pickup');
    pickup.city = 'Sweetwater';
    pickup.state = 'FL';
    pickup.address = '1200 NW 12th Ave, Sweetwater, FL 33172';
    form.stops = [pickup];
    const summary = createLoadSummary(form);
    assert.equal(summary.dispatchMiles, '860 mi');
    assert.equal(summary.deadheadMiles, '45 mi');
    assert.equal(summary.rpm, '$2.48 / mi');
    assert.equal(estimatedCreateLoadRpm(213500, 860, 45), 2.48);
    assert.equal(estimatedCreateLoadRpm(213500, 860, null), 2.48);
    assert.equal(relativeSavedLabel(new Date().toISOString()), 'Draft saved · just now');
});

test('trailer badge and stop address parsing', () => {
    assert.equal(trailerBadgeLabel('TRL-8421'), 'Trailer #8421');
    assert.equal(trailerBadgeLabel('8421'), 'Trailer #8421');
    const stop = newCreateLoadStop('drop');
    stop.address = '450 W South St, Orlando, FL 32805';
    const place = parseStopPlace(stop);
    assert.equal(place.city, 'Orlando');
    assert.equal(place.state, 'FL');
    assert.equal(place.zip, '32805');
    const form = emptyCreateLoadForm();
    const pickup = newCreateLoadStop('pickup');
    pickup.endpoint = true;
    pickup.city = 'Sweetwater';
    pickup.state = 'FL';
    const extra = newCreateLoadStop('drop');
    extra.endpoint = false;
    extra.city = 'Orlando';
    extra.state = 'FL';
    extra.loadType = 'drop_hook';
    extra.trailerNumber = 'TRL-8421';
    form.stops = [pickup, extra];
    assert.equal(intermediateStops(form).length, 1);
    assert.equal(createLoadSummary(form).route, 'Sweetwater, FL → Delivery not set');
    assert.equal(createLoadSummary(form).stopCountLabel, '1 saved stop');
    assert.equal(trailerBadgeLabel(extra.trailerNumber), 'Trailer #8421');
});

test('create form payload round-trips hazmat and deadhead', () => {
    const form = emptyCreateLoadForm();
    form.hazmat = true;
    form.deadheadMiles = '45';
    form.agencyName = 'HEM Agency';
    const restored = formFromPayload({ source: 'manual', createForm: form });
    assert.equal(restored.hazmat, true);
    assert.equal(restored.deadheadMiles, '45 mi');
    assert.equal(restored.agencyName, 'HEM Agency');
});

test('draft loads stay off billing KPIs', () => {
    assert.equal(isOnBillingBoard(load({ id: 'draft', status: 'draft', paymentDue: '2026-12-31' })), false);
    assert.equal(isOnBillingBoard(load({ id: 'delivered', status: 'delivered' })), true);
    assert.equal(isCreateLoadDraftStatus('draft'), true);
    assert.equal(isCreateLoadDraftStatus('booked'), false);
});

test('create load page matches Figma copy and Vristo loaders', () => {
    const page = read('app/(defaults)/loads/create/page.tsx');
    const loading = read('app/(defaults)/loads/create/loading.tsx');
    const form = read('components/loads/create-load-form.tsx');
    const modal = read('components/loads/create-load-stops-modal.tsx');
    const actions = read('app/(defaults)/loads/actions.ts');
    const queries = read('lib/loads/queries.ts');
    const migration = read('supabase/migrations/20271222120000_loads_create_drafts_hazmat_deadhead.sql');

    assert.match(page, /requireAccess\('\/loads\/create'\)/);
    assert.match(loading, /TevuLoader/);
    assert.match(loading, /Loading create load/);
    assert.doesNotMatch(loading, />Loading\.\.\.</);
    assert.match(form, /Customer Information/);
    assert.match(form, /Agency Name/);
    assert.match(form, /Contact Name/);
    assert.match(form, /Contact Phone/);
    assert.match(form, /Contact Email/);
    assert.match(form, /Hazardous Material \(Hazmat\)/);
    assert.match(form, />HAZMAT</);
    assert.match(form, /Deadhead Miles/);
    assert.match(form, /AccountFormField/);
    assert.match(form, /TevuLoader/);
    assert.match(form, /Trailer #/);
    assert.match(form, /formatMilesInput/);
    assert.match(form, /whitespace-nowrap/);
    assert.match(form, /grid min-w-0 grid-cols-2/);
    assert.match(form, /flex flex-wrap items-center gap-1.5/);
    assert.match(form, /lg:flex-row lg:items-center lg:gap-2/);
    assert.match(form, /hidden shrink-0 text-\[13px\] font-semibold text-primary lg:inline/);
    assert.match(form, /mt-2 text-\[12px\] font-semibold text-primary lg:hidden/);
    assert.match(form, /break-words/);
    assert.doesNotMatch(form, /flex-nowrap/);
    assert.doesNotMatch(form, /truncate whitespace-nowrap text-xs text-white-dark/);
    assert.match(form, /rounded-full bg-primary-light/);
    assert.match(form, /data-create-load-save-status/);
    assert.match(form, /initialDraftId \? 'saved'/);
    assert.doesNotMatch(form, /rounded-full border border-primary/);
    assert.match(modal, />Stops</);
    assert.match(modal, /CreateLoadDateField/);
    assert.doesNotMatch(read('components/loads/create-load-date-field.tsx'), /IconCalendar/);
    assert.match(modal, /Drop & Hook/);
    assert.match(modal, /Trailer #/);
    assert.match(modal, /Delivery # \(Appointment\)/);
    assert.match(actions, /eq\('status', CREATE_LOAD_DRAFT_STATUS\)/);
    assert.match(queries, /neq\('status', 'draft'\)/);
    assert.match(queries, /eq\('status', 'draft'\)/);
    assert.match(migration, /hazmat boolean/);
    assert.match(migration, /deadhead_miles numeric\(10, 2\)/);
    assert.match(migration, /'draft', 'booked'/);
    assert.match(migration, /FORCE ROW LEVEL SECURITY/);
    assert.match(migration, /loads_tenant_status_idx/);
    for (const source of [form, modal, page, loading]) {
        assert.doesNotMatch(source, /tenant_id|ROW LEVEL|Supabase|Landstar/i);
    }
});

test('drafts stay out of inbound freight-bill matches and settlement lookup', () => {
    const store = read('lib/mailgun/store.ts');
    const actions = read('app/(defaults)/loads/actions.ts');
    assert.match(store, /findLatestLoadByFreightBill[\s\S]+neq\('status', 'draft'\)/);
    assert.match(actions, /importLoadSettlement[\s\S]+neq\('status', CREATE_LOAD_DRAFT_STATUS\)/);
});

test('New Load opens create, not import', () => {
    assert.match(read('components/loads/loads-page-actions.tsx'), /href="\/loads\/create"/);
    assert.match(read('components/layouts/header-quick-add.tsx'), /href: '\/loads\/create'/);
    assert.match(read('components/loads/loads-toolbar.tsx'), /href="\/loads\/create"/);
    assert.match(read('app/(defaults)/loads/page.tsx'), /savedDraftCount=\{drafts\.loads\.length\}/);
    assert.match(read('components/loads/dispatch-board.tsx'), /savedDraftCount/);
});

test('create load drafts migration is idempotent and keeps tenant RLS forced', async () => {
    const db = new PGlite({ extensions: { pgcrypto } });
    try {
        await db.exec(readSql('supabase/tests/bootstrap_auth_stub.sql'));
        await db.exec(readSql('supabase/migrations/20261217183000_create_tenants.sql'));
        await db.exec(readSql('supabase/migrations/20261218043000_create_user_access.sql'));
        await db.exec(readSql('supabase/migrations/20261218060000_create_loads_and_documents.sql'));
        await db.exec(readSql('supabase/migrations/20261218103000_dispatch_load_fields.sql'));
        await db.exec(readSql('supabase/migrations/20271221120000_load_detail_timestamps.sql'));
        await db.exec(readSql('supabase/migrations/20271222120000_loads_create_drafts_hazmat_deadhead.sql'));
        await db.exec(readSql('supabase/migrations/20271222120000_loads_create_drafts_hazmat_deadhead.sql'));

        const columns = await db.query<{ n: number }>(
            `SELECT count(*)::int AS n
             FROM information_schema.columns
             WHERE table_schema = 'public'
               AND table_name = 'loads'
               AND column_name IN ('hazmat', 'deadhead_miles')`,
        );
        const forced = await db.query<{ n: number }>(
            `SELECT count(*)::int AS n
             FROM pg_catalog.pg_class AS relation
             JOIN pg_catalog.pg_namespace AS namespace ON namespace.oid = relation.relnamespace
             WHERE namespace.nspname = 'public'
               AND relation.relname = 'loads'
               AND relation.relrowsecurity
               AND relation.relforcerowsecurity`,
        );
        const status = await db.query<{ def: string }>(
            `SELECT pg_catalog.pg_get_constraintdef(c.oid) AS def
             FROM pg_catalog.pg_constraint AS c
             JOIN pg_catalog.pg_class AS t ON t.oid = c.conrelid
             JOIN pg_catalog.pg_namespace AS n ON n.oid = t.relnamespace
             WHERE n.nspname = 'public' AND t.relname = 'loads' AND c.conname = 'loads_status_check'`,
        );
        assert.equal(columns.rows[0]?.n, 2);
        assert.equal(forced.rows[0]?.n, 1);
        assert.match(status.rows[0]?.def ?? '', /draft/);
        assert.match(status.rows[0]?.def ?? '', /booked/);
    } finally {
        await db.close();
    }
});
