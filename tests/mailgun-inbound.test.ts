import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { decideAccess } from '../lib/auth/access';
import { shouldEnforceActiveSession } from '../lib/auth/active-session';
import { postInbound } from '../lib/mailgun/handlers';
import { withInboundNotificationGuard } from '../lib/mailgun/notifications';
import { extractInboundRecipientToken, formatInboundEmailAddress } from '../lib/mailgun/recipient';
import { readMailgunSigningKey, signMailgunWebhook, verifyMailgunSignature } from '../lib/mailgun/signature';
import type { InboundEmailEventRow, InboundMailgunStore, TenantInboundAddressRow } from '../lib/mailgun/store';
import type { NotificationDraft } from '../lib/notifications/billing-copy';
import { SAMPLE_RATE_CONFIRMATION_TEXT } from '../lib/ratecon-sample';

const tenantA = '00000000-0000-4000-8000-0000000000b1';
const ownerA = '00000000-0000-4000-8000-0000000000a1';
const dispatcherA = '00000000-0000-4000-8000-0000000000a3';
const inboundToken = 'varius-7k3m';

function inboundRecipient(token = inboundToken) {
    return formatInboundEmailAddress(token);
}

function signingKey() {
    return 'test-mailgun-signing-key';
}

function signedFields(overrides: Record<string, string> = {}) {
    const timestamp = String(Math.floor(Date.now() / 1000));
    const token = overrides.token ?? `sig-${crypto.randomUUID().replace(/-/g, '')}`;
    const signature = signMailgunWebhook({ timestamp, token, signingKey: signingKey() });
    return { timestamp, token, signature, ...overrides };
}

type MemoryState = {
    events: InboundEmailEventRow[];
    addresses: TenantInboundAddressRow[];
    loads: Array<{ tenantId: string; load: Record<string, unknown>; document: { storage_path: string; file_name: string; file_size_bytes: number } }>;
    members: Array<{ tenantId: string; userId: string; role: string }>;
    notifications: Array<{ tenantId: string; userId: string | null; dedupeKey: string; href: string | null }>;
    storage: Map<string, Uint8Array>;
    storageRemoveCalls: number;
    insertLoadCalls: number;
};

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
        async insertLoad(input) {
            state.insertLoadCalls += 1;
            const loadId = crypto.randomUUID();
            state.loads.push({ tenantId: input.tenantId, load: input.load, document: input.document });
            return loadId;
        },
        async listNotifyMembers(tenantId) {
            return state.members.filter((member) => member.tenantId === tenantId).map((member) => ({ userId: member.userId, role: member.role }));
        },
    };
}

function memoryService(state: MemoryState) {
    return {
        storage: {
            from(bucket: string) {
                return {
                    async upload(storagePath: string, bytes: Uint8Array) {
                        assert.equal(bucket, 'load-documents');
                        state.storage.set(storagePath, bytes);
                        return { data: { path: storagePath }, error: null };
                    },
                    async remove(paths: string[]) {
                        state.storageRemoveCalls += 1;
                        for (const storagePath of paths) {
                            state.storage.delete(storagePath);
                        }
                        return { data: null, error: null };
                    },
                };
            },
        },
    };
}

async function buildRequest(fields: Record<string, string | File>) {
    const body = new FormData();
    for (const [key, value] of Object.entries(fields)) {
        body.set(key, value);
    }
    return new Request('https://dev.tevu.app/api/mailgun/inbound', { method: 'POST', body });
}

test('verifyMailgunSignature accepts a valid signature and rejects tampering', () => {
    const key = signingKey();
    const timestamp = String(Math.floor(Date.now() / 1000));
    const token = 'replay-token';
    const signature = signMailgunWebhook({ timestamp, token, signingKey: key });
    verifyMailgunSignature({ timestamp, token, signature, signingKey: key });
    assert.throws(() => verifyMailgunSignature({ timestamp, token, signature: 'deadbeef', signingKey: key }));
    assert.throws(() => verifyMailgunSignature({ timestamp: '', token, signature, signingKey: key }));
    const stale = String(Math.floor(Date.now() / 1000) - 16 * 60);
    const staleSignature = signMailgunWebhook({ timestamp: stale, token, signingKey: key });
    assert.throws(() => verifyMailgunSignature({ timestamp: stale, token, signature: staleSignature, signingKey: key }));
});

