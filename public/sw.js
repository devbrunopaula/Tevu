/*
 * Tevu Web Push worker.
 *
 * This file only shows lock-screen notifications, sets the home-screen badge,
 * and opens the chat deep link. It does not cache HTML, JSON, or auth data.
 */

const PUSH_ICON = '/brand/tevu-logo/tevu-tab-icon-192.png';

self.addEventListener('install', (event) => {
    event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
    event.waitUntil(self.clients.claim());
});

function notificationPath(value) {
    if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//')) {
        return '/apps/chat';
    }
    return value;
}

function badgeCountFrom(value) {
    const count = Number(value);
    if (!Number.isFinite(count) || count <= 0) {
        return 0;
    }
    return Math.floor(count);
}

self.addEventListener('push', (event) => {
    let payload = {};
    try {
        payload = event.data ? event.data.json() : {};
    } catch (error) {
        payload = {};
    }
    if (!payload || typeof payload !== 'object') {
        payload = {};
    }

    const title = typeof payload.title === 'string' && payload.title.trim() ? payload.title.trim() : 'Tevu';
    const body = typeof payload.body === 'string' ? payload.body : '';
    const url = notificationPath(payload.url);
    const tag = typeof payload.tag === 'string' && payload.tag.trim() ? payload.tag.trim() : undefined;
    const badgeCount = badgeCountFrom(payload.badgeCount);

    event.waitUntil(
        (async () => {
            await self.registration.showNotification(title, {
                body,
                icon: PUSH_ICON,
                badge: PUSH_ICON,
                data: { url },
                tag,
            });
            const badgeNavigator = self.navigator;
            if (badgeNavigator && typeof badgeNavigator.setAppBadge === 'function' && badgeCount > 0) {
                try {
                    await badgeNavigator.setAppBadge(badgeCount);
                } catch (error) {
                    // The notification is already visible. A badge failure should not retry the push.
                }
            }
        })(),
    );
});

async function focusAndOpen(path) {
    const absolute = new URL(path, self.location.origin).href;
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of windows) {
        let origin = '';
        try {
            origin = new URL(client.url).origin;
        } catch (error) {
            continue;
        }
        if (origin !== self.location.origin) {
            continue;
        }
        try {
            await client.focus();
        } catch (error) {
            // Another Tevu window may still accept the navigation.
        }
        if (typeof client.navigate === 'function') {
            try {
                await client.navigate(absolute);
                return;
            } catch (error) {
                // The page handles the same path when navigate is unavailable.
            }
        }
        client.postMessage({ type: 'tevu-push-navigate', url: path });
        return;
    }
    await self.clients.openWindow(absolute);
}

self.addEventListener('notificationclick', (event) => {
    event.notification.close();
    const path = notificationPath(event.notification.data && event.notification.data.url);
    event.waitUntil(focusAndOpen(path));
});
