import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

import { applyReactionRealtime } from '../lib/chat/reactions';
import type { ChatContactView } from '../lib/chat/view';
import {
    attachCommunicationRealtime,
    COMMUNICATION_REALTIME_TABLES,
    communicationChangeMatchesTenant,
    communicationChannelName,
} from '../lib/communication/realtime';

const root = process.cwd();

function read(relativePath: string) {
    return readFileSync(path.join(root, relativePath), 'utf8');
}

function contactWithReaction(reactions: ChatContactView['messages'][number]['reactions']): ChatContactView[] {
    return [
        {
            userId: 'ada',
            conversationId: 'c1',
            name: 'Ada',
            email: '',
            role: '',
            path: '',
            lastMessageAt: '',
            preview: '',
            messages: [
                {
                    id: 'm1',
                    fromUserId: 'me',
                    toUserId: 'ada',
                    text: 'On my way',
                    createdAt: '',
                    reactions,
                },
            ],
            unreadCount: 0,
            markedUnread: false,
            peerLastReadAt: null,
            active: false,
            group: false,
        },
    ];
}

test('applyReactionRealtime removes a peer reaction from the recipient aggregate', () => {
    const viewerId = 'me';
    const peerId = 'peer-uuid';
    const withHeart = contactWithReaction({
        total: 1,
        showCount: false,
        badgeEmojis: ['❤️'],
        items: [{ emoji: '❤️', count: 1, mine: false }],
    });

    const afterRemove = applyReactionRealtime(withHeart, viewerId, {
        kind: 'remove',
        row: { messageId: 'm1', userId: peerId, emoji: '❤️' },
    });

    assert.equal(afterRemove[0]?.messages[0]?.reactions, undefined);
});

test('applyReactionRealtime tracks peer add then remove and viewer toggle without double counting', () => {
    const viewerId = 'me';
    const peerId = 'peer-uuid';
    const base = contactWithReaction(undefined);

    const afterPeerAdd = applyReactionRealtime(base, viewerId, {
        kind: 'upsert',
        row: { messageId: 'm1', userId: peerId, emoji: '❤️' },
    });
    assert.equal(afterPeerAdd[0]?.messages[0]?.reactions?.total, 1);
    assert.equal(afterPeerAdd[0]?.messages[0]?.reactions?.items[0]?.mine, false);

    const afterViewerAdd = applyReactionRealtime(afterPeerAdd, viewerId, {
        kind: 'upsert',
        row: { messageId: 'm1', userId: viewerId, emoji: '❤️' },
    });
    assert.equal(afterViewerAdd[0]?.messages[0]?.reactions?.total, 2);
    assert.equal(afterViewerAdd[0]?.messages[0]?.reactions?.items[0]?.mine, true);

    const afterViewerEcho = applyReactionRealtime(afterViewerAdd, viewerId, {
        kind: 'upsert',
        row: { messageId: 'm1', userId: viewerId, emoji: '❤️' },
    });
    assert.equal(afterViewerEcho[0]?.messages[0]?.reactions?.total, 2, 'duplicate viewer upsert must not increment');

    const afterViewerRemove = applyReactionRealtime(afterViewerEcho, viewerId, {
        kind: 'remove',
        row: { messageId: 'm1', userId: viewerId, emoji: '❤️' },
    });
    assert.equal(afterViewerRemove[0]?.messages[0]?.reactions?.total, 1);
    assert.equal(afterViewerRemove[0]?.messages[0]?.reactions?.items[0]?.mine, false);

    const afterPeerRemove = applyReactionRealtime(afterViewerRemove, viewerId, {
        kind: 'remove',
        row: { messageId: 'm1', userId: peerId, emoji: '❤️' },
    });
    assert.equal(afterPeerRemove[0]?.messages[0]?.reactions, undefined);
});

type CommunicationChangeBinding = {
    event: string;
    schema?: string;
    table?: string;
    filter?: string;
    callback: (payload: { eventType?: string; new?: unknown; old?: unknown }) => void;
};

type CommunicationFakeChannel = {
    name: string;
    bindings: CommunicationChangeBinding[];
};

function flushCommunicationRealtime(): Promise<void> {
    return new Promise((resolve) => {
        setImmediate(resolve);
    });
}