test('formatInboundEmailAddress and extractInboundRecipientToken handle slug tokens', () => {
    assert.equal(formatInboundEmailAddress('varius-7k3m'), 'varius-7k3m@in.tevu.app');
    assert.equal(extractInboundRecipientToken('varius-7k3m@in.tevu.app'), 'varius-7k3m');
    assert.equal(extractInboundRecipientToken('Varius <varius-7k3m@in.tevu.app>'), 'varius-7k3m');
    assert.equal(extractInboundRecipientToken('VARIUS-7K3M@in.tevu.app'), 'varius-7k3m');
    assert.equal(extractInboundRecipientToken('broker@example.com'), null);
    assert.equal(extractInboundRecipientToken('loads-abcd1234abcd1234abcd1234@in.tevu.app'), null);
    assert.equal(extractInboundRecipientToken(`${inboundToken}@mail.in.tevu.app`), null);
    assert.equal(extractInboundRecipientToken('varius-7k3@in.tevu.app'), null);
    assert.equal(extractInboundRecipientToken('unknown-slug-zzzz@in.tevu.app'), 'unknown-slug-zzzz');
});

test('postInbound is idempotent on replay tokens and drops unknown recipients with 200', async () => {
    const state: MemoryState = {
        events: [
            {
                id: crypto.randomUUID(),
                tenant_id: tenantA,
                mailgun_signature_token: 'seen-token',
                message_id: null,
                recipient: inboundRecipient(),
                sender: null,
                subject: null,
                attachment_count: 1,
                status: 'processed',
                load_id: crypto.randomUUID(),
                error_message: null,
            },
        ],
        addresses: [{ tenant_id: tenantA, token: inboundToken, purpose: 'rate_confirmations', active: true }],
        loads: [],
        members: [],
        notifications: [],
        storage: new Map(),
        storageRemoveCalls: 0,
        insertLoadCalls: 0,
    };
    const deps = {
        signingKey: signingKey(),
        getStore: () => memoryStore(state),
        getServiceClient: () => memoryService(state) as never,
        getNotifications: () => ({
            async insert(draft: NotificationDraft) {
                state.notifications.push({ tenantId: draft.tenantId, userId: draft.userId ?? null, dedupeKey: draft.dedupeKey, href: draft.href });
            },
        }),
        extractText: async () => SAMPLE_RATE_CONFIRMATION_TEXT,
    };

    const replay = await postInbound(await buildRequest({ ...signedFields({ token: 'seen-token' }), recipient: inboundRecipient() }), deps);
    assert.equal(replay.status, 200);
    assert.equal(state.insertLoadCalls, 0);

    const unknown = await postInbound(
        await buildRequest({
            ...signedFields(),
            recipient: 'broker@example.com',
        }),
        deps,
    );
    assert.equal(unknown.status, 200);
    assert.deepEqual(await unknown.json(), { ok: true, status: 'ignored_unknown_recipient' });

    const unknownToken = await postInbound(
        await buildRequest({
            ...signedFields(),
            recipient: inboundRecipient('nobody-9q2w'),
        }),
        deps,
    );
    assert.equal(unknownToken.status, 200);
    assert.deepEqual(await unknownToken.json(), { ok: true, status: 'ignored_unknown_recipient' });
});

test('postInbound records ignored_no_pdf when attachments are missing or invalid', async () => {
    const state: MemoryState = {
        events: [],
        addresses: [{ tenant_id: tenantA, token: inboundToken, purpose: 'rate_confirmations', active: true }],
        loads: [],
        members: [],
        notifications: [],
        storage: new Map(),
        storageRemoveCalls: 0,
        insertLoadCalls: 0,
    };
    const deps = {
        signingKey: signingKey(),
        getStore: () => memoryStore(state),
        getServiceClient: () => memoryService(state) as never,
        getNotifications: () => ({ async insert() {} }),
    };
    const response = await postInbound(
        await buildRequest({
            ...signedFields(),
            recipient: inboundRecipient(),
            'attachment-1': new File([new Uint8Array([1, 2, 3])], 'notes.txt', { type: 'text/plain' }),
        }),
        deps,
    );
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { ok: true, status: 'ignored_no_pdf' });
    assert.equal(state.events[0]?.status, 'ignored_no_pdf');
});

