import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LOVES_RECEIPT_TEXT, LOVES_RECEIPT_WITHOUT_TICKET_TEXT, PILOT_FLYING_J_RECEIPT_TEXT, TA_PETRO_RECEIPT_TEXT } from '../lib/fuel/receipt-fixtures';
import { isFuelReceiptStoragePath } from '../lib/fuel/receipt-storage';
import { postInbound } from '../lib/mailgun/handlers';
import { withInboundNotificationGuard } from '../lib/mailgun/notifications';
import { formatInboundEmailAddress } from '../lib/mailgun/recipient';
import { signMailgunWebhook } from '../lib/mailgun/signature';
import type { FuelPurchaseDuplicateQuery, FuelPurchaseInsertRow, InboundEmailEventRow, InboundMailgunStore, TenantInboundAddressRow } from '../lib/mailgun/store';
import type { NotificationDraft } from '../lib/notifications/billing-copy';
import { SAMPLE_RATE_CONFIRMATION_TEXT } from '../lib/ratecon-sample';

const tenantA = '00000000-0000-4000-8000-0000000000b1';
const tenantB = '00000000-0000-4000-8000-0000000000b2';
const ownerA = '00000000-0000-4000-8000-0000000000a1';
const dispatcherA = '00000000-0000-4000-8000-0000000000a3';
const driverA = '00000000-0000-4000-8000-0000000000a2';
const tokenA = 'varius-7k3m';
const tokenB = 'bravo-8m2n';

const FUEL_COLUMNS = [
    'auth_code',
    'carrier_discount_price_per_gallon',
    'discount_cents',
    'fuel_type',
    'gallons',
    'invoice_number',
    'jurisdiction',
    'odometer',
    'payment_method',
    'pump_price_per_gallon',
    'purchased_at',
    'receipt_number',
    'receipt_storage_path',
    'station_address',
    'station_city',
    'tenant_id',
    'total_cents',
    'vehicle_external_id',
    'vendor',
];

type FuelRow = FuelPurchaseInsertRow & { id: string };

type MemoryState = {
    events: InboundEmailEventRow[];
    addresses: TenantInboundAddressRow[];
    loads: Array<{ tenantId: string }>;
    fuelRows: FuelRow[];
    members: Array<{ tenantId: string; userId: string; role: string }>;
    notifications: NotificationDraft[];
    storage: Map<string, Uint8Array>;
    uploads: Array<{ bucket: string; path: string; contentType: string }>;
    removeCalls: number;
    insertLoadCalls: number;
    skipFuelPrecheck: boolean;
    failUpload: boolean;
};

function signedFields(overrides: Record<string, string> = {}) {
    const timestamp = String(Math.floor(Date.now() / 1000));
    const token = overrides.token ?? `sig-${crypto.randomUUID().replace(/-/g, '')}`;
    const signature = signMailgunWebhook({ timestamp, token, signingKey: 'test-mailgun-signing-key' });
    return { timestamp, token, signature, ...overrides };
}

function emptyState(partial: Partial<MemoryState> = {}): MemoryState {
    return {
        events: [],
        addresses: [
            { tenant_id: tenantA, token: tokenA, purpose: 'rate_confirmations', active: true },
            { tenant_id: tenantB, token: tokenB, purpose: 'rate_confirmations', active: true },
        ],
        loads: [],
        fuelRows: [],
        members: [
            { tenantId: tenantA, userId: ownerA, role: 'tenant_owner' },
            { tenantId: tenantA, userId: dispatcherA, role: 'dispatcher' },
            { tenantId: tenantA, userId: driverA, role: 'driver' },
            { tenantId: tenantB, userId: ownerA, role: 'tenant_owner' },
        ],
        notifications: [],
        storage: new Map(),
        uploads: [],
        removeCalls: 0,
        insertLoadCalls: 0,
        skipFuelPrecheck: false,
        failUpload: false,
        ...partial,
    };
}

function sameUtcDay(left: string, right: string) {
    return left.slice(0, 10) === right.slice(0, 10);
}

