import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { test } from 'node:test';
import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Provider } from 'react-redux';
import { canAccessPath } from '../lib/auth/access';
import { applyIncomingChatMessage, appendOptimisticMessage, chatInsertFromRealtime, confirmSentMessage, countUnreadMessages, removePendingMessage, sortChatContacts } from '../lib/chat/live';
import { mailTeammateLabel, resolveMailboxRecipients, suggestMailboxTeammates, type MailTeammate } from '../lib/mailbox/directory';
import { onlineUserIdsFromPresence, presenceChannelName } from '../lib/presence/online';
import { NEUTRAL_AVATAR, chatAvatarSrc, chatMessageView, type ChatContactView } from '../lib/chat/view';
import { blankMailCompose, forwardMailCompose, mailboxSendInput, replyMailCompose } from '../lib/mailbox/compose';
import { COMMUNICATION_REALTIME_TABLES, communicationChannelName, communicationTenantFilter } from '../lib/communication/realtime';
import {
    MAIL_LABEL_NAMES,
    buildMailAttachmentPath,
    isMailAttachmentPath,
    mailTextPreview,
    parseRecipientList,
    sanitizeMailHtml,
    vristoFolder,
} from '../lib/mailbox/content';
import { MAILBOX_PATH, isMailboxMessagePath, mailboxMessagePath, messageNoticePath } from '../lib/mailbox/paths';
import store from '../store';

const root = process.cwd();

function read(relativePath: string) {
    return readFileSync(path.join(root, relativePath), 'utf8');
}

function reduxStore() {
    return 'getState' in store ? store : (store as { default: typeof store }).default;
}

function render(node: ReactNode) {
    return renderToStaticMarkup(createElement(Provider, { store: reduxStore() } as never, node));
}

const mailId = '00000000-0000-4000-8000-0000000000c3';

test('envelope links open the mailbox message and View All Activities opens the mailbox', () => {
    assert.equal(MAILBOX_PATH, '/apps/mailbox');
    assert.equal(mailboxMessagePath(mailId), `/apps/mailbox?mail=${mailId}`);
    assert.equal(isMailboxMessagePath(mailboxMessagePath(mailId)), true);
    assert.equal(messageNoticePath(`/apps/mailbox?mail=${mailId}`), `/apps/mailbox?mail=${mailId}`);
    assert.equal(messageNoticePath(null), '/apps/mailbox');
    assert.equal(messageNoticePath(''), '/apps/mailbox');
    assert.equal(messageNoticePath('   '), '/apps/mailbox');
    assert.equal(messageNoticePath('https://example.test/apps/mailbox'), '/apps/mailbox');
    assert.equal(messageNoticePath('/users/profile?tab=subscription'), '/users/profile?tab=subscription');

    const notices = read('components/layouts/topbar-notices.tsx');
    const header = read('components/layouts/header.tsx');
    assert.match(notices, /href="\/apps\/mailbox"/);
    assert.match(notices, /messageNoticePath\(item\.href\)/);
    assert.match(notices, /openMessage\(item\)/);
    assert.match(notices, /view_all_activities/);
    assert.doesNotMatch(header, /\/apps\/mailbox/);
    assert.doesNotMatch(header, /\/apps\/chat/);
});

test('the top bar keeps search, theme, language, envelope, bell, and avatar', () => {
    const header = read('components/layouts/header.tsx');
    const notices = read('components/layouts/topbar-notices.tsx');
    for (const marker of ['IconSearch', 'IconSun', 'IconMoon', 'languageList', 'AccountAvatar', 'data-topbar-item="profile"', 'data-topbar-item="theme"', '<TopbarNotices']) {
        assert.match(header, new RegExp(marker.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), marker);
    }
    assert.match(notices, /data-topbar-item="messages"[\s\S]*IconMailDot/);
    assert.match(notices, /data-topbar-item="alerts"[\s\S]*IconBellBing/);
    const sidebar = read('components/layouts/sidebar.tsx');
    for (const href of ['href="/"', 'href="/apps/chat"', 'href="/apps/mailbox"', 'href="/loads"', 'href="/apps/calendar"', 'href="/apps/todolist"', 'href="/users/profile"']) {
        assert.match(sidebar, new RegExp(href.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), href);
    }
    assert.equal(canAccessPath('driver', '/apps/chat'), true);
    assert.equal(canAccessPath('dispatcher', '/apps/mailbox'), true);
    assert.equal(canAccessPath('unassigned', '/apps/chat'), false);
    assert.equal(canAccessPath('unassigned', '/apps/mailbox'), false);
});

