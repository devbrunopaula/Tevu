import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import {
    CHAT_SPLIT_MIN_WIDTH_PX,
    chatContactSidebarClass,
    chatThreadPaneClass,
    hasChatDeepLinkParams,
    isChatWideLayout,
    shouldAutoSelectFirstConversation,
} from '../lib/chat/entry-navigation';
import { chatDeepLink } from '../lib/chat/deep-link';

const root = process.cwd();

function read(relativePath: string) {
    return readFileSync(path.join(root, relativePath), 'utf8');
}

test('entry-navigation breakpoint matches Tailwind md split view', () => {
    assert.equal(CHAT_SPLIT_MIN_WIDTH_PX, 768);
    assert.equal(isChatWideLayout(767), false);
    assert.equal(isChatWideLayout(768), true);
});

test('shouldAutoSelectFirstConversation only on wide layout without deep link', () => {
    const base = {
        threadsReady: true,
        isWideLayout: true,
        openUserId: null as string | null,
        firstContactUserId: 'user-a',
        awaitingDeepLink: false,
    };
    assert.equal(shouldAutoSelectFirstConversation(base), true);
    assert.equal(shouldAutoSelectFirstConversation({ ...base, isWideLayout: false }), false);
    assert.equal(shouldAutoSelectFirstConversation({ ...base, openUserId: 'user-b' }), false);
    assert.equal(shouldAutoSelectFirstConversation({ ...base, firstContactUserId: null }), false);
    assert.equal(shouldAutoSelectFirstConversation({ ...base, awaitingDeepLink: true }), false);
    assert.equal(shouldAutoSelectFirstConversation({ ...base, threadsReady: false }), false);
});

test('chat pane classes encode mobile list-first and md docked split', () => {
    assert.match(chatContactSidebarClass(false), /max-md:flex max-md:w-full/);
    assert.match(chatContactSidebarClass(false), /md:w-80/);
    assert.match(chatContactSidebarClass(true), /max-md:hidden/);
    assert.match(chatThreadPaneClass(false), /max-md:hidden/);
    assert.doesNotMatch(chatThreadPaneClass(true), /max-md:hidden/);
});

test('deep link params are detected for notification entry', () => {
    assert.equal(hasChatDeepLinkParams(null, null), false);
    assert.equal(hasChatDeepLinkParams('a', null), true);
    assert.equal(hasChatDeepLinkParams(null, 'm'), true);
    const parsed = chatDeepLink('?contact=user-1&message=msg-1');
    assert.equal(hasChatDeepLinkParams(parsed.contactId, parsed.messageId), true);
});

test('chat UI drops hamburger drawer and uses back arrow plus md split', () => {
    const chat = read('components/apps/chat/components-apps-chat.tsx');
    assert.doesNotMatch(chat, /isShowChatMenu/);
    assert.doesNotMatch(chat, /IconMenu/);
    assert.match(chat, /data-chat-back/);
    assert.match(chat, /backToConversationList/);
    assert.match(chat, /chatContactSidebarClass/);
    assert.match(chat, /chatThreadPaneClass/);
    assert.match(chat, /shouldAutoSelectFirstConversation/);
    assert.match(chat, /max-md:hidden/);
    assert.match(read('lib/chat/entry-navigation.ts'), /md:w-80/);
    assert.doesNotMatch(chat, /Click User To Chat/);
    assert.match(chat, /No conversations yet/);
});