function findFuelDuplicate(rows: FuelRow[], query: FuelPurchaseDuplicateQuery): string | null {
    const match = rows.find((row) => {
        if (row.tenant_id !== query.tenantId || row.fuel_type !== query.fuelType) {
            return false;
        }
        if (query.receiptNumber) {
            return row.receipt_number === query.receiptNumber;
        }
        if (query.authCode) {
            return row.auth_code === query.authCode && sameUtcDay(row.purchased_at, query.purchasedAt);
        }
        return false;
    });
    return match?.id ?? null;
}

function memoryStore(state: MemoryState): InboundMailgunStore {
    return {
        async findEventBySignatureToken(token) {
            return state.events.find((event) => event.mailgun_signature_token === token) ?? null;
        },
        async insertEvent(row) {
            const inserted = { id: crypto.randomUUID(), ...row };
            state.events.push(inserted);
            return inserted;
        },
        async findActiveTenantByToken(token) {
            return state.addresses.find((address) => address.token === token && address.active && address.purpose === 'rate_confirmations') ?? null;
        },
        async findLoadIdByPdfHash() {
            return null;
        },
        async findLatestLoadByFreightBill() {
            return null;
        },
        async insertLoad(input) {
            state.insertLoadCalls += 1;
            state.loads.push({ tenantId: input.tenantId });
            return crypto.randomUUID();
        },
        async updateLoadFinancials() {},
        async attachLoadDocument() {},
        async listNotifyMembers(tenantId) {
            return state.members.filter((member) => member.tenantId === tenantId).map((member) => ({ userId: member.userId, role: member.role }));
        },
        async findDuplicateFuelPurchase(query) {
            if (state.skipFuelPrecheck) {
                return null;
            }
            return findFuelDuplicate(state.fuelRows, query);
        },
        async insertFuelPurchase(row) {
            const existing = findFuelDuplicate(state.fuelRows, {
                tenantId: row.tenant_id,
                fuelType: row.fuel_type,
                receiptNumber: row.receipt_number,
                authCode: row.receipt_number ? null : row.auth_code,
                purchasedAt: row.purchased_at,
            });
            if (existing) {
                return { duplicate: true };
            }
            const id = crypto.randomUUID();
            state.fuelRows.push({ id, ...row });
            return { id };
        },
    };
}

function memoryService(state: MemoryState) {
    return {
        storage: {
            from(bucket: string) {
                return {
                    async upload(storagePath: string, bytes: Uint8Array, options?: { contentType?: string }) {
                        state.uploads.push({ bucket, path: storagePath, contentType: options?.contentType ?? '' });
                        if (state.failUpload) {
                            return { data: null, error: { message: 'upload failed' } };
                        }
                        state.storage.set(storagePath, bytes);
                        return { data: { path: storagePath }, error: null };
                    },
                    async remove(paths: string[]) {
                        state.removeCalls += 1;
                        for (const storagePath of paths) {
                            state.storage.delete(storagePath);
                        }
                        return { data: null, error: null };
                    },
                    getPublicUrl() {
                        throw new Error('public fuel receipt urls are not allowed');
                    },
                };
            },
        },
    };
}

function deps(state: MemoryState, extractText: (bytes: Uint8Array) => Promise<string>, extra: { extractOcr?: (input: { bytes: Uint8Array }) => Promise<string>; ocrConfigured?: boolean } = {}) {
    return {
        signingKey: 'test-mailgun-signing-key',
        getStore: () => memoryStore(state),
        getServiceClient: () => memoryService(state) as never,
        getNotifications: () => ({
            async insert(draft: NotificationDraft) {
                state.notifications.push(draft);
            },
        }),
        extractText,
        extractOcr: extra.extractOcr,
        ocrConfigured: extra.ocrConfigured ?? false,
    };
}

async function buildRequest(fields: Record<string, string | File>) {
    const body = new FormData();
    for (const [key, value] of Object.entries(fields)) {
        body.set(key, value);
    }
    return new Request('https://dev.tevu.app/api/mailgun/inbound', { method: 'POST', body });
}

function pdfFile(name: string, tail: number[]) {
    return new File([new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, ...tail])], name, { type: 'application/pdf' });
}

function jpegFile(name = 'receipt.jpg') {
    return new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00])], name, { type: 'image/jpeg' });
}

