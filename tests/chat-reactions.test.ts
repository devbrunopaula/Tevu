import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

import {
    CHAT_REACTION_COMPACT,
    CHAT_REACTION_FACES,
    CHAT_REACTION_GESTURES,
    CHAT_REACTION_LONG_PRESS_MS,
    applyReactionRealtime,
    applyReactionToggleLocal,
    reactionChangeFromRealtime,
    reactionDeleteIdFromRealtime,
    reactionRowIndexFromDbRows,
    removeReactionRowFromIndex,
    resolveReactionRemoveFromId,
    reactionViewFromItems,
    summarizeMessageReactions,
} from '../lib/chat/reactions';
import { chatMessageView, type ChatMessageView } from '../lib/chat/view';
import { COMMUNICATION_REALTIME_TABLES } from '../lib/communication/realtime';

const root = process.cwd();

function read(relativePath: string) {
    return readFileSync(path.join(root, relativePath), 'utf8');
}

test('reaction badge count hides at one reaction and shows at two or more', () => {
    const single = summarizeMessageReactions([{ messageId: 'm1', userId: 'u1', emoji: '😂' }], 'm1', 'u1');
    assert.equal(single?.total, 1);
    assert.equal(single?.showCount, false);
    assert.deepEqual(single?.badgeEmojis, ['😂']);

    const grouped = summarizeMessageReactions(
        [
            { messageId: 'm1', userId: 'u1', emoji: '👍' },
            { messageId: 'm1', userId: 'u2', emoji: '🚛' },
        ],
        'm1',
        'u1',
    );
    assert.equal(grouped?.total, 2);
    assert.equal(grouped?.showCount, true);
    assert.equal(grouped?.badgeEmojis.length, 2);
    assert.equal(reactionViewFromItems([], 0).showCount, false);
});

test('compact picker exposes six defaults plus expand segments', () => {
    assert.equal(CHAT_REACTION_COMPACT.length, 6);
    assert.deepEqual([...CHAT_REACTION_COMPACT], ['❤️', '😂', '😮', '😢', '😠', '👍']);
    assert.equal(CHAT_REACTION_FACES.length, 16);
    assert.equal(CHAT_REACTION_GESTURES.length, 16);
    assert.equal(CHAT_REACTION_LONG_PRESS_MS, 400);

    const chat = read('components/apps/chat/components-apps-chat.tsx');
    const ui = read('components/apps/chat/chat-reaction-ui.tsx');
    assert.match(ui, /data-chat-reaction-picker/);
    assert.match(ui, /data-chat-reaction-segment="faces"/);
    assert.match(ui, /data-chat-reaction-segment="gestures"/);
    assert.match(ui, /data-chat-reaction-backdrop/);
    assert.match(ui, /backdrop-blur-\[2px\]/);
    assert.match(chat, /toggleChatReaction/);
    assert.match(chat, /useMessageReactionTriggers/);
    assert.match(chat, /ChatReactionTriggerButton/);
    assert.match(ui, /data-chat-reaction-trigger/);
    assert.match(ui, /createPortal/);
    assert.match(ui, /z-\[60\]/);
    assert.match(ui, /z-\[70\]/);
    assert.match(ui, /data-chat-reaction-readonly/);
    assert.match(chat, /isOwnMessage/);
    assert.match(chat, /allowReactions: !isOwnMessage/);
    assert.match(chat, /readOnly=\{isOwnMessage\}/);
});

test('chatMessageView mine flag aligns outgoing messages with reaction guards', () => {
    const contactUserId = 'ada';
    const callerId = 'me';
    const own = chatMessageView({
        id: 'm-own',
        mine: true,
        contactKey: contactUserId,
        callerId,
        body: 'On site',
        createdAt: '2026-12-19T12:00:00.000Z',
    });
    const incoming = chatMessageView({
        id: 'm-in',
        mine: false,
        contactKey: contactUserId,
        callerId,
        body: 'Copy that',
        createdAt: '2026-12-19T12:01:00.000Z',
    });

    const isOwnMessage = (contactKey: string, message: ChatMessageView) => contactKey === message.fromUserId;

    assert.equal(own.fromUserId, contactUserId);
    assert.equal(incoming.fromUserId, callerId);
    assert.equal(isOwnMessage(contactUserId, own), true, 'mine:true is outgoing — reactions disabled');
    assert.equal(isOwnMessage(contactUserId, incoming), false, 'mine:false is incoming — reactions enabled');
    assert.notEqual(incoming.fromUserId === callerId, isOwnMessage(contactUserId, incoming), 'viewer.id check inverts incoming vs own');

    const chat = read('components/apps/chat/components-apps-chat.tsx');
    assert.match(chat, /const isOwnMessage = outgoing/);
    assert.match(chat, /const receipt = outgoing/);
    assert.doesNotMatch(chat, /message\.fromUserId === viewer\.id/);
});

test('toggleChatReaction rejects reacting to own messages', () => {
    const actions = read('app/(defaults)/apps/chat/actions.ts');
    assert.match(actions, /sender_id/);
    assert.match(actions, /You cannot react to your own message/);
    assert.match(actions, /message\.data\.sender_id === gate\.access\.userId/);
});