test('chat keeps the Vristo hamburger and mailbox uses the carrier labels', async () => {
    const chat = read('components/apps/chat/components-apps-chat.tsx');
    const mailbox = read('components/apps/mailbox/components-apps-mailbox.tsx');
    assert.match(chat, /const \[isShowChatMenu, setIsShowChatMenu\] = useState\(false\)/);
    assert.match(chat, /onClick=\{\(\) => setIsShowChatMenu\(!isShowChatMenu\)\}/);
    assert.match(chat, /xl:hidden/);
    assert.match(chat, /IconMenu/);
    const reactModule = createRequire(import.meta.url)('react') as { cache?: (fn: unknown) => unknown };
    if (typeof reactModule.cache !== 'function') {
        reactModule.cache = (fn) => fn;
    }
    const { default: ComponentsAppsChat } = await import('../components/apps/chat/components-apps-chat');
    const html = render(createElement(ComponentsAppsChat));
    assert.match(html, /xl:hidden/);
    assert.match(html, /Click User To Chat/);
    assert.match(html, /<button[^>]*class="[^"]*xl:hidden/);

    for (const label of ['Dispatch', 'Billing', 'Safety', 'Maintenance']) {
        assert.match(mailbox, new RegExp(`>\\s*${label}\\s*<`));
    }
    for (const removed of ['Personal', 'Work', 'Social', 'Private']) {
        assert.equal(new RegExp(`>\\s*${removed}\\s*<`).test(mailbox), false, removed);
    }
    assert.match(mailbox, /isShowMailMenu/);
    assert.equal(MAIL_LABEL_NAMES.dispatch, 'Dispatch');
    assert.equal(MAIL_LABEL_NAMES.billing, 'Billing');
    assert.equal(MAIL_LABEL_NAMES.safety, 'Safety');
    assert.equal(MAIL_LABEL_NAMES.maintenance, 'Maintenance');
    assert.doesNotMatch(`${chat}\n${mailbox}`, /stripe/i);
});