test('a fuel receipt PDF creates one row per product and does not create a load', async () => {
    const state = emptyState();
    const response = await postInbound(
        await buildRequest({
            ...signedFields(),
            recipient: formatInboundEmailAddress(tokenA),
            sender: 'receipts@example.com',
            subject: 'Fwd: fuel receipt',
            'attachment-1': pdfFile('2457029963.pdf', [0x11, 0x22, 0x33]),
        }),
        deps(state, async () => TA_PETRO_RECEIPT_TEXT),
    );

    assert.equal(response.status, 200);
    const body = (await response.json()) as { ok: boolean; status: string; fuel_purchase_ids?: string[]; ocr_status?: string };
    assert.equal(body.ok, true);
    assert.equal(body.status, 'processed');
    assert.equal(body.ocr_status, 'not_needed');
    assert.equal(body.fuel_purchase_ids?.length, 2);
    assert.equal(state.insertLoadCalls, 0);
    assert.equal(state.loads.length, 0);
    assert.equal(state.fuelRows.length, 2);
    assert.deepEqual(Object.keys(state.fuelRows[0] ?? {}).filter((key) => key !== 'id').sort(), FUEL_COLUMNS);
    assert.equal(state.fuelRows.every((row) => row.tenant_id === tenantA), true);
    assert.equal(state.fuelRows.every((row) => row.receipt_number === '99075609'), true);
    assert.equal(new Set(state.fuelRows.map((row) => row.receipt_storage_path)).size, 1);
    const storagePath = state.fuelRows[0]?.receipt_storage_path ?? '';
    assert.equal(isFuelReceiptStoragePath(tenantA, storagePath), true);
    assert.equal(isFuelReceiptStoragePath(tenantB, storagePath), false);
    assert.equal(state.uploads[0]?.bucket, 'fuel-receipts');
    assert.equal(state.uploads[0]?.contentType, 'application/pdf');
    assert.deepEqual(
        state.fuelRows.map((row) => row.fuel_type).sort(),
        ['def', 'diesel'],
    );
    const diesel = state.fuelRows.find((row) => row.fuel_type === 'diesel');
    const def = state.fuelRows.find((row) => row.fuel_type === 'def');
    assert.equal(diesel?.gallons.toFixed(3), '91.657');
    assert.equal(diesel?.total_cents, 41236);
    assert.equal(diesel?.pump_price_per_gallon?.toFixed(3), '4.499');
    assert.equal(diesel?.vendor, 'TA Truck Stop');
    assert.equal(diesel?.jurisdiction, 'TX');
    assert.equal(diesel?.station_city, 'Amarillo');
    assert.equal(diesel?.vehicle_external_id, '581906');
    assert.equal(diesel?.payment_method, 'COMDATA');
    assert.equal(diesel?.carrier_discount_price_per_gallon, null);
    assert.equal(def?.total_cents, 5463);
    assert.equal(state.notifications.length, 2);
    assert.deepEqual(state.notifications.map((notice) => notice.userId).sort(), [dispatcherA, ownerA].sort());
    assert.equal(state.notifications.every((notice) => notice.href === '/fuel'), true);
    assert.match(state.notifications[0]?.body ?? '', /99075609/);
    assert.doesNotMatch(state.notifications.map((notice) => `${notice.title} ${notice.body}`).join('\n'), /Landstar/i);
    assert.equal(state.events[0]?.status, 'processed');
    assert.equal(state.events[0]?.load_id, null);
});

