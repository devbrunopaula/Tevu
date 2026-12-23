import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import manifest, { TEVU_MANIFEST_ICON_192, TEVU_MANIFEST_ICON_512 } from '../app/manifest';
import { decideAccess } from '../lib/auth/access';
import { chatDeepLink } from '../lib/chat/deep-link';
import { buildChatPushPayload, chatBadgeCount, chatMessagePreview, chatPushUrl, publicVapidStatus, readVapidConfig, recipientIdsForChat } from '../lib/push/payload';
import { deliverChatPush, pushStatusCode, sendChatPush, type PushDelivery } from '../lib/push/send-chat-push';
import { parsePushEndpoint, parsePushSubscriptionBody } from '../lib/push/subscription';
import { urlBase64ToUint8Array } from '../lib/push/browser';

const root = process.cwd();

function read(relativePath: string) {
    return readFileSync(path.join(root, relativePath), 'utf8');
}

function pngSize(relativePath: string) {
    const data = readFileSync(path.join(root, relativePath));
    return { width: data.readUInt32BE(16), height: data.readUInt32BE(20) };
}

test('the web manifest is a standalone Tevu app with the existing 192 and 512 icons', () => {
    const body = manifest();
    assert.equal(body.name, 'Tevu');
    assert.equal(body.short_name, 'Tevu');
    assert.equal(body.description, 'Manage every mile. Independent multi-tenant TMS for owner-operators and BCOs.');
    assert.equal(body.start_url, '/');
    assert.equal(body.scope, '/');
    assert.equal(body.display, 'standalone');
    assert.equal(body.orientation, 'portrait-primary');
    assert.equal(body.background_color, '#ffffff');
    assert.equal(body.theme_color, '#2889FE');
    assert.deepEqual(body.icons, [
        { src: TEVU_MANIFEST_ICON_192, sizes: '192x192', type: 'image/png', purpose: 'any' },
        { src: TEVU_MANIFEST_ICON_512, sizes: '512x512', type: 'image/png', purpose: 'any' },
    ]);
    assert.deepEqual(pngSize(`public${TEVU_MANIFEST_ICON_192}`), { width: 192, height: 192 });
    assert.deepEqual(pngSize(`public${TEVU_MANIFEST_ICON_512}`), { width: 512, height: 512 });

    const layout = read('app/layout.tsx');
    assert.match(layout, /appleWebApp:\s*\{[\s\S]*capable:\s*true[\s\S]*title:\s*'Tevu'[\s\S]*statusBarStyle:\s*'default'/);
    assert.match(layout, /viewportFit:\s*'cover'/);
    assert.match(layout, /initialScale:\s*1/);
    assert.match(layout, /themeColor:\s*\[[\s\S]*#ffffff[\s\S]*#001C56/);
    assert.doesNotMatch(layout, /userScalable|maximumScale/);
    assert.match(read('styles/tailwind.css'), /@media \(display-mode: standalone\)/);
    assert.match(read('styles/tailwind.css'), /env\(safe-area-inset-bottom\)/);
    assert.equal(decideAccess({ authenticated: false, role: null, pathname: '/sw.js' }).allow, true);
    assert.equal(decideAccess({ authenticated: false, role: null, pathname: '/manifest.webmanifest' }).allow, true);
});

test('chat push payloads name the sender, preview the message, and deep-link the thread', () => {
    const senderId = '00000000-0000-4000-8000-0000000000a1';
    const messageId = '00000000-0000-4000-8000-0000000000c1';
    const payload = buildChatPushPayload({
        senderName: '  Ada Owner  ',
        senderId,
        messageId,
        body: '  BOL is on the dock.\nGate code 4412.  ',
        badgeCount: 3.8,
    });
    assert.equal(payload.title, 'Ada Owner');
    assert.equal(payload.body, 'BOL is on the dock. Gate code 4412.');
    assert.equal(payload.url, `/apps/chat?contact=${senderId}&message=${messageId}`);
    assert.equal(payload.badgeCount, 3);
    assert.equal(payload.tag, `chat:${senderId}`);
    assert.equal(chatPushUrl(senderId, messageId), payload.url);
    assert.deepEqual(chatDeepLink(payload.url), { contactId: senderId, messageId });
    assert.equal(chatMessagePreview(''), 'New message');
    assert.equal(chatMessagePreview('x'.repeat(180)).endsWith('…'), true);
    assert.equal(chatMessagePreview('x'.repeat(180)).length <= 140, true);
    assert.equal(buildChatPushPayload({ senderName: ' ', senderId, messageId, body: 'Hi', badgeCount: 0 }).title, 'Tevu');
    assert.equal(buildChatPushPayload({ senderName: 'Ada', senderId, messageId, body: 'Hi', badgeCount: Number.NaN }).badgeCount, 0);
    assert.deepEqual(
        recipientIdsForChat({
            participantIds: [senderId, '00000000-0000-4000-8000-0000000000a2', '00000000-0000-4000-8000-0000000000a2'],
            senderId,
            otherUserId: '00000000-0000-4000-8000-0000000000a3',
        }),
        ['00000000-0000-4000-8000-0000000000a2', '00000000-0000-4000-8000-0000000000a3'],
    );
    assert.equal(
        chatBadgeCount(
            [
                { conversationId: 'c1', senderId, createdAt: '2026-12-19T12:00:00.000Z' },
                { conversationId: 'c1', senderId: '00000000-0000-4000-8000-0000000000a2', createdAt: '2026-12-19T11:00:00.000Z' },
                { conversationId: 'c1', senderId, createdAt: '2026-12-19T13:00:00.000Z' },
            ],
            '00000000-0000-4000-8000-0000000000a2',
            [{ conversationId: 'c1', lastReadAt: '2026-12-19T12:30:00.000Z' }],
        ),
        1,
    );
});

test('chat push is a no-op when VAPID is not configured and drops expired subscriptions', async () => {
    const calls: string[] = [];
    const missing = await sendChatPush(
        {
            tenantId: '00000000-0000-4000-8000-0000000000b1',
            senderId: '00000000-0000-4000-8000-0000000000a1',
            senderName: 'Ada',
            recipientIds: ['00000000-0000-4000-8000-0000000000a2'],
            messageId: '00000000-0000-4000-8000-0000000000c1',
            body: 'Hello',
        },
        {
            env: { NEXT_PUBLIC_VAPID_PUBLIC_KEY: 'public-only' },
            admin: {
                from() {
                    throw new Error('should not read subscriptions when VAPID is missing');
                },
            },
            sendNotification() {
                calls.push('sent');
                return Promise.resolve();
            },
            log(message) {
                calls.push(message);
            },
        },
    );
    assert.equal(missing.skipped, 'unconfigured');
    assert.equal(missing.sent, 0);
    assert.deepEqual(calls, ['[push] VAPID is not configured; skipping chat push.']);
    assert.equal(readVapidConfig({}), null);
    assert.equal(readVapidConfig({ NEXT_PUBLIC_VAPID_PUBLIC_KEY: 'pub', VAPID_PRIVATE_KEY: 'priv' }), null);
    assert.deepEqual(readVapidConfig({ NEXT_PUBLIC_VAPID_PUBLIC_KEY: ' pub ', VAPID_PRIVATE_KEY: ' priv ', VAPID_SUBJECT: ' mailto:push@tevu.app ' }), {
        publicKey: 'pub',
        privateKey: 'priv',
        subject: 'mailto:push@tevu.app',
    });
    assert.deepEqual(publicVapidStatus({ NEXT_PUBLIC_VAPID_PUBLIC_KEY: 'pub' }), { publicKey: 'pub', configured: false });
    assert.deepEqual(publicVapidStatus({ NEXT_PUBLIC_VAPID_PUBLIC_KEY: 'pub', VAPID_PRIVATE_KEY: 'priv', VAPID_SUBJECT: 'mailto:push@tevu.app' }), {
        publicKey: 'pub',
        configured: true,
    });

    const noRole = await sendChatPush(
        {
            tenantId: '00000000-0000-4000-8000-0000000000b1',
            senderId: '00000000-0000-4000-8000-0000000000a1',
            senderName: 'Ada',
            recipientIds: ['00000000-0000-4000-8000-0000000000a2'],
            messageId: '00000000-0000-4000-8000-0000000000c1',
            body: 'Hello',
        },
        {
            env: { NEXT_PUBLIC_VAPID_PUBLIC_KEY: 'pub', VAPID_PRIVATE_KEY: 'priv', VAPID_SUBJECT: 'mailto:push@tevu.app' },
            admin: null,
            log(message) {
                calls.push(message);
            },
        },
    );
    assert.equal(noRole.skipped, 'no-service-role');
    assert.equal(calls.includes('[push] Supabase service role is not configured; skipping chat push.'), true);

    const removed: string[] = [];
    const payload = buildChatPushPayload({
        senderName: 'Ada',
        senderId: '00000000-0000-4000-8000-0000000000a1',
        messageId: '00000000-0000-4000-8000-0000000000c1',
        body: 'Hello',
        badgeCount: 2,
    });
    const subscriptions: PushDelivery[] = [
        { endpoint: 'https://push.example.test/gone', p256dh: 'p256', auth: 'auth' },
        { endpoint: 'https://push.example.test/live', p256dh: 'p256', auth: 'auth' },
    ];
    const delivery = await deliverChatPush({
        payload,
        subscriptions,
        vapid: { publicKey: 'pub', privateKey: 'priv', subject: 'mailto:push@tevu.app' },
        async sendNotification(subscription) {
            if (subscription.endpoint.endsWith('/gone')) {
                const error = new Error('gone') as Error & { statusCode?: number };
                error.statusCode = 410;
                throw error;
            }
        },
        async removeSubscription(endpoint) {
            removed.push(endpoint);
        },
    });
    assert.equal(delivery.skipped, null);
    assert.equal(delivery.sent, 1);
    assert.equal(delivery.removed, 1);
    assert.deepEqual(removed, ['https://push.example.test/gone']);
    assert.equal(pushStatusCode({ statusCode: 404 }), 404);
    assert.equal(pushStatusCode(new Error('nope')), null);

    const unconfiguredDelivery = await deliverChatPush({
        payload,
        subscriptions,
        vapid: null,
        sendNotification() {
            throw new Error('should not send');
        },
        log() {},
    });
    assert.equal(unconfiguredDelivery.skipped, 'unconfigured');
    assert.equal(unconfiguredDelivery.sent, 0);

    assert.equal(parsePushSubscriptionBody({ endpoint: 'https://push.example.test/a', keys: { p256dh: 'p', auth: 'a' } })?.endpoint, 'https://push.example.test/a');
    assert.equal(parsePushSubscriptionBody({ endpoint: 'javascript:alert(1)', keys: { p256dh: 'p', auth: 'a' } }), null);
    assert.equal(parsePushEndpoint({ endpoint: 'https://push.example.test/a' }), 'https://push.example.test/a');
    assert.equal(urlBase64ToUint8Array('QQ').length > 0, true);

    const worker = read('public/sw.js');
    assert.match(worker, /addEventListener\('push'/);
    assert.match(worker, /showNotification\(title/);
    assert.match(worker, /self\.navigator/);
    assert.match(worker, /setAppBadge\(badgeCount\)/);
    assert.match(worker, /addEventListener\('notificationclick'/);
    assert.match(worker, /notification\.close\(\)/);
    assert.match(worker, /client\.focus\(\)/);
    assert.match(worker, /clients\.openWindow/);
    assert.match(worker, /tevu-tab-icon-192\.png/);
    assert.doesNotMatch(worker, /caches|cache\.add|addEventListener\('fetch'/);
    assert.match(read('app/(defaults)/apps/chat/actions.ts'), /sendChatPush\(/);
    assert.match(read('app/(defaults)/layout.tsx'), /RegisterServiceWorker/);
    assert.match(read('components/users/account-settings/components-users-account-settings-tabs.tsx'), /PushNotificationControl/);
    assert.match(read('components/layouts/header.tsx'), /data-topbar-item="theme"/);
    assert.match(read('components/layouts/sidebar.tsx'), /href="\/apps\/chat"/);
});