test('mail and chat helpers stay tenant scoped', () => {
    const tenantId = '00000000-0000-4000-8000-0000000000b1';
    const storagePath = buildMailAttachmentPath(tenantId, mailId, 'BOL 12.pdf', '00000000-0000-4000-8000-0000000000d1');
    assert.equal(storagePath.startsWith(`${tenantId}/`), true);
    assert.equal(isMailAttachmentPath(tenantId, storagePath), true);
    assert.equal(isMailAttachmentPath('00000000-0000-4000-8000-0000000000b2', storagePath), false);
    assert.equal(vristoFolder('sent'), 'sent_mail');
    assert.equal(vristoFolder('inbox'), 'inbox');
    assert.equal(mailTextPreview('<p>Hello <b>dispatch</b></p>'), 'Hello dispatch');
    assert.equal(sanitizeMailHtml('<p onclick="alert(1)">Hi</p><script>bad()</script>'), '<p>Hi</p>');
    for (const payload of ['<img src=x onerror=alert(1)>', '<svg/onload=alert(1)>', '<div onclick=alert(1)>Hi</div>', '<a href="&#106;avascript:alert(1)">x</a>', '<a href="javascript&#58;alert(1)">x</a>']) {
        const clean = sanitizeMailHtml(payload);
        assert.doesNotMatch(clean, /onerror|onload|javascript|alert/i, payload);
    }
    assert.equal(sanitizeMailHtml('<div onclick=alert(1)>Hi</div>'), '<div>Hi</div>');
    assert.equal(sanitizeMailHtml('<a href="https://carrier.example/bol">BOL</a>'), '<a href="https://carrier.example/bol">BOL</a>');
    assert.deepEqual(parseRecipientList('Ada@Carrier.test, ada@carrier.test; bob@carrier.test'), ['ada@carrier.test', 'bob@carrier.test']);
    const mine = chatMessageView({
        id: 'm1',
        mine: true,
        contactKey: 'person',
        callerId: 'me',
        body: 'On site',
        createdAt: '2026-12-19T15:00:00.000Z',
    });
    assert.equal(mine.fromUserId, 'person');
    assert.equal(mine.id, 'm1');
    assert.equal(mine.createdAt, '2026-12-19T15:00:00.000Z');
    const theirs = chatMessageView({ id: 'm2', mine: false, contactKey: 'person', callerId: 'me', body: 'Copy', createdAt: '2026-12-19T15:00:00.000Z' });
    assert.equal(theirs.fromUserId, 'me');
    assert.equal(theirs.createdAt, '2026-12-19T15:00:00.000Z');
    assert.equal(chatAvatarSrc('profile-1.jpeg'), '/assets/images/profile-1.jpeg');
    assert.equal(chatAvatarSrc('/brand/photo.png'), '/brand/photo.png');
    assert.equal(chatAvatarSrc(''), NEUTRAL_AVATAR);
    assert.equal(chatAvatarSrc(null), NEUTRAL_AVATAR);
    assert.equal(chatAvatarSrc('https://files.example/avatar.png'), 'https://files.example/avatar.png');
    assert.doesNotMatch(chatAvatarSrc(''), /profile-1\.jpeg|profile-34\.jpeg/);
    assert.deepEqual(COMMUNICATION_REALTIME_TABLES, ['chat_messages', 'chat_conversations', 'mail_messages', 'mail_recipients']);
    assert.equal(communicationTenantFilter(tenantId), `tenant_id=eq.${tenantId}`);
    assert.equal(communicationChannelName('user-1'), 'communication:user-1');
});

const originalMail = {
    id: 'row-1',
    mailId,
    email: 'ada@tevu.app',
    title: 'Re: Load 12',
    description: '<p>Original body</p><script>bad()</script>',
    firstName: 'Ada',
    lastName: 'Owner',
};

test('reply opens a blank body with the sender, a single Re: subject, and parent id', () => {
    const reply = replyMailCompose(originalMail, 'bruno@tevu.app');
    assert.equal(reply.to, 'ada@tevu.app');
    assert.equal(reply.title, 'Re: Load 12');
    assert.equal(reply.description, '');
    assert.equal(reply.displayDescription, '');
    assert.equal(reply.parentMailId, mailId);
    assert.equal(reply.type, null);
    assert.equal(reply.mailId, null);
    assert.equal(reply.file, null);
    assert.equal(replyMailCompose({ ...originalMail, title: 'Re: Re: Load 12' }, 'bruno@tevu.app').title, 'Re: Load 12');

    const sent = mailboxSendInput({
        to: reply.to,
        cc: 'bob@tevu.app',
        subject: reply.title,
        html: '<p>On it</p><img src=x onerror=alert(1)>',
        parentMailId: reply.parentMailId ?? '',
        draft: false,
        draftMailId: '',
    });
    assert.equal(sent.ok, true);
    if (!sent.ok) {
        return;
    }
    assert.equal(sent.subject, 'Re: Load 12');
    assert.deepEqual(sent.emails, ['ada@tevu.app', 'bob@tevu.app']);
    assert.equal(sent.html, '<p>On it</p>');
    assert.equal(sent.parentMailId, mailId);
    assert.equal(sent.asDraft, false);
    assert.equal(sent.draftMailId, null);
    assert.doesNotMatch(sent.html, /Original body|onerror|alert/i);
});

