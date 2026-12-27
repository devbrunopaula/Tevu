import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import { UnreadPulse } from '../components/layouts/unread-pulse';
import { EMPTY_NOTIFICATIONS, type NotificationsPayload } from '../lib/notifications/presentation';
import { attachTopbarNoticesRealtime, notificationChangeMatchesTenant, withNotificationSubscriber, type NotificationFetcher } from '../lib/notifications/realtime';

const tenantA = '00000000-0000-4000-8000-0000000000b1';
const tenantB = '00000000-0000-4000-8000-0000000000b2';
const ownerA = '00000000-0000-4000-8000-0000000000a1';
const ownerB = '00000000-0000-4000-8000-0000000000a4';

type ChangeBinding = {
    event: string;
    schema?: string;
    table?: string;
    filter?: string;
    callback: (payload: { new?: { tenant_id?: string; type?: string }; old?: { tenant_id?: string } }) => void;
};

type FakeChannel = {
    name: string;
    bindings: ChangeBinding[];
};

type FakeSession = { access_token: string; user: { id: string } } | null;

function feed(patch: Partial<NotificationsPayload> = {}): NotificationsPayload & { userId: string; tenantId: string } {
    return {
        ...EMPTY_NOTIFICATIONS,
        userId: ownerA,
        tenantId: tenantA,
        ...patch,
    };
}

function flush(): Promise<void> {
    return new Promise((resolve) => {
        setImmediate(resolve);
    });
}

function createRealtimeFake(session: FakeSession | (() => Promise<FakeSession>)) {
    const channels: FakeChannel[] = [];
    const removed: string[] = [];
    const client = {
        auth: {
            async getSession() {
                const current = typeof session === 'function' ? await session() : session;
                return { data: { session: current } };
            },
        },
        channel(name: string) {
            const channel: FakeChannel & {
                on: (type: string, filter: Omit<ChangeBinding, 'callback'>, callback: ChangeBinding['callback']) => typeof channel;
                subscribe: (callback?: (status: string) => void) => typeof channel;
            } = {
                name,
                bindings: [],
                on(_type, filter, callback) {
                    channel.bindings.push({ ...filter, callback });
                    return channel;
                },
                subscribe(callback) {
                    callback?.('SUBSCRIBED');
                    return channel;
                },
            };
            channels.push(channel);
            return channel;
        },
        removeChannel(channel: { name: string }) {
            removed.push(channel.name);
            return Promise.resolve('ok' as const);
        },
    };

    return { client: client as unknown as SupabaseClient, channels, removed };
}

function binding(channel: FakeChannel, event: 'INSERT' | 'UPDATE' | 'DELETE'): ChangeBinding {
    const match = channel.bindings.find((item) => item.event === event);
    assert.ok(match, `${event} binding`);
    return match;
}

