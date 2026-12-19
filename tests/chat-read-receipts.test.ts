import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

import { chatMessageView, type ChatContactView, type ChatMessageView } from '../lib/chat/view';
import {
    applyChatReadMark,
    applyPeerReadReceipt,
    chatMenuUnreadTotal,
    chatReadReceiptFilter,
    chatReadStateRow,
    formatReadReceiptStamp,
    isChatUnread,
    peerReadFromRealtime,
    readReceiptForMessage,
    readReceiptLabel,
    shouldAutoMarkRead,
} from '../lib/chat/receipts';

const root = process.cwd();

function read(relativePath: string) {
    return readFileSync(path.join(root, relativePath), 'utf8');
}

function contact(partial: Partial<ChatContactView> & Pick<ChatContactView, 'userId'>): ChatContactView {
    return {
        userId: partial.userId,
        conversationId: partial.conversationId ?? null,
        name: partial.name ?? partial.userId,
        path: partial.path ?? '',
        lastMessageAt: partial.lastMessageAt ?? '',
        preview: partial.preview ?? '',
        messages: partial.messages ?? [],
        unreadCount: partial.unreadCount ?? 0,
        markedUnread: partial.markedUnread ?? false,
        peerLastReadAt: partial.peerLastReadAt ?? null,
        active: false,
        group: partial.group ?? false,
    };
}

function bubble(id: string, fromUserId: string, createdAt: string, pending = false): ChatMessageView {
    return { id, fromUserId, toUserId: fromUserId === 'ada' ? 'me' : 'ada', text: id, createdAt, pending };
}

const now = new Date(2026, 11, 19, 15, 0, 0);
const todayRead = new Date(2026, 11, 19, 10, 42, 0).toISOString();
const yesterdayRead = new Date(2026, 11, 18, 22, 5, 0).toISOString();
const olderRead = new Date(2026, 11, 17, 9, 0, 0).toISOString();
const sentAt = new Date(2026, 11, 19, 10, 0, 0).toISOString();

test('read receipts say Delivered until the peer cursor passes the latest outgoing message', () => {
    assert.equal(formatReadReceiptStamp(todayRead, now), 'Read 10:42 AM');
    assert.equal(formatReadReceiptStamp(yesterdayRead, now), 'Read Yesterday');
    assert.equal(formatReadReceiptStamp(olderRead, now), 'Read Dec 17');

    assert.equal(readReceiptLabel({ messageCreatedAt: sentAt, peerLastReadAt: null, now }), 'Delivered');
    assert.equal(readReceiptLabel({ messageCreatedAt: sentAt, peerLastReadAt: new Date(2026, 11, 19, 9, 0, 0).toISOString(), now }), 'Delivered');
    assert.equal(readReceiptLabel({ messageCreatedAt: sentAt, peerLastReadAt: sentAt, now }), 'Read 10:00 AM');
    assert.equal(readReceiptLabel({ messageCreatedAt: sentAt, peerLastReadAt: todayRead, now }), 'Read 10:42 AM');
    assert.equal(readReceiptLabel({ messageCreatedAt: sentAt, peerLastReadAt: yesterdayRead, now }), 'Delivered');

    const olderSent = new Date(2026, 11, 18, 8, 0, 0).toISOString();
    assert.equal(readReceiptLabel({ messageCreatedAt: olderSent, peerLastReadAt: yesterdayRead, now }), 'Read Yesterday');
    assert.equal(readReceiptLabel({ messageCreatedAt: new Date(2026, 11, 16, 8, 0, 0).toISOString(), peerLastReadAt: olderRead, now }), 'Read Dec 17');

    const messages = [
        bubble('old-out', 'ada', new Date(2026, 11, 19, 9, 0, 0).toISOString()),
        bubble('incoming', 'me', new Date(2026, 11, 19, 9, 30, 0).toISOString()),
        bubble('latest', 'ada', sentAt),
        bubble('pending', 'ada', new Date(2026, 11, 19, 11, 0, 0).toISOString(), true),
    ];
    assert.equal(
        readReceiptForMessage({ messages, messageId: 'old-out', contactUserId: 'ada', peerLastReadAt: todayRead, now }),
        null,
    );
    assert.equal(
        readReceiptForMessage({ messages, messageId: 'incoming', contactUserId: 'ada', peerLastReadAt: todayRead, now }),
        null,
    );
    assert.equal(
        readReceiptForMessage({ messages, messageId: 'pending', contactUserId: 'ada', peerLastReadAt: todayRead, now }),
        null,
    );
    assert.equal(
        readReceiptForMessage({ messages, messageId: 'latest', contactUserId: 'ada', peerLastReadAt: todayRead, now }),
        'Read 10:42 AM',
    );
    assert.equal(
        readReceiptForMessage({ messages, messageId: 'latest', contactUserId: 'ada', peerLastReadAt: null, now }),
        'Delivered',
    );
    assert.equal(
        readReceiptForMessage({ messages, messageId: 'latest', contactUserId: 'ada', peerLastReadAt: todayRead, group: true, now }),
        null,
    );

    const mine = chatMessageView({
        id: 'latest',
        mine: true,
        contactKey: 'ada',
        callerId: 'me',
        body: 'On site',
        createdAt: sentAt,
    });
    assert.equal(mine.fromUserId, 'ada');
});