test('forward clears recipients, quotes the original under a blank note, and sends', () => {
    const source = { ...originalMail, title: 'Load 12' };
    const forward = forwardMailCompose(source, 'bruno@tevu.app');
    assert.equal(forward.to, '');
    assert.equal(forward.cc, '');
    assert.equal(forward.title, 'Fwd: Load 12');
    assert.equal(forwardMailCompose({ ...source, title: 'Fwd: Fwd: Load 12' }, 'bruno@tevu.app').title, 'Fwd: Load 12');
    assert.equal(forwardMailCompose({ ...source, title: 'Re: Load 12' }, 'bruno@tevu.app').title, 'Fwd: Re: Load 12');
    assert.equal(forward.parentMailId, mailId);
    assert.equal(forward.type, null);
    assert.match(forward.description, /^<p><br \/><\/p><blockquote>/);
    assert.match(forward.description, /Forwarded message/);
    assert.match(forward.description, /Original body/);
    assert.doesNotMatch(forward.description, /<script|onerror|alert/i);

    const missingRecipient = mailboxSendInput({
        to: forward.to,
        cc: '',
        subject: forward.title,
        html: forward.description,
        parentMailId: forward.parentMailId ?? '',
        draft: false,
        draftMailId: '',
    });
    assert.equal(missingRecipient.ok, false);

    const sent = mailboxSendInput({
        to: 'd@tevu.app, ada@tevu.app',
        cc: '',
        subject: forward.title,
        html: forward.description,
        parentMailId: forward.parentMailId ?? '',
        draft: false,
        draftMailId: '',
    });
    assert.equal(sent.ok, true);
    if (!sent.ok) {
        return;
    }
    assert.deepEqual(sent.emails, ['d@tevu.app', 'ada@tevu.app']);
    assert.equal(sent.parentMailId, mailId);
    assert.match(sent.html, /Forwarded message/);
    assert.match(sent.html, /^<p><br \/><\/p>/);
});