test('the per-user channel listens for notification inserts and updates and removeChannel runs on cleanup', async () => {
    const fake = createRealtimeFake({ access_token: 'session-token', user: { id: ownerA } });
    const requests: Array<{ url: string; cache?: RequestCache }> = [];
    const fetcher: NotificationFetcher = async (url, init) => {
        requests.push({ url, cache: init?.cache });
        return { ok: true, json: async () => feed() };
    };

    const stop = attachTopbarNoticesRealtime({
        supabase: fake.client,
        userId: ownerA,
        tenantId: tenantA,
        onPayload: () => undefined,
        fetcher,
    });
    await flush();

    assert.equal(fake.channels.length, 1);
    assert.equal(fake.channels[0]?.name, `topbar-notices:${ownerA}`);
    for (const event of ['INSERT', 'UPDATE'] as const) {
        const match = binding(fake.channels[0], event);
        assert.equal(match.schema, 'public');
        assert.equal(match.table, 'notifications');
        assert.equal(match.filter, `tenant_id=eq.${tenantA}`);
        assert.equal(JSON.stringify(match).includes('user_id'), false);
    }
    const deleteBinding = binding(fake.channels[0], 'DELETE');
    assert.equal(deleteBinding.schema, 'public');
    assert.equal(deleteBinding.table, 'notifications');
    assert.equal(deleteBinding.filter, undefined);
    assert.equal(requests[0]?.url, '/api/notifications');
    assert.equal(requests[0]?.cache, 'no-store');

    stop();
    assert.deepEqual(fake.removed, [`topbar-notices:${ownerA}`]);

    const notices = readFileSync(path.join(process.cwd(), 'components/layouts/topbar-notices.tsx'), 'utf8');
    assert.match(notices, /createBrowserSupabaseClient\(\)/);
    assert.match(notices, /return attachTopbarNoticesRealtime\(/);
    assert.match(notices, /onPayload: \(next\) => \{\s*setPayload\(next\);/);
});

test('a delete refreshes notifications so a removed reaction bell row disappears live', async () => {
    const fake = createRealtimeFake({ access_token: 'session-token', user: { id: ownerA } });
    const responses = [
        feed({
            alerts: [
                {
                    id: '00000000-0000-4000-8000-0000000000c1',
                    type: 'system',
                    title: 'Peer User',
                    body: 'Reacted ❤️ to your message',
                    href: '/apps/chat?contact=00000000-0000-4000-8000-0000000000a2&message=00000000-0000-4000-8000-0000000000d1',
                    read: false,
                    createdAt: '2026-12-20T00:02:00.000Z',
                    senderName: 'Peer User',
                    senderAvatarUrl: null,
                },
            ],
            alertUnreadCount: 1,
        }),
        feed(),
    ];
    let calls = 0;
    const payloads: NotificationsPayload[] = [];
    const fetcher: NotificationFetcher = async () => {
        const body = responses[calls] ?? feed();
        calls += 1;
        return { ok: true, json: async () => body };
    };

    attachTopbarNoticesRealtime({
        supabase: fake.client,
        userId: ownerA,
        tenantId: tenantA,
        onPayload: (next) => {
            payloads.push(next);
        },
        fetcher,
    });
    await flush();
    assert.equal(payloads.at(-1)?.alertUnreadCount, 1);

    binding(fake.channels[0]!, 'DELETE').callback({ old: { id: '00000000-0000-4000-8000-0000000000c1' }, new: {} });
    await flush();
    assert.equal(calls, 2);
    assert.equal(payloads.at(-1)?.alertUnreadCount, 0);
    assert.equal(payloads.at(-1)?.alerts.length, 0);

    const realtime = readFileSync(path.join(process.cwd(), 'lib/notifications/realtime.ts'), 'utf8');
    assert.match(realtime, /Realtime drops DELETE events when a column filter is set/);
});

test('an insert refreshes notifications and pulses the bell or the envelope without a reload', async () => {
    const fake = createRealtimeFake({ access_token: 'session-token', user: { id: ownerA } });
    const responses = [
        feed(),
        feed({
            alerts: [
                {
                    id: '00000000-0000-4000-8000-0000000000c1',
                    type: 'trial_ending',
                    title: 'Free trial ends in 3 days',
                    body: 'Upgrade now to keep your account active.',
                    href: '/users/profile?tab=subscription',
                    read: false,
                    createdAt: '2026-12-20T00:00:00.000Z',
                    senderName: null,
                    senderAvatarUrl: null,
                },
            ],
            alertUnreadCount: 1,
        }),
        feed({
            alerts: [
                {
                    id: '00000000-0000-4000-8000-0000000000c1',
                    type: 'trial_ending',
                    title: 'Free trial ends in 3 days',
                    body: 'Upgrade now to keep your account active.',
                    href: '/users/profile?tab=subscription',
                    read: true,
                    createdAt: '2026-12-20T00:00:00.000Z',
                    senderName: null,
                    senderAvatarUrl: null,
                },
            ],
            alertUnreadCount: 0,
        }),
        feed({
            messages: [
                {
                    id: '00000000-0000-4000-8000-0000000000c4',
                    type: 'message',
                    title: 'Owner A',
                    body: 'Please send the BOL.',
                    href: null,
                    read: false,
                    createdAt: '2026-12-20T00:01:00.000Z',
                    senderName: 'Owner A',
                    senderAvatarUrl: null,
                },
            ],
            messageUnreadCount: 1,
        }),
    ];
    let calls = 0;
    const payloads: NotificationsPayload[] = [];
    const fetcher: NotificationFetcher = async (url, init) => {
        assert.equal(url, '/api/notifications');
        assert.equal(init?.cache, 'no-store');
        const body = responses[calls] ?? feed();
        calls += 1;
        return { ok: true, json: async () => body };
    };

    attachTopbarNoticesRealtime({
        supabase: fake.client,
        userId: ownerA,
        tenantId: tenantA,
        onPayload: (next) => {
            payloads.push(next);
        },
        fetcher,
    });
    await flush();
    assert.equal(payloads.at(-1)?.alertUnreadCount, 0);
    assert.equal(renderToStaticMarkup(createElement(UnreadPulse, { unreadCount: payloads.at(-1)?.alertUnreadCount ?? 0 })), '');

    binding(fake.channels[0]!, 'INSERT').callback({ new: { tenant_id: tenantA, type: 'trial_ending' }, old: {} });
    await flush();
    const alertPulse = renderToStaticMarkup(createElement(UnreadPulse, { unreadCount: payloads.at(-1)?.alertUnreadCount ?? 0 }));
    assert.match(alertPulse, /animate-ping/);
    assert.match(alertPulse, /bg-success/);
    assert.match(alertPulse, /data-unread-pulse="alerts"/);
    assert.doesNotMatch(alertPulse, /bg-primary/);

    binding(fake.channels[0]!, 'UPDATE').callback({ new: { tenant_id: tenantA, type: 'trial_ending' }, old: { tenant_id: tenantA } });
    await flush();
    assert.equal(payloads.at(-1)?.alertUnreadCount, 0);
    assert.equal(renderToStaticMarkup(createElement(UnreadPulse, { unreadCount: payloads.at(-1)?.alertUnreadCount ?? 0 })), '');

    binding(fake.channels[0]!, 'INSERT').callback({ new: { tenant_id: tenantA, type: 'message' }, old: {} });
    await flush();
    const messagePulse = renderToStaticMarkup(createElement(UnreadPulse, { unreadCount: payloads.at(-1)?.messageUnreadCount ?? 0, tone: 'primary' }));
    assert.match(messagePulse, /animate-ping/);
    assert.match(messagePulse, /bg-primary/);
    assert.match(messagePulse, /data-unread-pulse="messages"/);
    assert.equal(payloads.at(-1)?.alertUnreadCount, 0);
    assert.equal(calls, 4);

    const tailwind = readFileSync(path.join(process.cwd(), 'tailwind.config.js'), 'utf8');
    assert.match(tailwind, /primary:\s*\{[^}]*DEFAULT:\s*'#4361ee'/);
});

test('rapid realtime events share one in-flight refresh and still apply the newest payload', async () => {
    const fake = createRealtimeFake({ access_token: 'session-token', user: { id: ownerA } });
    let releaseFirst: () => void = () => undefined;
    const firstGate = new Promise<void>((resolve) => {
        releaseFirst = resolve;
    });
    let calls = 0;
    let inFlight = 0;
    let maxInFlight = 0;
    const payloads: NotificationsPayload[] = [];
    const latest = feed({ alertUnreadCount: 1, messageUnreadCount: 1 });
    const fetcher: NotificationFetcher = async () => {
        calls += 1;
        inFlight += 1;
        maxInFlight = Math.max(maxInFlight, inFlight);
        try {
            if (calls === 1) {
                await firstGate;
            }
            return { ok: true, json: async () => (calls === 1 ? feed() : latest) };
        } finally {
            inFlight -= 1;
        }
    };

    attachTopbarNoticesRealtime({
        supabase: fake.client,
        userId: ownerA,
        tenantId: tenantA,
        onPayload: (next) => {
            payloads.push(next);
        },
        fetcher,
    });
    await flush();
    assert.equal(calls, 1);

    const insert = binding(fake.channels[0]!, 'INSERT');
    insert.callback({ new: { tenant_id: tenantA, type: 'trial_ending' }, old: {} });
    insert.callback({ new: { tenant_id: tenantA, type: 'message' }, old: {} });
    assert.equal(calls, 1);
    assert.equal(maxInFlight, 1);

    releaseFirst();
    await flush();
    assert.equal(calls, 2);
    assert.equal(maxInFlight, 1);
    assert.equal(payloads.length, 1);
    assert.equal(payloads[0]?.alertUnreadCount, 1);
    assert.equal(payloads[0]?.messageUnreadCount, 1);
});

test('a tenant A subscription ignores tenant B notification changes', async () => {
    const fake = createRealtimeFake({ access_token: 'session-token', user: { id: ownerA } });
    let calls = 0;
    const fetcher: NotificationFetcher = async () => {
        calls += 1;
        return { ok: true, json: async () => feed() };
    };
    attachTopbarNoticesRealtime({
        supabase: fake.client,
        userId: ownerA,
        tenantId: tenantA,
        onPayload: () => undefined,
        fetcher,
    });
    await flush();
    const subscribedCalls = calls;

    const otherTenant = createRealtimeFake({ access_token: 'session-token', user: { id: ownerB } });
    attachTopbarNoticesRealtime({
        supabase: otherTenant.client,
        userId: ownerB,
        tenantId: tenantB,
        onPayload: () => undefined,
        fetcher: async () => ({ ok: true, json: async () => feed() }),
    });
    await flush();

    assert.equal(fake.channels[0]?.name, `topbar-notices:${ownerA}`);
    assert.equal(otherTenant.channels[0]?.name, `topbar-notices:${ownerB}`);
    assert.equal(binding(fake.channels[0]!, 'INSERT').filter, `tenant_id=eq.${tenantA}`);
    assert.equal(binding(otherTenant.channels[0]!, 'UPDATE').filter, `tenant_id=eq.${tenantB}`);
    assert.equal(binding(fake.channels[0]!, 'INSERT').filter === `tenant_id=eq.${tenantB}`, false);
    assert.equal(notificationChangeMatchesTenant(tenantA, { new: { tenant_id: tenantB } }), false);
    assert.equal(notificationChangeMatchesTenant(tenantA, { new: { tenant_id: tenantA } }), true);

    binding(fake.channels[0]!, 'INSERT').callback({ new: { tenant_id: tenantB, type: 'plan_upgraded' }, old: {} });
    binding(fake.channels[0]!, 'UPDATE').callback({ new: { tenant_id: tenantB, type: 'message' }, old: { tenant_id: tenantB } });
    await flush();
    assert.equal(calls, subscribedCalls);

    binding(fake.channels[0]!, 'INSERT').callback({ new: { tenant_id: tenantA, type: 'system' }, old: {} });
    await flush();
    assert.equal(calls, subscribedCalls + 1);
});

test('realtime does not subscribe without this user session', async () => {
    const signedOut = createRealtimeFake(null);
    const stopSignedOut = attachTopbarNoticesRealtime({
        supabase: signedOut.client,
        userId: ownerA,
        tenantId: tenantA,
        onPayload: () => undefined,
        fetcher: async () => ({ ok: true, json: async () => feed() }),
    });
    await flush();
    assert.equal(signedOut.channels.length, 0);
    stopSignedOut();
    assert.deepEqual(signedOut.removed, []);

    const otherUser = createRealtimeFake({ access_token: 'session-token', user: { id: ownerB } });
    attachTopbarNoticesRealtime({
        supabase: otherUser.client,
        userId: ownerA,
        tenantId: tenantA,
        onPayload: () => undefined,
        fetcher: async () => ({ ok: true, json: async () => feed() }),
    });
    await flush();
    assert.equal(otherUser.channels.length, 0);

    let resolveSession: (session: FakeSession) => void = () => undefined;
    const pending = createRealtimeFake(
        () =>
            new Promise<FakeSession>((resolve) => {
                resolveSession = resolve;
            }),
    );
    const stopPending = attachTopbarNoticesRealtime({
        supabase: pending.client,
        userId: ownerA,
        tenantId: tenantA,
        onPayload: () => undefined,
        fetcher: async () => ({ ok: true, json: async () => feed() }),
    });
    stopPending();
    resolveSession({ access_token: 'session-token', user: { id: ownerA } });
    await flush();
    assert.equal(pending.channels.length, 0);

    const unfiltered = createRealtimeFake({ access_token: 'session-token', user: { id: ownerA } });
    attachTopbarNoticesRealtime({
        supabase: unfiltered.client,
        userId: ownerA,
        tenantId: null,
        onPayload: () => undefined,
        fetcher: async () => ({ ok: true, json: async () => feed() }),
    });
    await flush();
    assert.equal(unfiltered.channels[0]?.name, `topbar-notices:${ownerA}`);
    assert.equal(binding(unfiltered.channels[0]!, 'INSERT').filter, undefined);
    assert.equal(JSON.stringify(unfiltered.channels[0]?.bindings).includes('user_id'), false);
});

test('a second listener can use its own channel name and a blank name stays on the top bar', async () => {
    const fake = createRealtimeFake({ access_token: 'session-token', user: { id: ownerA } });
    const stop = attachTopbarNoticesRealtime({
        supabase: fake.client,
        userId: ownerA,
        tenantId: tenantA,
        channelName: `tab-unread:${ownerA}`,
        onPayload: () => undefined,
        fetcher: async () => ({ ok: true, json: async () => feed() }),
    });
    await flush();
    assert.equal(fake.channels[0]?.name, `tab-unread:${ownerA}`);
    stop();
    assert.deepEqual(fake.removed, [`tab-unread:${ownerA}`]);

    const blank = createRealtimeFake({ access_token: 'session-token', user: { id: ownerA } });
    attachTopbarNoticesRealtime({
        supabase: blank.client,
        userId: ownerA,
        tenantId: tenantA,
        channelName: '   ',
        onPayload: () => undefined,
        fetcher: async () => ({ ok: true, json: async () => feed() }),
    });
    await flush();
    assert.equal(blank.channels[0]?.name, `topbar-notices:${ownerA}`);
});

test('the notifications route returns the server-resolved user and tenant', () => {
    const payload = withNotificationSubscriber(
        {
            ...EMPTY_NOTIFICATIONS,
            alerts: [],
            alertUnreadCount: 2,
            messageUnreadCount: 1,
        },
        { userId: ownerA, tenantId: tenantA },
    );
    assert.equal(payload.userId, ownerA);
    assert.equal(payload.tenantId, tenantA);
    assert.equal(payload.alertUnreadCount, 2);
    assert.equal(payload.messageUnreadCount, 1);

    const route = readFileSync(path.join(process.cwd(), 'app/api/notifications/route.ts'), 'utf8');
    assert.match(route, /withNotificationSubscriber\(body,\s*\{\s*userId: access\.user\.id,\s*tenantId: access\.tenant\?\.id \?\? null,/);

    const migration = readFileSync(path.join(process.cwd(), 'supabase/migrations/20261220000000_enable_notifications_realtime.sql'), 'utf8').replace(/--.*$/gm, '');
    assert.match(migration, /pg_publication_tables/);
    assert.match(migration, /ALTER PUBLICATION supabase_realtime ADD TABLE public\.notifications;/);
    assert.match(migration, /GRANT SELECT ON public\.notifications TO authenticated;/);
    assert.doesNotMatch(migration, /CREATE POLICY|DROP POLICY|protect_notifications|ROW LEVEL SECURITY/i);
});
