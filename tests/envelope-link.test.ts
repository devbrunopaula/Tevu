import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { envelopeNoticeHref, mailboxDeepLinkId, messageIdsFromDedupe, resolveChatContact, shouldApplyChatDeepLink, shouldOpenMailboxDeepLink } from '../lib/notifications/envelope-link';

const sender = '00000000-0000-4000-8000-0000000000a1';
const recipient = '00000000-0000-4000-8000-0000000000a2';
const chatMessage = '00000000-0000-4000-8000-0000000000c4';
const mailMessage = '00000000-0000-4000-8000-0000000000c3';
const groupId = '00000000-0000-4000-8000-0000000000d1';

test('envelope links open the sender conversation and the mailbox message', () => {
    assert.deepEqual(messageIdsFromDedupe(`chat-message:${chatMessage}:${recipient}`), {
        chatMessageId: chatMessage,
        mailMessageId: null,
    });
    assert.deepEqual(messageIdsFromDedupe(`mail-message:${mailMessage}:${recipient}`), {
        chatMessageId: null,
        mailMessageId: mailMessage,
    });
    assert.deepEqual(messageIdsFromDedupe('trial-ending:sub_a:2026-12-19'), {
        chatMessageId: null,
        mailMessageId: null,
    });

    assert.equal(
        envelopeNoticeHref({
            href: '/apps/chat',
            senderId: sender,
            dedupeKey: `chat-message:${chatMessage}:${recipient}`,
        }),
        `/apps/chat?contact=${sender}&message=${chatMessage}`,
    );
    assert.equal(
        envelopeNoticeHref({
            href: '/apps/chat',
            metadata: { sender_user_id: sender, chat_message_id: chatMessage },
        }),
        `/apps/chat?contact=${sender}&message=${chatMessage}`,
    );
    assert.equal(envelopeNoticeHref({ href: '/apps/chat', senderId: sender, chatMessageId: chatMessage }), `/apps/chat?contact=${sender}&message=${chatMessage}`);
    assert.equal(envelopeNoticeHref({ href: '/apps/chat', senderId: sender }), `/apps/chat?contact=${sender}`);
    assert.equal(envelopeNoticeHref({ href: ' /apps/chat ' }), '/apps/chat');
    assert.equal(
        envelopeNoticeHref({
            href: `/apps/chat?contact=${sender}&message=${chatMessage}`,
        }),
        `/apps/chat?contact=${sender}&message=${chatMessage}`,
    );

    assert.equal(envelopeNoticeHref({ href: `/apps/mailbox?mail=${mailMessage}` }), `/apps/mailbox?message=${mailMessage}`);
    assert.equal(envelopeNoticeHref({ href: `/apps/mailbox?message=${mailMessage}` }), `/apps/mailbox?message=${mailMessage}`);
    assert.equal(
        envelopeNoticeHref({
            href: '/apps/mailbox',
            metadata: { mail_message_id: mailMessage },
        }),
        `/apps/mailbox?message=${mailMessage}`,
    );
    assert.equal(
        envelopeNoticeHref({
            href: '/apps/mailbox',
            dedupeKey: `mail-message:${mailMessage}:${recipient}`,
        }),
        `/apps/mailbox?message=${mailMessage}`,
    );
    assert.equal(envelopeNoticeHref({ href: '/apps/mailbox', metadata: { message_id: mailMessage } }), `/apps/mailbox?message=${mailMessage}`);
    assert.equal(envelopeNoticeHref({ href: null }), '/apps/mailbox');
    assert.equal(envelopeNoticeHref({ href: '' }), '/apps/mailbox');
    assert.equal(envelopeNoticeHref({ href: '   ' }), '/apps/mailbox');
    assert.equal(envelopeNoticeHref({ href: 'https://example.test/apps/mailbox' }), '/apps/mailbox');
    assert.equal(envelopeNoticeHref({ href: '/users/profile?tab=subscription' }), '/users/profile?tab=subscription');
    assert.equal(envelopeNoticeHref({ href: '/apps/chat', senderId: 'not-a-user', chatMessageId: '../admin' }), '/apps/chat');
});