test('postInbound creates load, event, storage, and owner/dispatcher notifications for a valid PDF', async () => {
    const state: MemoryState = {
        events: [],
        addresses: [{ tenant_id: tenantA, token: inboundToken, purpose: 'rate_confirmations', active: true }],
        loads: [],
        members: [
            { tenantId: tenantA, userId: ownerA, role: 'tenant_owner' },
            { tenantId: tenantA, userId: dispatcherA, role: 'dispatcher' },
            { tenantId: tenantA, userId: '00000000-0000-4000-8000-0000000000a2', role: 'driver' },
        ],
        notifications: [],
        storage: new Map(),
        storageRemoveCalls: 0,
        insertLoadCalls: 0,
    };
    const pdfBytes = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34]);
    const file = new File([pdfBytes], 'northwind-rate.pdf', { type: 'application/pdf' });
    const fields = signedFields();
    const response = await postInbound(
        await buildRequest({
            ...fields,
            recipient: `"Varius" <${inboundRecipient()}>`,
            sender: 'broker@example.com',
            subject: 'Rate con attached',
            'Message-Id': '<msg-1@mailgun.test>',
            'attachment-1': file,
        }),
        {
            signingKey: signingKey(),
            getStore: () => memoryStore(state),
            getServiceClient: () => memoryService(state) as never,
            getNotifications: () => ({
                async insert(draft: NotificationDraft) {
                    state.notifications.push({ tenantId: draft.tenantId, userId: draft.userId ?? null, dedupeKey: draft.dedupeKey, href: draft.href });
                },
            }),
            extractText: async () => SAMPLE_RATE_CONFIRMATION_TEXT,
        },
    );

    assert.equal(response.status, 200);
    const body = (await response.json()) as { ok: boolean; status: string; loadId?: string };
    assert.equal(body.ok, true);
    assert.equal(body.status, 'processed');
    assert.equal(state.loads.length, 1);
    assert.equal(state.loads[0]?.tenantId, tenantA);
    assert.equal(state.loads[0]?.load.load_number, 'FB-440218');
    assert.equal((state.loads[0]?.load.parsed_payload as { source: string }).source, 'email_inbound');
    assert.equal(state.events.length, 1);
    assert.equal(state.events[0]?.status, 'processed');
    assert.equal(state.events[0]?.tenant_id, tenantA);
    assert.equal(state.notifications.length, 2);
    assert.deepEqual(
        state.notifications.map((notice) => notice.userId).sort(),
        [dispatcherA, ownerA].sort(),
    );
    assert.equal(state.storage.size, 1);
});

test('postInbound keeps the stored PDF when guarded notifications fail after the load is saved', async () => {
    const state: MemoryState = {
        events: [],
        addresses: [{ tenant_id: tenantA, token: inboundToken, purpose: 'rate_confirmations', active: true }],
        loads: [],
        members: [{ tenantId: tenantA, userId: ownerA, role: 'tenant_owner' }],
        notifications: [],
        storage: new Map(),
        storageRemoveCalls: 0,
        insertLoadCalls: 0,
    };
    const pdfBytes = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34]);
    const response = await postInbound(
        await buildRequest({
            ...signedFields(),
            recipient: inboundRecipient(),
            'attachment-1': new File([pdfBytes], 'northwind-rate.pdf', { type: 'application/pdf' }),
        }),
        {
            signingKey: signingKey(),
            getStore: () => memoryStore(state),
            getServiceClient: () => memoryService(state) as never,
            getNotifications: () =>
                withInboundNotificationGuard({
                    async insert() {
                        throw new Error('notification down');
                    },
                }),
            extractText: async () => SAMPLE_RATE_CONFIRMATION_TEXT,
        },
    );

    assert.equal(response.status, 200);
    const body = (await response.json()) as { ok: boolean; status: string };
    assert.equal(body.ok, true);
    assert.equal(body.status, 'processed');
    assert.equal(state.loads.length, 1);
    assert.equal(state.events[0]?.status, 'processed');
    assert.equal(state.storage.size, 1);
    assert.equal(state.storageRemoveCalls, 0);
});

test('postInbound returns 401 for a bad signature and 500 when the signing key is missing', async () => {
    const emptyState: MemoryState = {
        events: [],
        addresses: [],
        loads: [],
        members: [],
        notifications: [],
        storage: new Map(),
        storageRemoveCalls: 0,
        insertLoadCalls: 0,
    };
    const deps = {
        signingKey: signingKey(),
        getStore: () => memoryStore(emptyState),
        getServiceClient: () => memoryService(emptyState) as never,
        getNotifications: () => ({ async insert() {} }),
    };
    const bad = await postInbound(
        await buildRequest({
            timestamp: String(Math.floor(Date.now() / 1000)),
            token: 'bad-token',
            signature: 'bad-signature',
            recipient: inboundRecipient(),
        }),
        deps,
    );
    assert.equal(bad.status, 401);

    const original = process.env.MAILGUN_WEBHOOK_SIGNING_KEY;
    delete process.env.MAILGUN_WEBHOOK_SIGNING_KEY;
    assert.throws(() => readMailgunSigningKey());
    process.env.MAILGUN_WEBHOOK_SIGNING_KEY = original;
});

test('the inbound route is public and skips active-session enforcement', () => {
    const route = readFileSync(path.join(process.cwd(), 'app/api/mailgun/inbound/route.ts'), 'utf8');
    assert.match(route, /runtime = 'nodejs'/);
    assert.match(route, /dynamic = 'force-dynamic'/);
    assert.match(route, /postInbound/);
    assert.match(route, /withInboundNotificationGuard/);
    assert.equal(decideAccess({ authenticated: false, role: null, pathname: '/api/mailgun/inbound' }).allow, true);
    assert.equal(shouldEnforceActiveSession('/api/mailgun/inbound'), false);
});