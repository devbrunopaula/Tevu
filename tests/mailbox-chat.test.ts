import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { test } from 'node:test';
import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Provider } from 'react-redux';
import { canAccessPath } from '../lib/auth/access';
import { NEUTRAL_AVATAR, chatAvatarSrc, chatMessageView } from '../lib/chat/view';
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
        mine: true,
        contactKey: 'person',
        callerId: 'me',
        body: 'On site',
        createdAt: '2026-12-19T15:00:00.000Z',
    });
    assert.equal(mine.fromUserId, 'person');
    const theirs = chatMessageView({ mine: false, contactKey: 'person', callerId: 'me', body: 'Copy', createdAt: '2026-12-19T15:00:00.000Z' });
    assert.equal(theirs.fromUserId, 'me');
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