test('chat query params select the thread that contains the message and do not reapply', () => {
    const contacts = [
        { userId: sender, conversationId: 'direct-1', messageIds: ['older'] },
        { userId: groupId, conversationId: groupId, messageIds: [chatMessage] },
    ];
    assert.deepEqual(resolveChatContact(contacts, { contactId: sender, messageId: chatMessage }), {
        userId: groupId,
        messageId: chatMessage,
    });
    assert.deepEqual(resolveChatContact(contacts, { contactId: sender, messageId: null }), {
        userId: sender,
        messageId: null,
    });
    assert.deepEqual(resolveChatContact(contacts, { contactId: groupId, messageId: null }), {
        userId: groupId,
        messageId: null,
    });
    assert.equal(resolveChatContact([], { contactId: sender, messageId: chatMessage }), null);
    assert.equal(resolveChatContact(contacts, { contactId: null, messageId: null }), null);

    const key = shouldApplyChatDeepLink({ contactId: sender, messageId: chatMessage, consumedKey: null });
    assert.equal(key, `${sender}:${chatMessage}`);
    assert.equal(shouldApplyChatDeepLink({ contactId: sender, messageId: chatMessage, consumedKey: key }), null);
    assert.equal(shouldApplyChatDeepLink({ contactId: null, messageId: null, consumedKey: null }), null);
    assert.equal(shouldApplyChatDeepLink({ contactId: recipient, messageId: chatMessage, consumedKey: key }), `${recipient}:${chatMessage}`);
});

test('mailbox query params open once so Back does not snap the message open again', () => {
    assert.equal(mailboxDeepLinkId(mailMessage, null), mailMessage);
    assert.equal(mailboxDeepLinkId(null, mailMessage), mailMessage);
    assert.equal(mailboxDeepLinkId(` ${mailMessage} `, 'other'), mailMessage);
    assert.equal(mailboxDeepLinkId('  ', ''), null);
    assert.equal(shouldOpenMailboxDeepLink(mailMessage, null), true);
    assert.equal(shouldOpenMailboxDeepLink(mailMessage, mailMessage), false);
    assert.equal(shouldOpenMailboxDeepLink(null, null), false);
});

test('the envelope row navigates, and chat and mailbox consume the query', () => {
    const root = process.cwd();
    const notices = readFileSync(path.join(root, 'components/layouts/topbar-notices.tsx'), 'utf8');
    const chat = readFileSync(path.join(root, 'components/apps/chat/components-apps-chat.tsx'), 'utf8');
    const mailbox = readFileSync(path.join(root, 'components/apps/mailbox/components-apps-mailbox.tsx'), 'utf8');
    const header = readFileSync(path.join(root, 'components/layouts/header.tsx'), 'utf8');

    assert.match(notices, /envelopeNoticeHref\(item\)/);
    assert.match(notices, /openMessage\(item\)/);
    assert.match(notices, /router\.push\(href/);
    assert.match(notices, /setOpen\(null\)/);
    assert.match(notices, /openMessageFromNotice\(item\)/);
    assert.match(notices, /markReadThenDismiss/);
    assert.match(notices, /envelopeMessageUsesClientNavigation/);
    assert.doesNotMatch(notices, /onPointerDown=/);
    assert.doesNotMatch(header, /\/apps\/chat/);
    assert.match(header, /href="\/apps\/mailbox"[^>]*data-topbar-item="inbox"/);

    assert.match(chat, /useSearchParams\(\)/);
    assert.match(chat, /params\.get\('contact'\)/);
    assert.match(chat, /params\.get\('message'\)/);
    assert.match(chat, /resolveChatContact\(/);
    assert.match(chat, /shouldApplyChatDeepLink\(/);
    assert.match(chat, /selectUserRef\.current\(person\)/);
    assert.match(chat, /setIsShowUserChat\(true\)/);
    assert.match(chat, /router\.replace\('\/apps\/chat'/);
    assert.match(chat, /data-chat-message=\{message\.id\}/);

    assert.match(mailbox, /mailboxDeepLinkId\(searchParams\.get\('message'\), searchParams\.get\('mail'\)\)/);
    assert.match(mailbox, /shouldOpenMailboxDeepLink\(requestedMailId, openedMail\.current\)/);
    assert.match(mailbox, /router\.replace\('\/apps\/mailbox'/);
    assert.match(mailbox, /leaveOpenedMail\(\)/);
});
