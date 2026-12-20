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
import {
    filterMailboxPickerMembers,
    mailLegalName,
    mailRoleLabel,
    mailTeammateLabel,
    mailTeammatesFromMembers,
    mailboxEmailsForIds,
    removeMailboxRecipient,
    resolveMailboxRecipients,
    selectMailboxRecipient,
    suggestMailboxTeammates,
    type MailTeammate,
} from '../lib/mailbox/directory';
import { MAIL_UNREAD_DOT_CLASS, applyMailboxReadState, inboxUnreadCount, mailRowClass, mailSenderClass, mailSubjectClass } from '../lib/mailbox/rows';
import { onlineUserIdsFromPresence, presenceChannelName } from '../lib/presence/online';
import { NEUTRAL_AVATAR, chatAvatarSrc, chatMessageView, formatChatClock, type ChatContactView } from '../lib/chat/view';
import { blankMailCompose, draftMailCompose, forwardMailAttribution, forwardMailBody, forwardMailCompose, mailboxSendInput, prefixedMailSubject, replyAllMailCompose, replyMailCompose } from '../lib/mailbox/compose';
import { communicationDisplayName } from '../lib/communication/display-name';
import { COMMUNICATION_REALTIME_TABLES, communicationChannelName, communicationTenantFilter } from '../lib/communication/realtime';
import {
    MAIL_LABEL_NAMES,
    buildMailAttachmentPath,
    isForwardedMailSubject,
    isMailAttachmentPath,
    mailLabelDotClass,
    mailTextPreview,
    parseRecipientList,
    sanitizeMailHtml,
    vristoFolder,
} from '../lib/mailbox/content';
import { CHAT_PATH, MAILBOX_PATH, isMailboxMessagePath, mailboxMessagePath, messageNoticePath } from '../lib/mailbox/paths';
import { formatMailboxListTime, formatMailboxOpenedStamp, formatMailboxRelativeTime } from '../lib/mailbox/time';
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
    assert.equal(CHAT_PATH, '/apps/chat');
    assert.equal(messageNoticePath('/apps/chat'), '/apps/chat');
    assert.equal(messageNoticePath(' /apps/chat '), '/apps/chat');
    assert.equal(messageNoticePath(`/apps/mailbox?mail=${mailId}`), `/apps/mailbox?mail=${mailId}`);
    assert.equal(messageNoticePath(null), '/apps/mailbox');
    assert.equal(messageNoticePath(''), '/apps/mailbox');
    assert.equal(messageNoticePath('   '), '/apps/mailbox');
    assert.equal(messageNoticePath('https://example.test/apps/mailbox'), '/apps/mailbox');
    assert.equal(messageNoticePath('/users/profile?tab=subscription'), '/users/profile?tab=subscription');

    const notices = read('components/layouts/topbar-notices.tsx');
    const header = read('components/layouts/header.tsx');
    assert.match(notices, /href="\/apps\/mailbox"/);
    assert.match(notices, /envelopeNoticeHref\(item\)/);
    assert.match(notices, /openMessage\(item\)/);
    assert.match(notices, /view_all_activities/);
    assert.match(header, /href="\/apps\/mailbox"[^>]*data-topbar-item="inbox"/);
    assert.doesNotMatch(header, /\/apps\/chat/);
});

