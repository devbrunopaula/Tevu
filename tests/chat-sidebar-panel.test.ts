import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { filterChatSidebarList, isChatSidebarThread } from '../lib/chat/sidebar-panel';
import type { ChatContactView } from '../lib/chat/view';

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

test('isChatSidebarThread includes groups and DMs with messages', () => {
    assert.equal(isChatSidebarThread(contact({ userId: 'g', group: true })), true);
    assert.equal(isChatSidebarThread(contact({ userId: 'a', lastMessageAt: '2026-12-20T12:00:00.000Z' })), true);
    assert.equal(
        isChatSidebarThread(
            contact({
                userId: 'b',
                messages: [{ id: 'm', fromUserId: 'b', toUserId: 'me', text: 'Hi', createdAt: '2026-12-20T12:00:00.000Z' }],
            }),
        ),
        true,
    );
    assert.equal(isChatSidebarThread(contact({ userId: 'c' })), false);
});

test('filterChatSidebarList scopes Chats vs Contacts and search', () => {
    const people = [
        contact({ userId: '1', name: 'Zoe', lastMessageAt: '2026-12-20T10:00:00.000Z' }),
        contact({ userId: '2', name: 'Ada' }),
        contact({ userId: '3', name: 'Group', group: true }),
    ];
    assert.deepEqual(
        filterChatSidebarList(people, 'chats', '').map((row) => row.userId),
        ['1', '3'],
    );
    assert.deepEqual(
        filterChatSidebarList(people, 'contacts', '').map((row) => row.userId),
        ['2', '1'],
    );
    assert.deepEqual(
        filterChatSidebarList(people, 'contacts', 'zo').map((row) => row.userId),
        ['1'],
    );
});

test('chat sidebar wires panels and places new message trigger on Chats only', () => {
    const chat = read('components/apps/chat/components-apps-chat.tsx');
    assert.match(chat, /ChatSidebarPanel/);
    assert.match(chat, /data-chat-sidebar-panel=/);
    assert.match(chat, /filterChatSidebarList/);
    assert.match(chat, /data-chat-new-message-trigger="chats"/);
    assert.doesNotMatch(chat, /data-chat-new-message-trigger="contacts"/);
    assert.doesNotMatch(chat, /data-chat-new-message-trigger="compose"/);
});