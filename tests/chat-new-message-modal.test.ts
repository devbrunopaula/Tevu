import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import {
    chatRoleBadgeClass,
    chatRoleBadgeLabel,
    chatTeammateMatchesQuery,
    filterChatNewMessageTeammates,
} from '../lib/chat/directory';
import type { ChatContactView } from '../lib/chat/view';

const root = process.cwd();

function read(relativePath: string) {
    return readFileSync(path.join(root, relativePath), 'utf8');
}

function teammate(partial: Partial<ChatContactView> & Pick<ChatContactView, 'userId'>): ChatContactView {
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

test('chatTeammateMatchesQuery filters by display name or email', () => {
    const person = teammate({ userId: 'a', name: 'Demo Dispatcher', email: 'dispatcher@tevu.app', role: 'dispatcher' });
    assert.equal(chatTeammateMatchesQuery('', person), true);
    assert.equal(chatTeammateMatchesQuery('demo', person), true);
    assert.equal(chatTeammateMatchesQuery('dispatcher@', person), true);
    assert.equal(chatTeammateMatchesQuery('owner', person), false);
});

test('filterChatNewMessageTeammates drops group threads and applies search', () => {
    const people = [
        teammate({ userId: '1', name: 'Ada', email: 'ada@tevu.app' }),
        teammate({ userId: '2', name: 'Group', group: true }),
        teammate({ userId: '3', name: 'Bruno', email: 'bruno@tevu.app' }),
    ];
    assert.equal(filterChatNewMessageTeammates(people, '').length, 2);
    assert.deepEqual(
        filterChatNewMessageTeammates(people, 'bruno').map((row) => row.userId),
        ['3'],
    );
});

test('chat role badges use Vristo outline styles', () => {
    assert.match(chatRoleBadgeClass('dispatcher'), /badge-outline-primary/);
    assert.match(chatRoleBadgeClass('accounting'), /badge-outline-info/);
    assert.match(chatRoleBadgeClass('driver'), /badge-outline-success/);
    assert.equal(chatRoleBadgeLabel('tenant_owner'), 'Owner');
    assert.equal(chatRoleBadgeLabel('accounting'), 'Accounting');
});

test('new message modal UI wiring and layout guardrails', () => {
    const modal = read('components/apps/chat/chat-new-message-modal.tsx');
    const chat = read('components/apps/chat/components-apps-chat.tsx');

    assert.match(modal, /DialogPanel/);
    assert.match(modal, /enterFrom="opacity-0 scale-95"/);
    assert.match(modal, /bg-\[black\]\/60/);
    assert.match(modal, /Search team members/);
    assert.match(modal, /Choose a teammate to start a conversation/);
    assert.match(modal, /btn btn-outline-danger/);
    assert.match(modal, /Start Chat/);
    assert.match(modal, /disabled=\{!selectedUserId\}/);
    assert.match(modal, /bg-primary\/\[0\.06\]/);
    assert.match(modal, /data-chat-teammate-selected/);
    assert.doesNotMatch(modal, /IconCaretRight|icon-caret-right/);

    assert.match(chat, /ChatNewMessageModal/);
    assert.match(chat, /data-chat-new-message-trigger="chats"/);
    assert.doesNotMatch(chat, /data-chat-new-message-trigger="contacts"/);
    assert.match(chat, /startChatFromNewMessageModal/);
});

test('loadChat supplies email and role for direct teammates', () => {
    const actions = read('app/(defaults)/apps/chat/actions.ts');
    assert.match(actions, /email: member\.email/);
    assert.match(actions, /role: \(member\.role/);
});