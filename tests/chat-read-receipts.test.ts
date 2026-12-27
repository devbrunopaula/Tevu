import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

import { applyChatReadToNotices, planChatReadFromNotice, type ChatNoticeRow } from '../lib/chat/notice-sync';
import { chatMessageView, type ChatContactView, type ChatMessageView } from '../lib/chat/view';
import {
    applyChatReadMark,
    applyOwnChatRead,
    applyPeerReadReceipt,
    chatMenuUnreadTotal,
    chatReadReceiptFilter,
    chatReadStateRow,
    chatReadWriteForMark,
    conversationPreviewCheck,
    deliveryCheck,
    hasUnreadIncoming,
    isChatUnread,
    ownChatReadFilter,
    ownReadFromRealtime,
    peerReadFromRealtime,
    readReceiptForMessage,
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
        email: partial.email ?? '',
        role: partial.role ?? '',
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

const todayRead = new Date(2026, 11, 19, 10, 42, 0).toISOString();
const yesterdayRead = new Date(2026, 11, 18, 22, 5, 0).toISOString();
const olderRead = new Date(2026, 11, 17, 9, 0, 0).toISOString();
const sentAt = new Date(2026, 11, 19, 10, 0, 0).toISOString();

test('outgoing messages use inline ticks and never a second read timestamp', () => {
    assert.equal(deliveryCheck({ pending: true, createdAt: sentAt, peerLastReadAt: todayRead }), 'sending');
    assert.equal(deliveryCheck({ createdAt: sentAt, peerLastReadAt: null }), 'delivered');
    assert.equal(deliveryCheck({ createdAt: sentAt, peerLastReadAt: new Date(2026, 11, 19, 9, 0, 0).toISOString() }), 'delivered');
    assert.equal(deliveryCheck({ createdAt: sentAt, peerLastReadAt: sentAt }), 'read');
    assert.equal(deliveryCheck({ createdAt: sentAt, peerLastReadAt: todayRead }), 'read');
    assert.equal(deliveryCheck({ createdAt: sentAt, peerLastReadAt: yesterdayRead }), 'delivered');
    assert.equal(deliveryCheck({ createdAt: 'not-a-date', peerLastReadAt: todayRead }), 'delivered');

    const olderSent = new Date(2026, 11, 18, 8, 0, 0).toISOString();
    assert.equal(deliveryCheck({ createdAt: olderSent, peerLastReadAt: yesterdayRead }), 'read');
    assert.equal(deliveryCheck({ createdAt: new Date(2026, 11, 16, 8, 0, 0).toISOString(), peerLastReadAt: olderRead }), 'read');

    const messages = [
        bubble('old-out', 'ada', new Date(2026, 11, 19, 9, 0, 0).toISOString()),
        bubble('incoming', 'me', new Date(2026, 11, 19, 9, 30, 0).toISOString()),
        bubble('latest', 'ada', sentAt),
        bubble('pending', 'ada', new Date(2026, 11, 19, 11, 0, 0).toISOString(), true),
    ];
    assert.equal(readReceiptForMessage({ messages, messageId: 'old-out', contactUserId: 'ada', peerLastReadAt: todayRead }), 'read');
    assert.equal(readReceiptForMessage({ messages, messageId: 'incoming', contactUserId: 'ada', peerLastReadAt: todayRead }), null);
    assert.equal(readReceiptForMessage({ messages, messageId: 'pending', contactUserId: 'ada', peerLastReadAt: todayRead }), 'sending');
    assert.equal(readReceiptForMessage({ messages, messageId: 'latest', contactUserId: 'ada', peerLastReadAt: todayRead }), 'read');
    assert.equal(readReceiptForMessage({ messages, messageId: 'latest', contactUserId: 'ada', peerLastReadAt: null }), 'delivered');
    assert.equal(readReceiptForMessage({ messages, messageId: 'latest', contactUserId: 'ada', peerLastReadAt: null, group: true }), 'delivered');
    assert.equal(readReceiptForMessage({ messages, messageId: 'pending', contactUserId: 'ada', peerLastReadAt: null, group: true }), 'sending');

    const mine = chatMessageView({
        id: 'latest',
        mine: true,
        contactKey: 'ada',
        callerId: 'me',
        body: 'On site',
        createdAt: sentAt,
    });
    assert.equal(mine.fromUserId, 'ada');

    const ada = contact({
        userId: 'ada',
        messages,
        preview: 'latest',
        peerLastReadAt: todayRead,
    });
    assert.equal(conversationPreviewCheck(ada), 'sending');
    assert.equal(conversationPreviewCheck({ ...ada, messages: messages.slice(0, 3) }), 'read');
    assert.equal(conversationPreviewCheck({ ...ada, messages: messages.slice(0, 2), peerLastReadAt: null }), null);

    const chat = read('components/apps/chat/components-apps-chat.tsx');
    assert.match(chat, /#53BDEB/);
    assert.match(chat, /#8696A0/);
    assert.match(chat, /text-white-dark/);
    assert.match(chat, /aria-label=\{label\}/);
    assert.match(chat, /title=\{label\}/);
    assert.match(chat, /read \? 'Read'/);
    assert.match(chat, /data-read-receipt=\{state\}/);
    assert.match(chat, /mt-1 flex items-center justify-end gap-1 text-\[11px\] text-white-dark/);
    assert.match(chat, /ChatDeliveryChecks state=\{receipt\}/);
    assert.match(chat, /deliveryCheckLabel\(receipt\)/);
    assert.match(chat, /isLatestOutgoingMessage/);
    assert.match(chat, /conversationPreviewCheck/);
    assert.doesNotMatch(chat, /formatReadReceiptStamp/);
    assert.doesNotMatch(chat, /Read \{/);
    assert.doesNotMatch(read('lib/chat/receipts.ts'), /Read \$\{/);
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

    const scope = {
        tenantId: '00000000-0000-4000-8000-0000000000b1',
        conversationId: '00000000-0000-4000-8000-0000000000c1',
        userId: '00000000-0000-4000-8000-0000000000a1',
    };
    const caughtUp = chatReadWriteForMark({
        ...scope,
        peerUserId: '00000000-0000-4000-8000-0000000000a2',
        lastReadAt: todayRead,
        incomingCreatedAt: [sentAt],
        latestMessageId: '00000000-0000-4000-8000-0000000000d1',
        now: todayRead,
    });
    assert.equal(caughtUp.kind, 'clear');
    assert.equal(hasUnreadIncoming({ lastReadAt: todayRead, incomingCreatedAt: [sentAt] }), false);
    assert.equal(hasUnreadIncoming({ lastReadAt: null, incomingCreatedAt: [] }), false);
    assert.equal(hasUnreadIncoming({ lastReadAt: sentAt, incomingCreatedAt: [sentAt] }), false);
    const behind = chatReadWriteForMark({
        ...scope,
        peerUserId: null,
        lastReadAt: sentAt,
        incomingCreatedAt: [todayRead],
        latestMessageId: '00000000-0000-4000-8000-0000000000d1',
        now: todayRead,
    });
    assert.equal(behind.kind, 'read');
    if (behind.kind === 'read') {
        assert.equal(behind.lastReadAt, todayRead);
    }
    const cleared = chatReadStateRow(caughtUp);
    assert.equal(cleared.marked_unread, false);
    assert.equal(Object.hasOwn(cleared, 'last_read_at'), false);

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

    assert.equal(ownChatReadFilter(viewer), `user_id=eq.${viewer}`);
    const own = ownReadFromRealtime({
        eventType: 'UPDATE',
        table: 'chat_read_state',
        new: {
            conversation_id: 'conv-ada',
            marked_unread: false,
            last_read_at: todayRead,
            tenant_id: '00000000-0000-4000-8000-0000000000b1',
            user_id: viewer,
        },
    });
    assert.equal(own?.markedUnread, false);
    const clearedByEnvelope = applyOwnChatRead(
        [contact({ userId: 'ada', conversationId: 'conv-ada', unreadCount: 2, markedUnread: true })],
        own!,
        '00000000-0000-4000-8000-0000000000b1',
    );
    assert.equal(clearedByEnvelope[0]?.unreadCount, 0);
    assert.equal(clearedByEnvelope[0]?.markedUnread, false);
    const flagged = applyOwnChatRead(clearedByEnvelope, { ...own!, markedUnread: true }, '00000000-0000-4000-8000-0000000000b1');
    assert.equal(flagged[0]?.markedUnread, true);
    assert.equal(flagged[0]?.unreadCount, 0);
    const otherTenant = applyOwnChatRead(flagged, { ...own!, tenantId: '00000000-0000-4000-8000-0000000000b2', markedUnread: false }, '00000000-0000-4000-8000-0000000000b1');
    assert.equal(otherTenant[0]?.markedUnread, true);
});

test('chat notice sync stays inside the tenant, user, and conversation', () => {
    const tenantA = '00000000-0000-4000-8000-0000000000b1';
    const tenantB = '00000000-0000-4000-8000-0000000000b2';
    const ada = '00000000-0000-4000-8000-0000000000a1';
    const bea = '00000000-0000-4000-8000-0000000000a2';
    const convA = '00000000-0000-4000-8000-0000000000c1';
    const convB = '00000000-0000-4000-8000-0000000000c2';
    const notice = (partial: Partial<ChatNoticeRow> & Pick<ChatNoticeRow, 'id'>): ChatNoticeRow => ({
        id: partial.id,
        tenantId: partial.tenantId ?? tenantA,
        userId: partial.userId === undefined ? ada : partial.userId,
        type: partial.type ?? 'message',
        href: partial.href === undefined ? '/apps/chat' : partial.href,
        conversationId: partial.conversationId === undefined ? convA : partial.conversationId,
        read: partial.read ?? false,
        createdAt: partial.createdAt ?? sentAt,
    });
    const rows = [
        notice({ id: 'older', createdAt: sentAt }),
        notice({ id: 'newer', createdAt: todayRead }),
        notice({ id: 'other-chat', conversationId: convB }),
        notice({ id: 'mailbox', conversationId: null, href: '/apps/mailbox' }),
        notice({ id: 'other-user', userId: bea }),
        notice({ id: 'other-tenant', tenantId: tenantB }),
        notice({ id: 'billing', type: 'system', conversationId: null, href: null }),
    ];
    const read = applyChatReadToNotices(rows, { tenantId: tenantA, userId: ada, conversationId: convA }, true);
    assert.equal(read.find((row) => row.id === 'older')?.read, true);
    assert.equal(read.find((row) => row.id === 'newer')?.read, true);
    assert.equal(read.find((row) => row.id === 'other-chat')?.read, false);
    assert.equal(read.find((row) => row.id === 'mailbox')?.read, false);
    assert.equal(read.find((row) => row.id === 'other-user')?.read, false);
    assert.equal(read.find((row) => row.id === 'other-tenant')?.read, false);
    assert.equal(read.find((row) => row.id === 'billing')?.read, false);

    const unread = applyChatReadToNotices(
        read.map((row) => ({ ...row, read: true })),
        { tenantId: tenantA, userId: ada, conversationId: convA },
        false,
    );
    assert.equal(unread.find((row) => row.id === 'newer')?.read, false);
    assert.equal(unread.find((row) => row.id === 'older')?.read, true);
    assert.equal(unread.find((row) => row.id === 'mailbox')?.read, true);

    const base = {
        type: 'message' as const,
        conversationId: convA,
        userId: ada,
        tenantMatches: true,
        isParticipant: true,
        readChanged: true,
        hasUnreadIncoming: false,
    };
    assert.equal(planChatReadFromNotice({ ...base, read: true }), 'clear-flag');
    assert.equal(planChatReadFromNotice({ ...base, read: true, hasUnreadIncoming: true }), 'advance-cursor');
    assert.equal(planChatReadFromNotice({ ...base, read: false }), 'mark-unread');
    assert.equal(planChatReadFromNotice({ ...base, read: true, tenantMatches: false }), 'ignore');
    assert.equal(planChatReadFromNotice({ ...base, read: true, isParticipant: false }), 'ignore');
    assert.equal(planChatReadFromNotice({ ...base, read: true, conversationId: null }), 'ignore');
    assert.equal(planChatReadFromNotice({ ...base, read: true, readChanged: false }), 'ignore');
    assert.equal(planChatReadFromNotice({ ...base, read: true, type: 'system' }), 'ignore');
});

test('chat wires receipts, the unread dot, and the peer realtime filter without dropping the Vristo controls', () => {
    const chat = read('components/apps/chat/components-apps-chat.tsx');
    const actions = read('app/(defaults)/apps/chat/actions.ts');
    const migration = read('supabase/migrations/20261221200000_chat_read_receipts_and_unread.sql');
    const receipts = read('lib/chat/receipts.ts');

    assert.match(chat, /readReceiptForMessage/);
    assert.match(chat, /data-read-receipt/);
    assert.match(chat, /data-chat-unread="count"/);
    assert.match(chat, /data-chat-unread="dot"/);
    assert.match(chat, /items-center gap-1/);
    assert.match(chat, /data-chat-read-action="menu"/);
    assert.match(chat, /shrink-0/);
    assert.match(chat, /attachOwnChatRead/);
    assert.match(chat, /data-chat-composer-send=""/);
    assert.match(chat, /ChatComposerSendArrowIcon/);
    assert.match(chat, /IconPhone/);
    assert.match(chat, /IconMoodSmile/);
    assert.match(chat, /h-2\.5 w-2\.5 shrink-0 rounded-full bg-primary/);
    assert.match(chat, /Mark as Unread/);
    assert.match(chat, /Mark as Read/);
    assert.match(chat, /data-chat-read-action="menu"/);
    assert.match(chat, /stopReadAction/);
    assert.match(chat, /attachChatReadReceipts/);
    assert.match(chat, /person\.unreadCount > 0/);
    assert.match(chat, /OnlineStatusDot/);
    assert.match(chat, /data-chat-back/);
    assert.match(chat, /placeholder="Searching\.\.\."/);
    assert.match(chat, /selectUser\(person\)/);
    assert.match(chat, /heldUnreadRef/);
    assert.match(receipts, /event: 'INSERT'/);
    assert.match(receipts, /event: 'UPDATE'/);
    assert.match(receipts, /table: 'chat_read_state'/);
    assert.match(receipts, /peer_user_id=eq\./);

    assert.match(actions, /kind: 'unread'/);
    assert.match(actions, /kind: 'read'/);
    assert.match(actions, /chatReadWriteForMark/);
    assert.match(actions, /eq\('peer_user_id', access\.userId\)/);
    assert.match(actions, /marked_unread/);
    assert.doesNotMatch(actions, /from\('notifications'\)/);

    assert.match(migration, /add column if not exists marked_unread boolean not null default false/i);
    assert.match(migration, /peer_user_id = \(SELECT auth\.uid\(\)\)/);
    assert.match(migration, /user_tenant_ids\(\)/);
    assert.match(migration, /is_chat_participant/);
    assert.match(migration, /pg_publication_tables/);
    assert.match(migration, /ALTER PUBLICATION supabase_realtime ADD TABLE public\.chat_read_state/);
    assert.match(migration, /REPLICA IDENTITY FULL/);

    const sync = read('supabase/migrations/20261222100000_chat_notification_read_sync.sql').replace(/--.*$/gm, '');
    const notices = read('components/layouts/topbar-notices.tsx');
    const realtime = read('lib/notifications/realtime.ts');
    assert.match(sync, /conversation_id/);
    assert.match(sync, /sync_chat_notices_from_read_state/);
    assert.match(sync, /sync_chat_read_from_notice/);
    assert.match(sync, /chat_tenant_matches/);
    assert.match(sync, /NEW\.tenant_id/);
    assert.match(sync, /NEW\.user_id/);
    assert.match(sync, /marked_unread = false/);
    assert.match(sync, /read = true/);
    assert.match(sync, /read_at = NULL/);
    assert.match(sync, /'\/apps\/chat'/);
    assert.match(sync, /REVOKE ALL ON FUNCTION public\.sync_chat_notices_from_read_state\(\) FROM PUBLIC, anon, authenticated/);
    assert.match(sync, /REVOKE ALL ON FUNCTION public\.sync_chat_read_from_notice\(\) FROM PUBLIC, anon, authenticated/);
    assert.doesNotMatch(sync, /GRANT INSERT ON TABLE public\.notifications TO authenticated/);
    assert.doesNotMatch(sync, /CREATE FUNCTION public\.sync_chat_notices_from_read_state\(\)[\s\S]*row_security = off/);
    assert.doesNotMatch(sync, /CREATE FUNCTION public\.sync_chat_read_from_notice\(\)[\s\S]*row_security = off/);
    assert.match(notices, /attachTopbarNoticesRealtime/);
    assert.match(notices, /markReadThenDismiss/);
    assert.match(notices, /\/api\/notifications\/read[\s\S]*\/api\/notifications\/dismiss/);
    assert.match(notices, /openMessageFromNotice/);
    assert.match(notices, /IconMailDot/);
    assert.match(realtime, /event: 'UPDATE'/);
    assert.match(realtime, /Realtime drops DELETE events when a column filter is set/);
    assert.match(realtime, /table: 'notifications'/);
    assert.match(read('components/layouts/header.tsx'), /TopbarNotices/);
});

test('the gray conversation row opens the chat and the actions menu does not', () => {
    const chat = read('components/apps/chat/components-apps-chat.tsx');
    const start = chat.indexOf('filteredItems.map((person: ChatContactView)');
    const end = chat.indexOf('<ChatThreadRowsSkeleton');
    assert.ok(start !== -1 && end > start);
    const row = chat.slice(start, end);
    const openerEnd = row.indexOf('flex min-w-0 flex-1 items-center gap-2 p-2');
    assert.ok(openerEnd > 0);
    const opener = row.slice(0, openerEnd);

    assert.match(opener, /hover:bg-gray-100/);
    assert.match(opener, /cursor-pointer/);
    assert.match(opener, /role="button"/);
    assert.match(opener, /tabIndex=\{0\}/);
    assert.match(opener, /onMouseDown=\{/);
    assert.match(opener, /onClick=\{/);
    assert.match(opener, /onKeyDown=\{/);
    assert.match(opener, /selectUser\(person\)/);
    assert.match(opener, /event\.target !== event\.currentTarget/);
    assert.match(opener, /event\.key !== 'Enter' && event\.key !== ' '/);
    assert.doesNotMatch(opener, /<button/);

    assert.match(row, /<div className="flex min-w-0 flex-1 items-center gap-2 p-2">/);
    assert.doesNotMatch(row, /<button[\s\S]{0,500}selectUser\(person\)/);
    assert.match(row, /data-chat-read-action="menu"/);
    assert.match(row, /aria-label="Conversation actions"/);
    assert.match(row, /IconHorizontalDots/);
    assert.match(row, /data-chat-read-action="toggle"/);
    assert.match(row, /onMouseDown=\{stopReadAction\}/);
    assert.match(row, /stopReadAction\(event\)/);
    assert.match(row, /Mark as Read/);
    assert.match(row, /Mark as Unread/);
    assert.match(row, /OnlineStatusDot/);
    assert.match(row, /data-chat-unread="dot"/);
    assert.match(row, /data-chat-unread="count"/);
    assert.match(row, /ChatDeliveryChecks/);
    assert.match(chat, /const stopReadAction = \(event:[\s\S]*?event\.stopPropagation\(\)/);
});