test('new message starts empty and the mailbox screen wires reply, forward, refresh, and the mobile tabs', () => {
    const blank = blankMailCompose('bruno@tevu.app');
    assert.equal(blank.to, '');
    assert.equal(blank.cc, '');
    assert.equal(blank.title, '');
    assert.equal(blank.description, '');
    assert.equal(blank.file, null);
    assert.equal(blank.parentMailId, null);
    assert.equal(blank.mailId, null);
    assert.equal(blank.type, null);

    const mailbox = read('components/apps/mailbox/components-apps-mailbox.tsx');
    assert.match(mailbox, /replyMailCompose/);
    assert.match(mailbox, /forwardMailCompose/);
    assert.match(mailbox, /blankMailCompose/);
    assert.doesNotMatch(mailbox, /defaultValue=\{params\.to\}/);
    assert.match(mailbox, /value=\{params\.to \|\| ''\}/);
    assert.match(mailbox, /MailRecipientInput/);
    assert.doesNotMatch(mailbox, /<datalist/);
    assert.match(mailbox, /const refreshMails = \(\) => \{[\s\S]*?refreshMailbox\(\)/);
    assert.match(mailbox, /animate-spin/);
    assert.match(mailbox, /New Message/);
    for (const label of ['Inbox', 'Marked', 'Sent', 'Spam', 'Drafts', 'Trash', 'Archive', 'New Meeting', 'Join a Meeting']) {
        assert.match(mailbox, new RegExp(label));
    }
    assert.doesNotMatch(mailbox, /setIsShowMailMenu\(!isShowMailMenu\)/);
    assert.match(mailbox, /overflow-y-auto/);
    assert.doesNotMatch(mailbox, /PerfectScrollbar/);
    const actions = read('app/(defaults)/apps/mailbox/actions.ts');
    assert.match(actions, /mailboxSendInput/);
    assert.match(actions, /p_parent_id: parentMailId/);
    assert.match(actions, /deliver_mail/);
});

function contact(partial: Partial<ChatContactView> & Pick<ChatContactView, 'userId'>): ChatContactView {
    return {
        userId: partial.userId,
        conversationId: partial.conversationId ?? null,
        name: partial.name ?? partial.userId,
        path: partial.path ?? 'https://files.example/ada.png',
        lastMessageAt: partial.lastMessageAt ?? '',
        preview: partial.preview ?? 'Start a conversation',
        messages: partial.messages ?? [],
        unreadCount: partial.unreadCount ?? 0,
        active: false,
        group: partial.group ?? false,
    };
}

test('chat send is optimistic and realtime inserts do not reload avatars or duplicate the message', () => {
    const viewerId = 'me';
    const ada = contact({ userId: 'ada', name: 'Ada' });
    const pendingAt = '2026-12-19T15:39:00.000Z';
    const withPending = appendOptimisticMessage([ada], {
        contactUserId: 'ada',
        viewerId,
        pendingId: 'pending:1',
        body: 'On site',
        createdAt: pendingAt,
    });
    assert.equal(withPending[0]?.messages.length, 1);
    assert.equal(withPending[0]?.messages[0]?.pending, true);
    assert.equal(withPending[0]?.messages[0]?.text, 'On site');
    assert.equal(withPending[0]?.path, 'https://files.example/ada.png');
    assert.equal(withPending[0]?.preview, 'On site');

    const rolledBack = removePendingMessage(withPending, 'ada', 'pending:1');
    assert.equal(rolledBack[0]?.messages.length, 0);
    assert.equal(rolledBack[0]?.path, 'https://files.example/ada.png');

    const confirmed = confirmSentMessage(withPending, {
        contactUserId: 'ada',
        viewerId,
        pendingId: 'pending:1',
        message: {
            id: 'server-1',
            conversationId: 'conv-1',
            senderId: viewerId,
            body: 'On site',
            createdAt: '2026-12-19T15:39:01.000Z',
        },
    });
    assert.equal(confirmed[0]?.conversationId, 'conv-1');
    assert.equal(confirmed[0]?.messages.length, 1);
    assert.equal(confirmed[0]?.messages[0]?.id, 'server-1');
    assert.equal(confirmed[0]?.messages[0]?.pending, false);
    assert.equal(confirmed[0]?.messages[0]?.createdAt, '2026-12-19T15:39:01.000Z');
    assert.equal(confirmed[0]?.path, 'https://files.example/ada.png');

    const echoed = applyIncomingChatMessage(confirmed, viewerId, {
        id: 'server-1',
        conversationId: 'conv-1',
        senderId: viewerId,
        body: 'On site',
        createdAt: '2026-12-19T15:39:01.000Z',
    });
    assert.equal(echoed[0]?.messages.length, 1);
    assert.equal(echoed[0]?.path, confirmed[0]?.path);

    const fromAda = applyIncomingChatMessage(echoed, viewerId, {
        id: 'server-2',
        conversationId: 'conv-1',
        senderId: 'ada',
        body: 'Copy',
        createdAt: '2026-12-19T15:40:00.000Z',
    });
    assert.equal(fromAda[0]?.messages.length, 2);
    assert.equal(fromAda[0]?.messages[1]?.text, 'Copy');
    assert.equal(fromAda[0]?.messages[1]?.fromUserId, viewerId);
    assert.equal(fromAda[0]?.path, 'https://files.example/ada.png');

    const parsed = chatInsertFromRealtime({
        eventType: 'INSERT',
        table: 'chat_messages',
        new: { id: 'server-2', conversation_id: 'conv-1', sender_id: 'ada', body: 'Copy', created_at: '2026-12-19T15:40:00.000Z' },
    });
    assert.equal(parsed?.id, 'server-2');
    assert.equal(chatInsertFromRealtime({ eventType: 'INSERT', table: 'mail_messages', new: { id: 'm' } }), null);
    assert.equal(chatInsertFromRealtime({ eventType: 'UPDATE', table: 'chat_messages', new: { id: 'server-2' } }), null);

    const actions = read('app/(defaults)/apps/chat/actions.ts');
    const chat = read('components/apps/chat/components-apps-chat.tsx');
    assert.doesNotMatch(actions, /formatChatClock/);
    assert.match(chat, /formatChatClock\(message\.createdAt\)/);
    assert.match(chat, /formatChatClock\(person\.lastMessageAt\)/);
    assert.match(chat, /appendOptimisticMessage/);
    assert.match(chat, /applyIncomingChatMessage/);
    assert.match(chat, /confirmSentMessage/);
    assert.doesNotMatch(chat, /onChange:\s*\(\)\s*=>\s*\{[\s\S]*refreshChat\(\)/);
    assert.match(chat, /xl:w-80/);
    assert.match(chat, /min-w-0/);
    assert.match(chat, /selectUser\(person\)/);
    assert.match(chat, /onClick=\{\(\) => setIsShowChatMenu\(!isShowChatMenu\)\}/);
    assert.match(chat, /markChatRead/);
    assert.match(chat, /person\.unreadCount/);
    assert.match(actions, /sortChatContacts/);
    assert.match(actions, /chat_read_state/);
    assert.match(actions, /countUnreadMessages/);
});

const teammates: MailTeammate[] = [
    { userId: 'disp', name: 'Demo Dispatcher', email: 'dispatcher@tevu.app', role: 'dispatcher' },
    { userId: 'drv', name: 'Sam Lee', email: 'sam@tevu.app', role: 'driver' },
    { userId: 'own', name: 'Ada Owner', email: 'ada@tevu.app', role: 'tenant_owner' },
];

test('typing dispatcher resolves to dispatcher@tevu.app and suggests that teammate', () => {
    const resolved = resolveMailboxRecipients('dispatcher', teammates);
    assert.equal(resolved.ok, true);
    if (!resolved.ok) {
        return;
    }
    assert.deepEqual(resolved.emails, ['dispatcher@tevu.app']);
    const suggestions = suggestMailboxTeammates('dispatcher', teammates);
    assert.equal(suggestions.length, 1);
    assert.equal(mailTeammateLabel(suggestions[0]!), 'Demo Dispatcher — dispatcher@tevu.app');
    const byRole = resolveMailboxRecipients('driver', teammates);
    assert.equal(byRole.ok, true);
    if (byRole.ok) {
        assert.deepEqual(byRole.emails, ['sam@tevu.app']);
    }
    const ambiguous = resolveMailboxRecipients('dispatcher', [
        ...teammates,
        { userId: 'disp2', name: 'Other Dispatcher', email: 'other.dispatch@tevu.app', role: 'dispatcher' },
    ]);
    assert.equal(ambiguous.ok, false);
    const mailbox = read('components/apps/mailbox/components-apps-mailbox.tsx');
    const field = read('components/apps/mailbox/recipient-field.tsx');
    assert.match(field, /mailTeammateLabel/);
    assert.match(mailbox, /teammates=\{directory\}/);
    assert.match(read('app/(defaults)/apps/mailbox/actions.ts'), /resolveMailboxRecipients/);
});

test('chat contacts sort by newest message and unread counts follow the read cursor', () => {
    const ada = contact({
        userId: 'ada',
        name: 'Ada',
        conversationId: 'conv-ada',
        lastMessageAt: '2026-12-19T12:00:00.000Z',
        unreadCount: 1,
    });
    const bea = contact({ userId: 'bea', name: 'Bea' });
    const cara = contact({ userId: 'cara', name: 'Cara' });
    const zoe = contact({
        userId: 'zoe',
        name: 'Zoe',
        lastMessageAt: '2026-12-19T18:00:00.000Z',
    });
    assert.deepEqual(sortChatContacts([cara, ada, bea, zoe]).map((person) => person.userId), ['zoe', 'ada', 'bea', 'cara']);

    const risen = appendOptimisticMessage([ada, bea], {
        contactUserId: 'bea',
        viewerId: 'me',
        pendingId: 'pending:bea',
        body: 'Newest',
        createdAt: '2026-12-19T19:00:00.000Z',
    });
    assert.deepEqual(risen.map((person) => person.userId), ['bea', 'ada']);
    assert.equal(risen[0]?.lastMessageAt, '2026-12-19T19:00:00.000Z');

    assert.equal(
        countUnreadMessages(
            [
                { senderId: 'ada', createdAt: '2026-12-19T12:00:00.000Z' },
                { senderId: 'me', createdAt: '2026-12-19T12:05:00.000Z' },
                { senderId: 'ada', createdAt: '2026-12-19T12:10:00.000Z' },
            ],
            'me',
            '2026-12-19T12:00:00.000Z',
        ),
        1,
    );
    assert.equal(
        countUnreadMessages(
            [
                { senderId: 'ada', createdAt: '2026-12-19T12:00:00.000Z' },
                { senderId: 'ada', createdAt: '2026-12-19T12:10:00.000Z' },
            ],
            'me',
            null,
        ),
        2,
    );

    const unread = applyIncomingChatMessage([ada], 'me', {
        id: 'server-9',
        conversationId: 'conv-ada',
        senderId: 'ada',
        body: 'Ping',
        createdAt: '2026-12-19T20:00:00.000Z',
    });
    assert.equal(unread[0]?.unreadCount, 2);
    const opened = applyIncomingChatMessage(unread, 'me', {
        id: 'server-10',
        conversationId: 'conv-ada',
        senderId: 'ada',
        body: 'Again',
        createdAt: '2026-12-19T20:01:00.000Z',
    }, { openContactUserId: 'ada' });
    assert.equal(opened[0]?.unreadCount, 0);
});

test('tenant presence collects online user ids for avatar dots across the app', () => {
    const tenant = '00000000-0000-4000-8000-0000000000b1';
    const ada = '00000000-0000-4000-8000-0000000000a1';
    const bruno = '00000000-0000-4000-8000-0000000000a2';
    assert.equal(presenceChannelName(tenant), `presence:tenant:${tenant}`);
    assert.deepEqual(
        onlineUserIdsFromPresence({
            [ada]: [{ user_id: ada }],
            [bruno]: [{ user_id: bruno }, { user_id: bruno }],
            guest: [{ user_id: 'not-a-user' }],
        }),
        [ada, bruno],
    );
    assert.match(read('app/(defaults)/layout.tsx'), /OnlineProvider/);
    assert.match(read('components/layouts/header.tsx'), /userId=\{userId\}/);
    assert.doesNotMatch(read('components/layouts/header.tsx'), /\/apps\/chat/);
    assert.match(read('components/account/account-avatar.tsx'), /OnlineStatusDot/);
    assert.match(read('components/presence/online-dot.tsx'), /bg-success/);
    assert.match(read('components/presence/online-dot.tsx'), /bg-emerald-500/);
    assert.match(read('components/presence/online-dot.tsx'), /bg-gray-400/);
    assert.match(read('components/presence/online-dot.tsx'), /data-presence=\{online \? 'online' : 'offline'\}/);
    assert.match(read('components/apps/chat/components-apps-chat.tsx'), /OnlineStatusDot/);
    assert.match(read('components/apps/mailbox/components-apps-mailbox.tsx'), /OnlineStatusDot/);
    assert.match(read('components/apps/mailbox/recipient-field.tsx'), /userId=\{member\.userId\}/);
    assert.match(read('components/layouts/topbar-notices.tsx'), /userId=\{item\.senderId\}/);
    assert.match(read('components/users/account-settings/components-users-account-settings-tabs.tsx'), /userId=\{profile\.userId\}/);
    assert.match(read('components/users/account-settings/avatar-editor.tsx'), /OnlineStatusDot/);
});