test('Pilot and Love\'s receipt PDFs map the chain-specific fields', async () => {
    const pilot = emptyState();
    const pilotResponse = await postInbound(
        await buildRequest({
            ...signedFields(),
            recipient: formatInboundEmailAddress(tokenA),
            'attachment-1': pdfFile('2457029963.pdf', [0x44, 0x55]),
        }),
        deps(pilot, async () => PILOT_FLYING_J_RECEIPT_TEXT),
    );
    assert.equal(pilotResponse.status, 200);
    assert.equal(((await pilotResponse.json()) as { status: string }).status, 'processed');
    assert.equal(pilot.fuelRows.length, 1);
    assert.equal(pilot.fuelRows[0]?.vendor, 'Pilot Flying J');
    assert.equal(pilot.fuelRows[0]?.vehicle_external_id, null);
    assert.equal(pilot.fuelRows[0]?.pump_price_per_gallon?.toFixed(3), '5.139');
    assert.equal(pilot.fuelRows[0]?.gallons.toFixed(3), '51.463');
    assert.equal(pilot.fuelRows[0]?.total_cents, 26447);
    assert.equal(pilot.fuelRows[0]?.payment_method, 'COMDA');
    assert.equal(pilot.fuelRows[0]?.jurisdiction, 'TX');
    assert.equal(pilot.insertLoadCalls, 0);

    const loves = emptyState();
    const lovesResponse = await postInbound(
        await buildRequest({
            ...signedFields(),
            recipient: formatInboundEmailAddress(tokenA),
            'attachment-1': pdfFile('loves.png.pdf', [0x66, 0x77]),
        }),
        deps(loves, async () => LOVES_RECEIPT_TEXT),
    );
    assert.equal((await lovesResponse.json() as { status: string }).status, 'processed');
    assert.equal(loves.fuelRows[0]?.vendor, "Love's");
    assert.equal(loves.fuelRows[0]?.receipt_number, '99740573');
    assert.equal(loves.fuelRows[0]?.invoice_number, '89133');
    assert.equal(loves.fuelRows[0]?.auth_code, '327183');
    assert.equal(loves.fuelRows[0]?.payment_method, 'TCH Fleet');
    assert.equal(loves.fuelRows[0]?.jurisdiction, 'SC');
    assert.equal(loves.fuelRows[0]?.station_city, 'Orangeburg');
    assert.equal(loves.fuelRows[0]?.gallons.toFixed(3), '18.356');
    assert.equal(loves.fuelRows[0]?.total_cents, 10369);
    assert.equal(loves.fuelRows[0]?.fuel_type, 'diesel');
});

test('an image receipt uses OCR when injected and email body when OCR is not configured', async () => {
    const ocrState = emptyState();
    const ocrResponse = await postInbound(
        await buildRequest({
            ...signedFields(),
            recipient: formatInboundEmailAddress(tokenA),
            'attachment-1': jpegFile(),
        }),
        deps(ocrState, async () => {
            throw new Error('PDF text extractor must not run for an image');
        }, {
            extractOcr: async () => TA_PETRO_RECEIPT_TEXT,
            ocrConfigured: true,
        }),
    );
    const ocrBody = (await ocrResponse.json()) as { status: string; ocr_status?: string };
    assert.equal(ocrBody.status, 'processed');
    assert.equal(ocrBody.ocr_status, 'used');
    assert.equal(ocrState.fuelRows.length, 2);
    assert.equal(ocrState.uploads[0]?.contentType, 'image/jpeg');
    assert.equal(ocrState.uploads[0]?.bucket, 'fuel-receipts');

    const bodyState = emptyState();
    const bodyResponse = await postInbound(
        await buildRequest({
            ...signedFields(),
            recipient: formatInboundEmailAddress(tokenA),
            'body-plain': PILOT_FLYING_J_RECEIPT_TEXT,
            'attachment-1': jpegFile('pilot.jpg'),
        }),
        deps(bodyState, async () => '', { ocrConfigured: false }),
    );
    const bodyJson = (await bodyResponse.json()) as { status: string; ocr_status?: string };
    assert.equal(bodyJson.status, 'processed');
    assert.equal(bodyJson.ocr_status, 'unavailable');
    assert.equal(bodyState.fuelRows[0]?.vendor, 'Pilot Flying J');
    assert.equal(bodyState.fuelRows[0]?.vehicle_external_id, null);

    const missing = emptyState();
    const missingResponse = await postInbound(
        await buildRequest({
            ...signedFields(),
            recipient: formatInboundEmailAddress(tokenA),
            'attachment-1': jpegFile('blank.jpg'),
        }),
        deps(missing, async () => '', { ocrConfigured: false }),
    );
    assert.equal(missingResponse.status, 200);
    const missingBody = (await missingResponse.json()) as { status: string; ocr_status?: string };
    assert.equal(missingBody.status, 'failed');
    assert.equal(missingBody.ocr_status, 'unavailable');
    assert.match(missing.events[0]?.error_message ?? '', /OCR is not configured/);
    assert.equal(missing.fuelRows.length, 0);
    assert.equal(missing.storage.size, 0);
});