test('unread is a message count or a manual flag, and mark unread does not move the read cursor', () => {
    assert.equal(isChatUnread({ unreadCount: 0, markedUnread: false }), false);
    assert.equal(isChatUnread({ unreadCount: 2, markedUnread: false }), true);
    assert.equal(isChatUnread({ unreadCount: 0, markedUnread: true }), true);
    assert.equal(
        chatMenuUnreadTotal([
            { unreadCount: 0, markedUnread: true },
            { unreadCount: 2, markedUnread: false },
            { unreadCount: 0, markedUnread: false },
        ]),
        3,
    );

    const ada = contact({ userId: 'ada', conversationId: 'conv-ada', unreadCount: 2, peerLastReadAt: todayRead });
    const bea = contact({ userId: 'bea', conversationId: 'conv-bea' });
    const marked = applyChatReadMark([ada, bea], 'ada', true);
    assert.equal(marked[0]?.markedUnread, true);
    assert.equal(marked[0]?.unreadCount, 2);
    assert.equal(marked[0]?.peerLastReadAt, todayRead);
    assert.equal(isChatUnread(marked[0]!), true);
    assert.equal(marked[1]?.markedUnread, false);

    const read = applyChatReadMark(marked, 'ada', false);
    assert.equal(read[0]?.markedUnread, false);
    assert.equal(read[0]?.unreadCount, 0);
    assert.equal(isChatUnread(read[0]!), false);
    assert.equal(read[0]?.peerLastReadAt, todayRead);

    const held = 'conv-ada';
    assert.equal(
        shouldAutoMarkRead({ conversationId: held, openConversationId: held, heldConversationIds: [held] }),
        false,
    );
    assert.equal(
        shouldAutoMarkRead({ conversationId: held, openConversationId: held, heldConversationIds: [] }),
        true,
    );
    assert.equal(
        shouldAutoMarkRead({ conversationId: held, openConversationId: 'other', heldConversationIds: [] }),
        false,
    );

    const unreadRow = chatReadStateRow({
        kind: 'unread',
        tenantId: '00000000-0000-4000-8000-0000000000b1',
        conversationId: '00000000-0000-4000-8000-0000000000c1',
        userId: '00000000-0000-4000-8000-0000000000a1',
        peerUserId: '00000000-0000-4000-8000-0000000000a2',
    });
    assert.equal(unreadRow.marked_unread, true);
    assert.equal(unreadRow.peer_user_id, '00000000-0000-4000-8000-0000000000a2');
    assert.equal(Object.hasOwn(unreadRow, 'last_read_at'), false);
    assert.equal(Object.hasOwn(unreadRow, 'last_read_message_id'), false);

    const readRow = chatReadStateRow({
        kind: 'read',
        tenantId: '00000000-0000-4000-8000-0000000000b1',
        conversationId: '00000000-0000-4000-8000-0000000000c1',
        userId: '00000000-0000-4000-8000-0000000000a1',
        peerUserId: '00000000-0000-4000-8000-0000000000a2',
        lastReadMessageId: '00000000-0000-4000-8000-0000000000d1',
        lastReadAt: todayRead,
    });
    assert.equal(readRow.marked_unread, false);
    assert.equal(readRow.last_read_at, todayRead);
    assert.equal(readRow.last_read_message_id, '00000000-0000-4000-8000-0000000000d1');

    const viewer = '00000000-0000-4000-8000-0000000000a1';
    assert.equal(chatReadReceiptFilter(viewer), `peer_user_id=eq.${viewer}`);
    const parsed = peerReadFromRealtime({
        eventType: 'UPDATE',
        table: 'chat_read_state',
        new: {
            conversation_id: 'conv-ada',
            last_read_at: todayRead,
            tenant_id: '00000000-0000-4000-8000-0000000000b1',
            peer_user_id: viewer,
        },
    });
    assert.equal(parsed?.lastReadAt, todayRead);
    assert.equal(peerReadFromRealtime({ eventType: 'DELETE', table: 'chat_read_state', new: { conversation_id: 'conv-ada' } }), null);

    const applied = applyPeerReadReceipt([ada, bea], { conversationId: 'conv-ada', lastReadAt: todayRead, tenantId: '00000000-0000-4000-8000-0000000000b1' }, '00000000-0000-4000-8000-0000000000b1');
    assert.equal(applied[0]?.peerLastReadAt, todayRead);
    assert.equal(applied[1]?.peerLastReadAt, null);
    const ignored = applyPeerReadReceipt([ada], { conversationId: 'conv-ada', lastReadAt: olderRead, tenantId: '00000000-0000-4000-8000-0000000000b2' }, '00000000-0000-4000-8000-0000000000b1');
    assert.equal(ignored[0]?.peerLastReadAt, todayRead);
});