test('the top bar keeps search, theme, language, envelope, bell, and avatar', () => {
    const header = read('components/layouts/header.tsx');
    const notices = read('components/layouts/topbar-notices.tsx');
    for (const marker of ['IconSearch', 'IconSun', 'IconMoon', 'languageList', 'AccountAvatar', 'data-topbar-item="settings"', 'data-topbar-item="theme"', '<TopbarNotices']) {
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

test('chat never seeds the signed-in viewer with a stock profile photo', () => {
    const chat = read('components/apps/chat/components-apps-chat.tsx');
    const chatAvatar = read('components/apps/chat/chat-avatar.tsx');
    const chatPage = read('app/(defaults)/apps/chat/page.tsx');
    assert.doesNotMatch(chat, /useState<ChatViewer>\(\{[^}]*profile-34\.jpeg/);
    assert.doesNotMatch(chat, /path:\s*'profile-\d+\.jpeg'/);
    assert.match(chat, /emptyChatViewer\(\)/);
    assert.match(chat, /ChatViewerAvatar/);
    assert.match(chat, /ChatPersonAvatar/);
    assert.match(chatAvatar, /animate-pulse rounded-full bg-slate-200 dark:bg-slate-700/);
    assert.match(chatAvatar, /initialsFromName/);
    assert.match(chatPage, /chatViewerFromSession/);
    assert.match(chatPage, /initialViewer/);
});

test('chat avatar shows a pulsing skeleton until the profile photo finishes loading', async () => {
    const chatAvatar = read('components/apps/chat/chat-avatar.tsx');
    assert.match(chatAvatar, /imageLoaded/);
    assert.match(chatAvatar, /imgRef/);
    assert.match(chatAvatar, /naturalWidth > 0/);
    assert.match(chatAvatar, /transition-opacity duration-150/);
    assert.match(chatAvatar, /opacity-0/);
    assert.match(chatAvatar, /opacity-100/);
    assert.match(chatAvatar, /onLoad=\{\(\) => setImageLoaded\(true\)\}/);
    assert.match(chatAvatar, /onError=\{\(\) => setImageFailed\(true\)\}/);
    assert.match(chatAvatar, /data-chat-avatar="skeleton"/);

    const reactModule = createRequire(import.meta.url)('react') as { cache?: (fn: unknown) => unknown };
    if (typeof reactModule.cache !== 'function') {
        reactModule.cache = (fn) => fn;
    }
    const { ChatPersonAvatar } = await import('../components/apps/chat/chat-avatar');
    const loadingHtml = render(createElement(ChatPersonAvatar, { name: 'Demo', path: '', loading: true, className: 'h-10 w-10' }));
    assert.match(loadingHtml, /data-chat-avatar="skeleton"/);
    assert.match(loadingHtml, /animate-pulse/);

    const initialsHtml = render(createElement(ChatPersonAvatar, { name: 'Ada Owner', path: '', className: 'h-10 w-10' }));
    assert.match(initialsHtml, /data-chat-avatar="initials"/);
    assert.doesNotMatch(initialsHtml, /NEUTRAL_AVATAR/);

    const pendingPhotoHtml = render(
        createElement(ChatPersonAvatar, { name: 'Ada Owner', path: 'https://cdn.example/photo.jpg', className: 'h-10 w-10' }),
    );
    assert.match(pendingPhotoHtml, /data-chat-avatar="skeleton"/);
    assert.match(pendingPhotoHtml, /opacity-0/);
});

test('chat uses list-first mobile navigation and mailbox uses the carrier labels', async () => {
    const chat = read('components/apps/chat/components-apps-chat.tsx');
    const mailbox = read('components/apps/mailbox/components-apps-mailbox.tsx');
    assert.doesNotMatch(chat, /isShowChatMenu/);
    assert.doesNotMatch(chat, /IconMenu/);
    assert.match(chat, /data-chat-back/);
    assert.match(read('lib/chat/entry-navigation.ts'), /md:w-80/);
    const reactModule = createRequire(import.meta.url)('react') as { cache?: (fn: unknown) => unknown };
    if (typeof reactModule.cache !== 'function') {
        reactModule.cache = (fn) => fn;
    }
    const { default: ComponentsAppsChat } = await import('../components/apps/chat/components-apps-chat');
    const html = render(createElement(ComponentsAppsChat));
    assert.match(html, /data-chat-contact-sidebar/);
    assert.match(html, /data-chat-threads="loading"/);
    assert.match(html, /data-chat-pane="loading"/);
    assert.doesNotMatch(chat, /Click User To Chat/);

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

test('dispatch category uses secondary purple; unread dot stays primary blue', () => {
    assert.equal(mailLabelDotClass('dispatch'), 'bg-secondary');
    assert.equal(mailLabelDotClass('billing'), 'bg-warning');
    assert.equal(mailLabelDotClass('safety'), 'bg-success');
    assert.equal(mailLabelDotClass('maintenance'), 'bg-danger');
    assert.equal(mailLabelDotClass('inbox'), '');
    assert.match(MAIL_UNREAD_DOT_CLASS, /bg-\[#4361ee\]/);
    assert.doesNotMatch(MAIL_UNREAD_DOT_CLASS, /secondary/);

    const mailbox = read('components/apps/mailbox/components-apps-mailbox.tsx');
    assert.match(mailbox, /mailLabelDotClass/);
    assert.match(mailbox, /btn-outline-secondary[\s\S]*selectedTab === 'dispatch'/);
    assert.doesNotMatch(mailbox, /mail\.group === 'dispatch' && 'bg-primary'/);
    assert.match(mailbox, /setGroup\('dispatch'\)[\s\S]*bg-secondary/);
    for (const icon of ['IconUser', 'IconMessage2', 'IconUsers', 'IconTag']) {
        assert.match(mailbox, new RegExp(`${icon} className="[^"]*shrink-0`));
    }
    assert.match(mailbox, /btn-outline-secondary flex max-md:w-full max-md:items-center max-md:justify-center max-md:gap-1\.5 max-md:whitespace-nowrap/);
    assert.match(mailbox, /btn-outline-danger flex max-md:w-full max-md:items-center max-md:justify-center max-md:gap-1\.5 max-md:whitespace-nowrap[\s\S]*IconTag className="h-5 w-5 shrink-0/);
    assert.match(mailbox, /grid w-full grid-cols-2 gap-2 md:w-auto md:grid-cols-4 md:gap-3/);
    assert.match(mailbox, /flex flex-col flex-wrap items-center justify-between px-4 pb-4 md:flex-row xl:w-auto/);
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
    for (const payload of [
        '<img src=x onerror=alert(1)>',
        '<svg/onload=alert(1)>',
        '<div onclick=alert(1)>Hi</div>',
        '<a href="&#106;avascript:alert(1)">x</a>',
        '<a href="javascript&#58;alert(1)">x</a>',
    ]) {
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
    assert.deepEqual(COMMUNICATION_REALTIME_TABLES, ['chat_messages', 'chat_message_reactions', 'chat_conversations', 'mail_messages', 'mail_recipients']);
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

test('reply selects the sender, quotes the previous message, and keeps a single Re: subject', () => {
    const reply = replyMailCompose({ ...originalMail, date: '2026-12-19T15:00:00.000Z' }, 'bruno@tevu.app');
    assert.equal(reply.to, 'ada@tevu.app');
    assert.equal(reply.cc, '');
    assert.equal(reply.title, 'Re: Load 12');
    assert.match(reply.description, /<p><br\s*\/?><\/p>/);
    assert.match(reply.description, /----------/);
    assert.match(reply.description, /Ada Owner wrote:/);
    assert.match(reply.description, /<blockquote>/);
    assert.match(reply.description, /Original body/);
    assert.doesNotMatch(reply.description, /<script|onerror|alert/i);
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

test('forward subject keeps a single Fwd prefix and the attribution block names the original sender', () => {
    assert.equal(prefixedMailSubject('Fwd', 'Load 12'), 'Fwd: Load 12');
    assert.equal(prefixedMailSubject('Fwd', 'Fwd: Fwd: Load 12'), 'Fwd: Load 12');
    assert.equal(prefixedMailSubject('Fwd', 'fwd: load 12'), 'Fwd: load 12');
    assert.equal(isForwardedMailSubject('Fwd: Load 12'), true);
    assert.equal(isForwardedMailSubject('fwd: x'), true);
    assert.equal(isForwardedMailSubject('Re: Load 12'), false);

    const source = { ...originalMail, title: 'Load 12', date: '2026-12-19T15:00:00.000Z' };
    const attribution = forwardMailAttribution(source);
    assert.match(attribution.from, /Ada Owner/);
    assert.match(attribution.from, /&lt;ada@tevu\.app&gt;/);
    assert.equal(attribution.subject, 'Load 12');
    assert.match(attribution.date, /2026/);

    const body = forwardMailBody(source);
    assert.match(body, /Forwarded message/);
    assert.match(body, /<p>From: Ada Owner &lt;ada@tevu\.app&gt;<\/p>/);
    assert.match(body, /<p>Subject: Load 12<\/p>/);
    assert.match(body, /<blockquote>/);
    assert.match(body, /Original body/);
    assert.doesNotMatch(body, /wrote:/);
    assert.doesNotMatch(body, /<script|onerror|alert/i);

    const members: MailTeammate[] = [
        { userId: 'sender-ada', email: 'ada@tevu.app', name: 'Ada Owner', role: 'owner', avatarUrl: null, online: false },
        { userId: 'viewer-bruno', email: 'bruno@tevu.app', name: 'Demo BCO', role: 'owner', avatarUrl: null, online: false },
    ];
    const sentRow = {
        ...source,
        senderId: 'sender-ada',
        senderName: 'Ada Owner',
        firstName: 'Dispatch',
        lastName: 'Desk',
        email: 'dispatch@tevu.app',
    };
    const sentAttribution = forwardMailAttribution(sentRow, members);
    assert.match(sentAttribution.from, /Ada Owner/);
    assert.match(sentAttribution.from, /ada@tevu\.app/);
    assert.doesNotMatch(sentAttribution.from, /Dispatch/);
});

test('forward clears recipients, quotes the original under a blank note, and sends', () => {
    const source = { ...originalMail, title: 'Load 12', date: '2026-12-19T15:00:00.000Z' };
    const forward = forwardMailCompose(source, 'bruno@tevu.app');
    assert.equal(forward.to, '');
    assert.equal(forward.cc, '');
    assert.equal(forward.title, 'Fwd: Load 12');
    assert.equal(forwardMailCompose({ ...source, title: 'Fwd: Fwd: Load 12' }, 'bruno@tevu.app').title, 'Fwd: Load 12');
    assert.equal(forwardMailCompose({ ...source, title: 'Re: Load 12' }, 'bruno@tevu.app').title, 'Fwd: Re: Load 12');
    assert.equal(forward.parentMailId, mailId);
    assert.equal(forward.type, null);
    assert.match(forward.description, /<p><br\s*\/?><\/p>/);
    assert.match(forward.description, /Forwarded message/);
    assert.match(forward.description, /From: Ada Owner/);
    assert.match(forward.description, /<blockquote>/);
    assert.match(forward.description, /Original body/);
    assert.doesNotMatch(forward.description, /wrote:/);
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
    assert.match(sent.html, /<blockquote>/);
    assert.match(sent.html, /^<p><br\s*\/?><\/p>/);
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
    assert.match(mailbox, /isForwardedMailSubject/);
    assert.match(mailbox, /Forwarded/);
    assert.match(mailbox, /blankMailCompose/);
    assert.doesNotMatch(mailbox, /defaultValue=\{params\.to\}/);
    assert.match(mailbox, /MailRecipientPicker/);
    assert.match(mailbox, /Select recipient\.\.\./);
    assert.match(mailbox, /Add Cc\.\.\./);
    assert.match(mailbox, /replyAllMailCompose/);
    assert.doesNotMatch(mailbox, /placeholder="Enter To"|placeholder="Enter Cc"/);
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
    assert.match(actions, /p_parent_id: input\.parentMailId/);
    assert.match(actions, /deliver_mail/);
});

function contact(partial: Partial<ChatContactView> & Pick<ChatContactView, 'userId'>): ChatContactView {
    return {
        userId: partial.userId,
        conversationId: partial.conversationId ?? null,
        name: partial.name ?? partial.userId,
        email: partial.email ?? '',
        role: partial.role ?? '',
        path: partial.path ?? 'https://files.example/ada.png',
        lastMessageAt: partial.lastMessageAt ?? '',
        preview: partial.preview ?? 'Start a conversation',
        messages: partial.messages ?? [],
        unreadCount: partial.unreadCount ?? 0,
        markedUnread: partial.markedUnread ?? false,
        peerLastReadAt: partial.peerLastReadAt ?? null,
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
    assert.match(read('lib/chat/entry-navigation.ts'), /md:w-80/);
    assert.match(chat, /chatContactSidebarClass/);
    assert.match(chat, /min-w-0/);
    assert.match(chat, /selectUser\(person\)/);
    assert.match(chat, /markChatRead/);
    assert.match(chat, /person\.unreadCount/);
    assert.match(actions, /sortChatContacts/);
    assert.match(actions, /chat_read_state/);
    assert.match(actions, /countUnreadMessages/);
});

test('clicking the gray conversation row selects it and the actions menu stops propagation', () => {
    const chat = read('components/apps/chat/components-apps-chat.tsx');
    const start = chat.indexOf('filteredItems.map((person: ChatContactView)');
    const end = chat.indexOf('<ChatThreadRowsSkeleton');
    assert.ok(start !== -1 && end > start);
    const row = chat.slice(start, end);
    const opener = row.slice(0, row.indexOf('flex min-w-0 flex-1 items-center gap-2 p-2'));

    assert.match(opener, /cursor-pointer[\s\S]*hover:bg-gray-100/);
    assert.match(opener, /role="button"/);
    assert.match(opener, /tabIndex=\{0\}/);
    assert.match(opener, /onMouseDown=\{[\s\S]*selectUser\(person\)/);
    assert.match(opener, /onClick=\{[\s\S]*selectUser\(person\)/);
    assert.match(opener, /onKeyDown=\{[\s\S]*event\.key !== 'Enter' && event\.key !== ' '[\s\S]*selectUser\(person\)/);
    assert.match(opener, /event\.target !== event\.currentTarget/);
    assert.doesNotMatch(opener, /<button/);
    assert.match(row, /data-chat-read-action="menu"[\s\S]*onMouseDown=\{stopReadAction\}/);
    assert.match(row, /data-chat-read-action="toggle"[\s\S]*onMouseDown=\{stopReadAction\}[\s\S]*stopReadAction\(event\)/);
    assert.match(chat, /event\.stopPropagation\(\)/);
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
    assert.equal(mailRoleLabel(suggestions[0]!.role), 'Dispatcher');
    const byRole = resolveMailboxRecipients('driver', teammates);
    assert.equal(byRole.ok, true);
    if (byRole.ok) {
        assert.deepEqual(byRole.emails, ['sam@tevu.app']);
    }
    const ambiguous = resolveMailboxRecipients('dispatcher', [...teammates, { userId: 'disp2', name: 'Other Dispatcher', email: 'other.dispatch@tevu.app', role: 'dispatcher' }]);
    assert.equal(ambiguous.ok, false);
    const mailbox = read('components/apps/mailbox/components-apps-mailbox.tsx');
    const field = read('components/apps/mailbox/recipient-field.tsx');
    assert.match(field, /mailRoleLabel/);
    assert.match(field, /Search people/);
    assert.match(field, /type="search"/);
    assert.doesNotMatch(field, /type="email"/);
    assert.match(mailbox, /teammates=\{directory\}/);
    assert.match(read('app/(defaults)/apps/mailbox/actions.ts'), /resolveMailboxRecipients/);
    assert.match(read('app/(defaults)/apps/mailbox/actions.ts'), /mailboxRpcRecipientIds/);
});

test('communicationDisplayName prefers display_name and falls back to full_name then email', () => {
    assert.equal(communicationDisplayName('Bruno', 'Demo BCO Owner', 'bruno@tevu.app'), 'Bruno');
    assert.equal(communicationDisplayName('  ', 'Ada Owner', 'ada@tevu.app'), 'Ada Owner');
    assert.equal(communicationDisplayName(null, '   ', 'sam@tevu.app'), 'sam@tevu.app');
    assert.equal(mailLegalName('Demo Owner', 'owner@tevu.app', 'Bruno'), 'Bruno');
});

test('the recipient picker uses the preferred name, filters teammates, and restores To and Cc', () => {
    const withNickname = mailTeammatesFromMembers([
        { user_id: 'own', full_name: 'Ada Lovelace', email: 'Ada@Tevu.app', role: 'tenant_owner', display_name: 'Addy' },
        { user_id: 'blank', full_name: '   ', email: 'sam@tevu.app', role: 'driver', display_name: 'Sammy' },
    ]);
    assert.equal(withNickname[0]?.name, 'Addy');
    assert.equal(withNickname[0]?.email, 'ada@tevu.app');
    assert.equal(mailRoleLabel(withNickname[0]?.role), 'Owner');
    assert.equal(withNickname.find((member) => member.userId === 'blank')?.name, 'Sammy');
    assert.equal(mailLegalName('  ', 'sam@tevu.app'), 'sam@tevu.app');
    assert.equal(withNickname.some((member) => member.name === 'Ada Lovelace'), false);

    const directorySql = read('supabase/migrations/20261226130000_prefer_display_name_in_communication.sql');
    assert.match(directorySql, /profile\.display_name/);
    assert.match(directorySql, /profile\.full_name/);
    assert.match(directorySql, /list_tenant_members/);
    assert.match(directorySql, /mail_counterparties/);

    const visible = filterMailboxPickerMembers('', teammates, ['own']);
    assert.deepEqual(
        visible.map((member) => member.userId),
        ['disp', 'drv'],
    );
    assert.equal(filterMailboxPickerMembers('owner', teammates, [])[0]?.userId, 'own');
    assert.equal(filterMailboxPickerMembers('sam', teammates, ['drv']).length, 0);
    assert.deepEqual(selectMailboxRecipient(['drv'], 'disp', 'multiple'), ['drv', 'disp']);
    assert.deepEqual(selectMailboxRecipient(['drv'], 'own', 'single'), ['own']);
    assert.deepEqual(removeMailboxRecipient(['drv', 'disp'], 'drv'), ['disp']);
    assert.equal(mailboxEmailsForIds(['own', 'drv'], teammates), 'ada@tevu.app, sam@tevu.app');

    const draft = draftMailCompose(
        {
            id: 'row-draft',
            mailId,
            title: 'Parking',
            description: '<p>Hold</p>',
            displayDescription: 'Hold',
            toUserIds: ['own'],
            ccUserIds: ['drv', 'disp'],
            senderId: 'me',
        },
        'bruno@tevu.app',
        teammates,
    );
    assert.equal(draft.to, 'ada@tevu.app');
    assert.equal(draft.toUserId, 'own');
    assert.equal(draft.cc, 'sam@tevu.app, dispatcher@tevu.app');
    assert.deepEqual(draft.ccUserIds, ['drv', 'disp']);
    assert.equal(draft.type, 'draft');
    assert.equal(draft.description, '<p>Hold</p>');

    const replyAll = replyAllMailCompose(
        {
            ...originalMail,
            date: '2026-12-19T15:00:00.000Z',
            senderId: 'own',
            toUserIds: ['disp'],
            ccUserIds: ['drv'],
        },
        'bruno@tevu.app',
        teammates,
    );
    assert.equal(replyAll.to, 'ada@tevu.app');
    assert.equal(replyAll.toUserId, 'own');
    assert.equal(replyAll.cc, 'dispatcher@tevu.app, sam@tevu.app');
    assert.match(replyAll.description, /Ada Owner wrote:/);
    assert.match(replyAll.description, /<blockquote>/);
    assert.equal(replyAll.type, null);

    const self = replyMailCompose({ ...originalMail, email: 'bruno@tevu.app', senderId: 'me' }, 'bruno@tevu.app', teammates);
    assert.equal(self.to, '');
    assert.equal(self.toUserId, null);
});

test('inbox badge counts unread rows and read state updates in place', () => {
    const rows = [
        { id: 'a', type: 'inbox', isUnread: true },
        { id: 'b', type: 'inbox', isUnread: false },
        { id: 'c', type: 'draft', isUnread: true },
    ];
    assert.equal(inboxUnreadCount(rows), 1);
    const markedRead = applyMailboxReadState(rows, ['a'], false);
    assert.equal(markedRead[0]?.isUnread, false);
    assert.equal(inboxUnreadCount(markedRead), 0);
    const unread = applyMailboxReadState(markedRead, ['b'], true);
    assert.equal(unread[1]?.isUnread, true);
    assert.equal(inboxUnreadCount(unread), 1);
    assert.match(mailRowClass(true), /bg-white/);
    assert.match(mailRowClass(true), /dark:bg-\[#1b2e4b\]/);
    assert.match(mailRowClass(false), /bg-\[#f4f6f9\]/);
    assert.match(mailRowClass(false), /dark:bg-\[#0e1726\]\/40/);
    assert.match(mailSenderClass(true), /font-bold/);
    assert.match(mailSubjectClass(false), /font-normal/);

    const mailbox = read('components/apps/mailbox/components-apps-mailbox.tsx');
    const actions = read('app/(defaults)/apps/mailbox/actions.ts');
    const css = read('styles/tailwind.css');
    assert.match(mailbox, /inboxUnreadCount/);
    assert.match(mailbox, /setPagedMails\(apply\)/);
    assert.match(mailbox, /data-inbox-unread/);
    assert.match(mailbox, /inboxUnread > 0/);
    assert.match(mailbox, /MAIL_UNREAD_DOT_CLASS/);
    assert.match(mailbox, /bg-\[#4361ee\]|MAIL_UNREAD_DOT_CLASS/);
    assert.match(actions, /read: input\.isRead/);
    assert.match(actions, /read_at: input\.isRead \? new Date\(\)\.toISOString\(\) : null/);
    assert.match(read('tailwind.config.js'), /\.\/lib\/\*\*\/\*\.\{js,ts,jsx,tsx\}/);
    assert.match(css, /min-height: 200px/);
    assert.match(css, /min-height: 240px/);
    assert.match(css, /\.ql-editor/);
    assert.match(mailbox, /mailbox-compose/);
    assert.match(mailbox, /Reply All/);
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
    assert.deepEqual(
        sortChatContacts([cara, ada, bea, zoe]).map((person) => person.userId),
        ['zoe', 'ada', 'bea', 'cara'],
    );

    const risen = appendOptimisticMessage([ada, bea], {
        contactUserId: 'bea',
        viewerId: 'me',
        pendingId: 'pending:bea',
        body: 'Newest',
        createdAt: '2026-12-19T19:00:00.000Z',
    });
    assert.deepEqual(
        risen.map((person) => person.userId),
        ['bea', 'ada'],
    );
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
    const opened = applyIncomingChatMessage(
        unread,
        'me',
        {
            id: 'server-10',
            conversationId: 'conv-ada',
            senderId: 'ada',
            body: 'Again',
            createdAt: '2026-12-19T20:01:00.000Z',
        },
        { openContactUserId: 'ada' },
    );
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
    assert.doesNotMatch(read('components/users/account-settings/avatar-editor.tsx'), /OnlineStatusDot/);
});

test('a chat message notifies every other participant and the envelope opens chat', () => {
    const migration = read('supabase/migrations/20261221180000_notify_chat_messages.sql').replace(/--.*$/gm, '');
    const chatActions = read('app/(defaults)/apps/chat/actions.ts');
    const notices = read('components/layouts/topbar-notices.tsx');
    const realtime = read('lib/notifications/realtime.ts');

    assert.match(migration, /CREATE OR REPLACE FUNCTION public\.notify_chat_message\(\)/);
    assert.match(migration, /SECURITY DEFINER/);
    assert.match(migration, /SET row_security = off/);
    assert.match(migration, /INSERT INTO public\.notifications/);
    assert.match(migration, /'message'/);
    assert.match(migration, /'\/apps\/chat'/);
    assert.match(migration, /sender_id/);
    assert.match(migration, /user_id IS DISTINCT FROM NEW\.sender_id/);
    assert.match(migration, /conversation_title/);
    assert.match(migration, /sender_name/);
    assert.match(migration, /trg_chat_messages_notify/);
    assert.match(migration, /AFTER INSERT ON public\.chat_messages/);
    assert.match(migration, /REVOKE ALL ON FUNCTION public\.notify_chat_message\(\) FROM PUBLIC, anon, authenticated/);
    assert.doesNotMatch(migration, /GRANT INSERT ON TABLE public\.notifications TO authenticated/);
    assert.doesNotMatch(migration, /DROP POLICY|CREATE POLICY|protect_notifications/i);

    assert.match(chatActions, /notify_chat_message/);
    assert.match(chatActions, /from\('chat_messages'\)/);
    assert.doesNotMatch(chatActions, /from\('notifications'\)/);
    assert.match(notices, /envelopeNoticeHref\(item\)/);
    assert.match(notices, /attachTopbarNoticesRealtime/);
    assert.match(realtime, /event: 'INSERT'/);
    assert.match(realtime, /Realtime drops DELETE events when a column filter is set/);
    assert.match(realtime, /table: 'notifications'/);
    assert.equal(messageNoticePath('/apps/chat'), CHAT_PATH);
    assert.equal(messageNoticePath(`/apps/mailbox?mail=${mailId}`), mailboxMessagePath(mailId));
});

test('mailbox stamps use the browser clock and a message from today is not 1 days ago', () => {
    const actions = read('app/(defaults)/apps/mailbox/actions.ts');
    const mailbox = read('components/apps/mailbox/components-apps-mailbox.tsx');
    assert.doesNotMatch(actions, /formatChatClock|toLocaleTimeString|toLocaleDateString|timeZone/);
    assert.match(actions, /date: message\.created_at/);
    assert.match(actions, /time: message\.created_at/);
    assert.match(mailbox, /formatMailboxListTime\(mail\.date\)/);
    assert.match(mailbox, /formatMailboxRelativeTime\(selectedMail\.date\)/);
    assert.match(mailbox, /formatMailboxOpenedStamp\(selectedMail\.date\)/);
    assert.doesNotMatch(mailbox, /1 days ago/);
    assert.doesNotMatch(read('lib/mailbox/time.ts'), /timeZone:\s*['"]UTC['"]/);

    const now = new Date(2026, 11, 19, 15, 0, 0, 0).getTime();
    const thisMorning = new Date(2026, 11, 19, 8, 46, 0, 0).toISOString();
    assert.equal(formatMailboxListTime(thisMorning, now), formatChatClock(thisMorning));
    assert.match(formatMailboxListTime(thisMorning, now), /8:46/);
    assert.match(formatMailboxOpenedStamp(thisMorning), /Dec 19, 2026/);
    assert.match(formatMailboxOpenedStamp(thisMorning), /8:46/);
    const todayText = formatMailboxRelativeTime(thisMorning, now);
    assert.equal(todayText, '6 hours ago');
    assert.equal(todayText.includes('day'), false);

    const late = new Date(2026, 11, 19, 23, 30, 0, 0).getTime();
    const justAfterMidnight = new Date(2026, 11, 19, 0, 20, 0, 0).toISOString();
    const stillToday = formatMailboxRelativeTime(justAfterMidnight, late);
    assert.equal(stillToday, '23 hours ago');
    assert.notEqual(stillToday, '1 days ago');
    assert.notEqual(stillToday, '1 day ago');

    for (let minutes = 0; minutes <= 20 * 60; minutes += 15) {
        const then = new Date(late - minutes * 60 * 1000);
        if (then.toDateString() !== new Date(late).toDateString()) {
            continue;
        }
        const text = formatMailboxRelativeTime(then.toISOString(), late);
        assert.equal(/day/.test(text), false, text);
        assert.equal(text.includes('1 days'), false);
    }

    const yesterday = new Date(2026, 11, 18, 23, 50, 0, 0);
    const justAfter = new Date(2026, 11, 19, 0, 10, 0, 0).getTime();
    assert.equal(formatMailboxRelativeTime(yesterday.toISOString(), justAfter), '1 day ago');
    assert.equal(formatMailboxListTime(yesterday.toISOString(), justAfter), 'Dec 18');
    assert.equal(formatMailboxRelativeTime(new Date(2026, 11, 16, 8, 46, 0, 0).toISOString(), now), '3 days ago');
    assert.equal(formatMailboxListTime(new Date(2025, 11, 19, 8, 46, 0, 0).toISOString(), now), '12/19/2025');
    assert.equal(formatMailboxRelativeTime(new Date(now).toISOString(), now), 'Just now');
    assert.equal(formatMailboxRelativeTime(new Date(now - 20 * 60 * 1000).toISOString(), now), '20 minutes ago');
    assert.equal(formatMailboxRelativeTime(new Date(now - 60 * 1000).toISOString(), now), '1 minute ago');
    assert.equal(formatMailboxRelativeTime(new Date(now + 5 * 60 * 1000).toISOString(), now), 'Just now');
    assert.equal(formatMailboxRelativeTime('not-a-date', now), '');
    assert.equal(formatMailboxListTime('', now), '');
    assert.equal(formatMailboxOpenedStamp('not-a-date'), '');

    const utcAfternoon = '2026-12-19T14:46:00.000Z';
    const listed = formatMailboxListTime(utcAfternoon, Date.parse('2026-12-19T16:00:00.000Z'));
    const sameLocalDay = new Date(utcAfternoon).toDateString() === new Date('2026-12-19T16:00:00.000Z').toDateString();
    if (sameLocalDay) {
        assert.equal(listed, formatChatClock(utcAfternoon));
        const utcClock = new Date(utcAfternoon).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' });
        if (Intl.DateTimeFormat().resolvedOptions().timeZone !== 'UTC') {
            assert.notEqual(listed, utcClock);
        }
    }
});

test('mailbox rows fit a phone width and the desktop table stays on xl', () => {
    const mailbox = read('components/apps/mailbox/components-apps-mailbox.tsx');
    const header = read('components/layouts/header.tsx');
    const compactAt = mailbox.indexOf('data-mailbox-rows="compact"');
    const tableAt = mailbox.indexOf('data-mailbox-rows="table"');
    assert.equal(compactAt > 0 && tableAt > compactAt, true);
    const compact = mailbox.slice(compactAt, tableAt);
    const table = mailbox.slice(tableAt, mailbox.indexOf('No data available'));

    assert.match(compact, /xl:hidden/);
    assert.match(compact, /min-w-0/);
    assert.match(compact, /max-w-full/);
    assert.match(compact, /truncate/);
    assert.match(compact, /overflow-x-hidden/);
    assert.doesNotMatch(compact, /overflow-x-auto/);
    assert.match(compact, /formatMailboxListTime\(mail\.date\)/);

    assert.match(table, /xl:block/);
    assert.match(table, /table-hover/);
    assert.match(table, /whitespace-nowrap/);
    assert.match(table, /formatMailboxListTime\(mail\.date\)/);

    assert.match(header, /data-topbar-item="settings"/);
    assert.match(header, /data-topbar-item="theme"/);
    assert.doesNotMatch(header, /formatMailbox|data-mailbox-rows/);
    for (const marker of ['IconSearch', 'IconSun', 'IconMoon', 'IconMailDot', 'IconBellBing']) {
        const notices = marker === 'IconMailDot' || marker === 'IconBellBing' ? read('components/layouts/topbar-notices.tsx') : header;
        assert.match(notices, new RegExp(marker));
    }
});