test('re-forwarded receipts are ignored by receipt number and by auth code without a 500', async () => {
    const state = emptyState();
    const first = await postInbound(
        await buildRequest({
            ...signedFields(),
            recipient: formatInboundEmailAddress(tokenA),
            'attachment-1': pdfFile('2457029963.pdf', [0x01]),
        }),
        deps(state, async () => TA_PETRO_RECEIPT_TEXT),
    );
    assert.equal(((await first.json()) as { status: string }).status, 'processed');

    const second = await postInbound(
        await buildRequest({
            ...signedFields(),
            recipient: formatInboundEmailAddress(tokenA),
            'attachment-1': pdfFile('2457029963.pdf', [0x02]),
        }),
        deps(state, async () => TA_PETRO_RECEIPT_TEXT),
    );
    assert.equal(second.status, 200);
    assert.equal(((await second.json()) as { status: string }).status, 'ignored_duplicate');
    assert.equal(state.fuelRows.length, 2);
    assert.equal(state.uploads.length, 1);
    assert.equal(state.events.at(-1)?.status, 'ignored_duplicate');

    const authState = emptyState();
    const authFirst = await postInbound(
        await buildRequest({
            ...signedFields(),
            recipient: formatInboundEmailAddress(tokenA),
            'attachment-1': pdfFile('ticketless.pdf', [0x03]),
        }),
        deps(authState, async () => LOVES_RECEIPT_WITHOUT_TICKET_TEXT),
    );
    assert.equal(((await authFirst.json()) as { status: string }).status, 'processed');
    assert.equal(authState.fuelRows[0]?.receipt_number, null);
    assert.equal(authState.fuelRows[0]?.auth_code, '327183');

    const authSecond = await postInbound(
        await buildRequest({
            ...signedFields(),
            recipient: formatInboundEmailAddress(tokenA),
            'attachment-1': pdfFile('ticketless-again.pdf', [0x04]),
        }),
        deps(authState, async () => LOVES_RECEIPT_WITHOUT_TICKET_TEXT),
    );
    assert.equal(authSecond.status, 200);
    assert.equal(((await authSecond.json()) as { status: string }).status, 'ignored_duplicate');
    assert.equal(authState.fuelRows.length, 1);

    const otherProduct = LOVES_RECEIPT_WITHOUT_TICKET_TEXT.replace('TRKDS', 'DEF');
    const defResponse = await postInbound(
        await buildRequest({
            ...signedFields(),
            recipient: formatInboundEmailAddress(tokenA),
            'attachment-1': pdfFile('ticketless-def.pdf', [0x05]),
        }),
        deps(authState, async () => otherProduct),
    );
    assert.equal(((await defResponse.json()) as { status: string }).status, 'processed');
    assert.equal(authState.fuelRows.filter((row) => row.tenant_id === tenantA).length, 2);
    assert.deepEqual(authState.fuelRows.map((row) => row.fuel_type).sort(), ['def', 'diesel']);
});

test('insert-time duplicate conflicts are ignored instead of failing the webhook', async () => {
    const state = emptyState({ skipFuelPrecheck: true });
    const first = await postInbound(
        await buildRequest({
            ...signedFields(),
            recipient: formatInboundEmailAddress(tokenA),
            'attachment-1': pdfFile('race.pdf', [0x08]),
        }),
        deps(state, async () => LOVES_RECEIPT_TEXT),
    );
    assert.equal(((await first.json()) as { status: string }).status, 'processed');
    const second = await postInbound(
        await buildRequest({
            ...signedFields(),
            recipient: formatInboundEmailAddress(tokenA),
            'attachment-1': pdfFile('race-2.pdf', [0x09]),
        }),
        deps(state, async () => LOVES_RECEIPT_TEXT),
    );
    assert.equal(second.status, 200);
    assert.equal(((await second.json()) as { status: string }).status, 'ignored_duplicate');
    assert.equal(state.fuelRows.length, 1);
    assert.equal(state.storage.size, 1);
    assert.ok(state.removeCalls >= 1);
});