test('chat wires receipts, the unread dot, and the peer realtime filter without dropping the Vristo controls', () => {
    const chat = read('components/apps/chat/components-apps-chat.tsx');
    const actions = read('app/(defaults)/apps/chat/actions.ts');
    const migration = read('supabase/migrations/20261221200000_chat_read_receipts_and_unread.sql');
    const receipts = read('lib/chat/receipts.ts');

    assert.match(chat, /readReceiptForMessage/);
    assert.match(chat, /data-read-receipt/);
    assert.match(chat, /data-chat-unread="dot"/);
    assert.match(chat, /h-2\.5 w-2\.5 shrink-0 rounded-full bg-primary/);
    assert.match(chat, /Mark as Unread/);
    assert.match(chat, /Mark as Read/);
    assert.match(chat, /data-chat-read-action="menu"/);
    assert.match(chat, /stopReadAction/);
    assert.match(chat, /attachChatReadReceipts/);
    assert.match(chat, /chatMenuUnreadTotal/);
    assert.match(chat, /person\.unreadCount > 0/);
    assert.match(chat, /OnlineStatusDot/);
    assert.match(chat, /IconMenu/);
    assert.match(chat, /placeholder="Searching\.\.\."/);
    assert.match(chat, /selectUser\(person\)/);
    assert.match(chat, /heldUnreadRef/);
    assert.match(receipts, /event: 'INSERT'/);
    assert.match(receipts, /event: 'UPDATE'/);
    assert.match(receipts, /table: 'chat_read_state'/);
    assert.match(receipts, /peer_user_id=eq\./);

    assert.match(actions, /kind: 'unread'/);
    assert.match(actions, /kind: 'read'/);
    assert.match(actions, /eq\('peer_user_id', access\.userId\)/);
    assert.match(actions, /marked_unread/);

    assert.match(migration, /add column if not exists marked_unread boolean not null default false/i);
    assert.match(migration, /peer_user_id = \(SELECT auth\.uid\(\)\)/);
    assert.match(migration, /user_tenant_ids\(\)/);
    assert.match(migration, /is_chat_participant/);
    assert.match(migration, /pg_publication_tables/);
    assert.match(migration, /ALTER PUBLICATION supabase_realtime ADD TABLE public\.chat_read_state/);
    assert.match(migration, /REPLICA IDENTITY FULL/);
});