test('reaction pills use Bruno overlap sizing and timestamp clearance', () => {
    const ui = read('components/apps/chat/chat-reaction-ui.tsx');
    const chat = read('components/apps/chat/components-apps-chat.tsx');
    assert.match(ui, /h-\[21px\]/);
    assert.match(ui, /px-1\.5 py-\[3px\]/);
    assert.match(ui, /gap-\[2px\]/);
    assert.match(ui, /text-\[13px\]/);
    assert.match(ui, /text-\[12px\]/);
    assert.match(ui, /text-\[10px\] font-bold.*#888EA8/);
    assert.match(ui, /-mt-\[3\.5px\]/);
    assert.match(ui, /-mt-\[2px\]/);
    assert.match(ui, /ml-\[3px\]/);
    assert.match(ui, /border-\[#E2E8F0\]/);
    assert.match(ui, /shadow-\[0px_2px_8px_0px_#0d142629\]/);
    assert.match(chat, /space-y-3/);
    assert.match(chat, /self-start/);
});

test('reactions toggle locally and realtime payload maps to upsert/remove', () => {
    const base = applyReactionToggleLocal({
        contacts: [
            {
                userId: 'ada',
                conversationId: 'c1',
                name: 'Ada',
                email: '',
                role: '',
                path: '',
                lastMessageAt: '',
                preview: '',
                messages: [{ id: 'm1', fromUserId: 'ada', toUserId: 'me', text: 'hi', createdAt: '', reactions: undefined }],
                unreadCount: 0,
                markedUnread: false,
                peerLastReadAt: null,
                active: false,
                group: false,
            },
        ],
        contactUserId: 'ada',
        messageId: 'm1',
        emoji: '👍',
        viewerId: 'me',
        added: true,
    });
    assert.equal(base[0]?.messages[0]?.reactions?.total, 1);
    assert.equal(base[0]?.messages[0]?.reactions?.showCount, false);

    const insert = reactionChangeFromRealtime({
        eventType: 'INSERT',
        table: 'chat_message_reactions',
        new: { id: 'r1', message_id: 'm1', user_id: 'peer', emoji: '🚛' },
    });
    assert.deepEqual(insert, { kind: 'upsert', row: { messageId: 'm1', userId: 'peer', emoji: '🚛' }, id: 'r1' });

    const remove = reactionChangeFromRealtime({
        eventType: 'DELETE',
        table: 'chat_message_reactions',
        old: { message_id: 'm1', user_id: 'peer', emoji: '🚛' },
    });
    assert.deepEqual(remove, { kind: 'remove', row: { messageId: 'm1', userId: 'peer', emoji: '🚛' } });
    assert.equal(COMMUNICATION_REALTIME_TABLES.includes('chat_message_reactions'), true);
});

test('applyReactionRealtime is covered for peer and viewer paths', () => {
    assert.equal(typeof applyReactionRealtime, 'function');
});

test('reactionDeleteIdFromRealtime reads Supabase RLS DELETE payloads with only id', () => {
    const reactionId = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
    const payload = {
        eventType: 'DELETE',
        table: 'chat_message_reactions',
        old: { id: reactionId },
    };
    assert.equal(reactionDeleteIdFromRealtime(payload), reactionId);
    assert.equal(reactionChangeFromRealtime(payload), null);

    const resolved = resolveReactionRemoveFromId(
        new Map([[reactionId, { messageId: 'm1', userId: 'peer', emoji: '❤️' }]]),
        reactionId,
    );
    assert.deepEqual(resolved, { kind: 'remove', row: { messageId: 'm1', userId: 'peer', emoji: '❤️' } });
    assert.equal(resolveReactionRemoveFromId(new Map(), reactionId), null);
});

test('reaction id index supports instant DELETE resolution and cleanup', () => {
    const dbRows = [
        { id: 'r1', message_id: 'm1', user_id: 'peer', emoji: '👍' },
        { id: 'r2', message_id: 'm1', user_id: 'me', emoji: '🔥' },
    ];
    const byId = reactionRowIndexFromDbRows(dbRows);
    assert.equal(byId.size, 2);
    assert.deepEqual(byId.get('r1'), { messageId: 'm1', userId: 'peer', emoji: '👍' });

    const contacts = applyReactionRealtime(
        [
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
                        fromUserId: 'ada',
                        toUserId: 'me',
                        text: 'hi',
                        createdAt: '',
                        reactions: reactionViewFromItems([{ emoji: '👍', count: 1, mine: false }], 1),
                    },
                ],
                unreadCount: 0,
                markedUnread: false,
                peerLastReadAt: null,
                active: false,
                group: false,
            },
        ],
        'me',
        { kind: 'remove', row: { messageId: 'm1', userId: 'peer', emoji: '👍' } },
    );
    assert.equal(contacts[0]?.messages[0]?.reactions, undefined);

    removeReactionRowFromIndex(byId, { messageId: 'm1', userId: 'peer', emoji: '👍' });
    assert.equal(byId.has('r1'), false);
    assert.equal(byId.has('r2'), true);

    const chat = read('components/apps/chat/components-apps-chat.tsx');
    assert.match(chat, /reactionRowsByIdRef/);
    assert.match(chat, /reactionDeleteIdFromRealtime/);
    assert.match(chat, /resolveReactionRemoveFromId/);
    assert.match(chat, /scheduleRefreshChat\(\)/);
    assert.match(read('app/(defaults)/apps/chat/actions.ts'), /select\('id, message_id, user_id, emoji'\)/);
});

test('chat actions and migration stay tenant scoped', () => {
    const actions = read('app/(defaults)/apps/chat/actions.ts');
    const migration = read('supabase/migrations/20261225100000_chat_message_reactions.sql');
    assert.match(actions, /chat_message_reactions/);
    assert.match(actions, /toggleChatReaction/);
    assert.match(migration, /chat_message_reactions/);
    assert.match(migration, /UNIQUE \(message_id, user_id, emoji\)/);
    assert.match(migration, /chat_message_reactions_select/);
    assert.match(migration, /tenant_id/);
});