test('fuel receipt imports stay inside the recipient tenant', async () => {
    const state = emptyState();
    const tenantAResponse = await postInbound(
        await buildRequest({
            ...signedFields(),
            recipient: formatInboundEmailAddress(tokenA),
            'attachment-1': pdfFile('a.pdf', [0x21]),
        }),
        deps(state, async () => TA_PETRO_RECEIPT_TEXT),
    );
    assert.equal(((await tenantAResponse.json()) as { status: string }).status, 'processed');

    const tenantBResponse = await postInbound(
        await buildRequest({
            ...signedFields(),
            recipient: formatInboundEmailAddress(tokenB),
            'attachment-1': pdfFile('b.pdf', [0x22]),
        }),
        deps(state, async () => TA_PETRO_RECEIPT_TEXT),
    );
    const tenantBBody = (await tenantBResponse.json()) as { status: string };
    assert.equal(tenantBBody.status, 'processed');
    assert.equal(state.fuelRows.filter((row) => row.tenant_id === tenantA).length, 2);
    assert.equal(state.fuelRows.filter((row) => row.tenant_id === tenantB).length, 2);
    assert.equal(state.notifications.filter((notice) => notice.tenantId === tenantB).every((notice) => notice.userId === ownerA), true);

    const repeatA = await postInbound(
        await buildRequest({
            ...signedFields(),
            recipient: formatInboundEmailAddress(tokenA),
            'attachment-1': pdfFile('a2.pdf', [0x23]),
        }),
        deps(state, async () => TA_PETRO_RECEIPT_TEXT),
    );
    assert.equal(((await repeatA.json()) as { status: string }).status, 'ignored_duplicate');
    assert.equal(state.fuelRows.filter((row) => row.tenant_id === tenantA).length, 2);
});

test('a rate confirmation PDF still creates a load when a fuel image is also attached', async () => {
    const state = emptyState();
    let ocrCalls = 0;
    const response = await postInbound(
        await buildRequest({
            ...signedFields(),
            recipient: formatInboundEmailAddress(tokenA),
            subject: 'Rate confirmation',
            'attachment-1': jpegFile(),
            'attachment-2': pdfFile('northwind-rate.pdf', [0x31, 0x32]),
        }),
        deps(state, async () => SAMPLE_RATE_CONFIRMATION_TEXT, {
            extractOcr: async () => {
                ocrCalls += 1;
                return TA_PETRO_RECEIPT_TEXT;
            },
        }),
    );
    const body = (await response.json()) as { status: string; loadId?: string };
    assert.equal(body.status, 'processed');
    assert.ok(body.loadId);
    assert.equal(state.insertLoadCalls, 1);
    assert.equal(state.fuelRows.length, 0);
    assert.equal(ocrCalls, 0);
    assert.equal(state.uploads.every((upload) => upload.bucket === 'load-documents'), true);
});

test('a failed fuel notification does not roll back the saved receipt', async () => {
    const state = emptyState();
    const response = await postInbound(
        await buildRequest({
            ...signedFields(),
            recipient: formatInboundEmailAddress(tokenA),
            'attachment-1': pdfFile('saved.pdf', [0x41]),
        }),
        {
            ...deps(state, async () => LOVES_RECEIPT_TEXT),
            getNotifications: () =>
                withInboundNotificationGuard({
                    async insert() {
                        throw new Error('notification down');
                    },
                }),
        },
    );
    assert.equal(((await response.json()) as { status: string }).status, 'processed');
    assert.equal(state.fuelRows.length, 1);
    assert.equal(state.storage.size, 1);
    assert.equal(state.removeCalls, 0);
});

test('storage failure records failed and does not insert fuel rows', async () => {
    const state = emptyState({ failUpload: true });
    const response = await postInbound(
        await buildRequest({
            ...signedFields(),
            recipient: formatInboundEmailAddress(tokenA),
            'attachment-1': pdfFile('nosave.pdf', [0x51]),
        }),
        deps(state, async () => LOVES_RECEIPT_TEXT),
    );
    assert.equal(response.status, 200);
    assert.equal(((await response.json()) as { status: string }).status, 'failed');
    assert.match(state.events[0]?.error_message ?? '', /Could not store fuel receipt/);
    assert.equal(state.fuelRows.length, 0);
    assert.equal(state.storage.size, 0);
});