function createCommunicationRealtimeFake() {
    const channels: CommunicationFakeChannel[] = [];
    const client = {
        channel(name: string) {
            const channel: CommunicationFakeChannel & {
                on: (type: string, filter: Omit<CommunicationChangeBinding, 'callback'>, callback: CommunicationChangeBinding['callback']) => typeof channel;
                subscribe: (handler?: (status: string) => void) => typeof channel;
            } = {
                name,
                bindings: [],
                on(_type, filter, callback) {
                    channel.bindings.push({ ...filter, callback });
                    return channel;
                },
                subscribe() {
                    return channel;
                },
            };
            channels.push(channel);
            return channel;
        },
        removeChannel: async () => undefined,
        auth: {
            getSession: async () => ({
                data: { session: { access_token: 't', user: { id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa' } } },
            }),
        },
    };
    return { client, channels };
}

function communicationBinding(channel: CommunicationFakeChannel, table: string, event: 'INSERT' | 'UPDATE' | 'DELETE'): CommunicationChangeBinding {
    const match = channel.bindings.find((item) => item.table === table && item.event === event);
    assert.ok(match, `${table} ${event} binding`);
    return match;
}

test('communicationChangeMatchesTenant accepts matching tenant on DELETE old records and rejects other tenants', () => {
    const tenantId = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
    const otherTenant = 'cccccccc-cccc-cccc-cccc-cccccccccccc';

    assert.equal(
        communicationChangeMatchesTenant(tenantId, {
            old: { tenant_id: tenantId, message_id: 'm1', user_id: 'u1', emoji: '❤️' },
        }),
        true,
    );
    assert.equal(
        communicationChangeMatchesTenant(tenantId, {
            old: { tenant_id: otherTenant, message_id: 'm1', user_id: 'u1', emoji: '❤️' },
        }),
        false,
    );
    assert.equal(communicationChangeMatchesTenant(tenantId, { new: { tenant_id: tenantId } }), true);
});

test('attachCommunicationRealtime keeps tenant filter on INSERT and UPDATE and omits it on DELETE', async () => {
    const source = read('lib/communication/realtime.ts');
    assert.match(source, /onStatus\?: \(status: string\) => void/);
    assert.match(source, /next\.subscribe\(\(status\) => input\.onStatus\?\.\(status\)\)/);
    assert.match(source, /communicationChannelName\(input\.userId, channelKey\)/);

    assert.equal(communicationChannelName('user-1'), 'communication:user-1');
    assert.equal(communicationChannelName('user-1', 'mount-a'), 'communication:user-1:mount-a');

    const fake = createCommunicationRealtimeFake();
    const userId = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
    const tenantId = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
    const statuses: string[] = [];
    attachCommunicationRealtime({
        supabase: fake.client as never,
        userId,
        tenantId,
        onChange: () => undefined,
        onStatus: (status) => statuses.push(status),
    });

    await flushCommunicationRealtime();

    assert.equal(fake.channels.length, 1);
    assert.match(fake.channels[0]?.name ?? '', /^communication:aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa:/);

    const expectedFilter = `tenant_id=eq.${tenantId}`;
    for (const table of COMMUNICATION_REALTIME_TABLES) {
        assert.equal(communicationBinding(fake.channels[0]!, table, 'INSERT').filter, expectedFilter);
        assert.equal(communicationBinding(fake.channels[0]!, table, 'UPDATE').filter, expectedFilter);
        assert.equal(communicationBinding(fake.channels[0]!, table, 'DELETE').filter, undefined);
    }

    const received: unknown[] = [];
    attachCommunicationRealtime({
        supabase: fake.client as never,
        userId,
        tenantId,
        onChange: (payload) => received.push(payload),
    });
    await flushCommunicationRealtime();

    const deleteBinding = communicationBinding(fake.channels[1]!, 'chat_message_reactions', 'DELETE');
    deleteBinding.callback({
        eventType: 'DELETE',
        old: { tenant_id: tenantId, message_id: 'm1', user_id: 'peer', emoji: '❤️' },
    });
    assert.equal(received.length, 1);

    received.length = 0;
    deleteBinding.callback({
        eventType: 'DELETE',
        old: { tenant_id: 'cccccccc-cccc-cccc-cccc-cccccccccccc', message_id: 'm1', user_id: 'peer', emoji: '❤️' },
    });
    assert.equal(received.length, 0);
});

test('communication realtime exposes subscribe status via onStatus', async () => {
    const subscriptions: Array<{ name: string; handler?: (status: string) => void }> = [];
    const supabase = {
        channel(name: string) {
            const chain = {
                on: () => chain,
                subscribe(handler?: (status: string) => void) {
                    subscriptions.push({ name, handler });
                },
            };
            return chain;
        },
        removeChannel: async () => undefined,
        auth: { getSession: async () => ({ data: { session: { access_token: 't', user: { id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa' } } } }) },
    };

    const userId = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
    const tenantId = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
    const statuses: string[] = [];
    attachCommunicationRealtime({
        supabase: supabase as never,
        userId,
        tenantId,
        onChange: () => undefined,
        onStatus: (status) => statuses.push(status),
    });

    await flushCommunicationRealtime();

    assert.equal(subscriptions.length, 1);
    subscriptions[0]?.handler?.('SUBSCRIBED');
    assert.deepEqual(statuses, ['SUBSCRIBED']);
});

test('chat refreshes on SUBSCRIBED, visibility, focus, and pageshow while realtime is mounted', () => {
    const chat = read('components/apps/chat/components-apps-chat.tsx');
    assert.match(chat, /onStatus: \(status\) =>/);
    assert.match(chat, /status === 'SUBSCRIBED'/);
    assert.match(chat, /scheduleRefreshChat/);
    assert.match(chat, /visibilitychange/);
    assert.match(chat, /addEventListener\('focus', scheduleRefreshChat\)/);
    assert.match(chat, /addEventListener\('pageshow', scheduleRefreshChat\)/);
});

test('mobile smiley opens the same reaction picker as desktop', () => {
    const chat = read('components/apps/chat/components-apps-chat.tsx');
    assert.match(chat, /aria-label="Add reaction"/);
    assert.match(chat, /shrink-0 sm:hidden/);
    assert.match(chat, /data-chat-message="\$\{message\.id\}"\] \[data-chat-message-bubble\]/);
    assert.match(chat, /openReactionPicker\(message\.id, .* false\)/);
    assert.doesNotMatch(chat, /shrink-0 sm:hidden[\s\S]{0,120}<div className/);
});

test('adding a chat reaction notifies the author on the bell with a chat deep link', () => {
    const migration = read('supabase/migrations/20261226120000_notify_chat_message_reactions.sql').replace(/--.*$/gm, '');
    const actions = read('app/(defaults)/apps/chat/actions.ts');
  const presentation = read('lib/notifications/presentation.ts');

    assert.match(migration, /CREATE OR REPLACE FUNCTION public\.notify_chat_message_reaction\(\)/);
    assert.match(migration, /SECURITY DEFINER/);
    assert.match(migration, /'system'/);
    assert.match(migration, /'Reacted ' \|\| NEW\.emoji \|\| ' to your message'/);
    assert.match(migration, /message_sender_id/);
    assert.match(migration, /NEW\.user_id IS NOT DISTINCT FROM message_sender_id/);
    assert.match(migration, /\/apps\/chat\?contact=/);
    assert.match(migration, /AFTER INSERT ON public\.chat_message_reactions/);
    assert.match(migration, /REVOKE ALL ON FUNCTION public\.notify_chat_message_reaction\(\)/);
    assert.doesNotMatch(migration, /AFTER DELETE/);

    assert.match(actions, /notify_chat_message_reaction/);
    assert.doesNotMatch(actions, /from\('notifications'\)/);
    assert.match(presentation, /Billing and system alerts use the bell/);
});

test('removing a chat reaction deletes the matching bell notification', () => {
    const migration = read('supabase/migrations/20261226140000_delete_chat_reaction_notification.sql').replace(/--.*$/gm, '');
    const insertMigration = read('supabase/migrations/20261226120000_notify_chat_message_reactions.sql').replace(/--.*$/gm, '');

    assert.match(insertMigration, /'chat-reaction:' \|\| NEW\.id::text/);
    assert.match(migration, /CREATE OR REPLACE FUNCTION public\.delete_chat_reaction_notification\(\)/);
    assert.match(migration, /SECURITY DEFINER/);
    assert.match(migration, /SET search_path = ''/);
    assert.match(migration, /SET row_security = off/);
    assert.match(migration, /DELETE FROM public\.notifications/);
    assert.match(migration, /tenant_id = OLD\.tenant_id/);
    assert.match(migration, /dedupe_key = 'chat-reaction:' \|\| OLD\.id::text/);
    assert.match(migration, /AFTER DELETE ON public\.chat_message_reactions/);
    assert.match(migration, /REVOKE ALL ON FUNCTION public\.delete_chat_reaction_notification\(\) FROM PUBLIC, anon, authenticated/);
});

test('mobile chat fills the viewport between header and footer without menu bloat', () => {
    const chat = read('components/apps/chat/components-apps-chat.tsx');
    assert.match(chat, /h-\[calc\(100dvh-175px\)\][\s\S]*sm:h-\[calc\(100vh-150px\)\]/);
    assert.doesNotMatch(chat, /min-h-\[999px\]/);
    assert.match(chat, /flex min-h-0 flex-1 flex-col overflow-hidden/);
    assert.match(chat, /chat-conversation-box relative min-h-0 flex-1/);
    assert.match(chat, /data-chat-composer=""[\s\S]*shrink-0/);
    assert.doesNotMatch(chat, /data-chat-composer=""[\s\S]{0,80}absolute bottom-0/);
});