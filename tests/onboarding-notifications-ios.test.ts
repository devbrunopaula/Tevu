import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { IOS_HOME_SCREEN_NOTIFICATIONS_COPY, IosHomeScreenNotificationsCard } from '../components/push/ios-home-screen-notifications-card';
import {
    beginNotificationPermissionRequest,
    classifyWebPushEnvironment,
    type BrowserPushCapabilities,
} from '../lib/push/notification-environment';
import { subscribePushAfterPermission } from '../lib/push/browser';

const root = process.cwd();

function read(relativePath: string) {
    return readFileSync(path.join(root, relativePath), 'utf8');
}

function caps(partial: Partial<BrowserPushCapabilities>): BrowserPushCapabilities {
    return {
        userAgent: '',
        platform: '',
        maxTouchPoints: 0,
        standalone: false,
        hasNotification: true,
        hasServiceWorker: true,
        hasPushManager: true,
        canRequestPermission: true,
        ...partial,
    };
}

test('classifyWebPushEnvironment detects iOS Safari tab vs installed PWA and desktop support', () => {
    const ipadSafari = caps({
        userAgent: 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1',
        platform: 'MacIntel',
        maxTouchPoints: 5,
        standalone: false,
    });
    assert.equal(classifyWebPushEnvironment(ipadSafari), 'ios_home_screen_required');

    const ipadPwa = { ...ipadSafari, standalone: true };
    assert.equal(classifyWebPushEnvironment(ipadPwa), 'supported');

    const desktop = caps({
        userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/120.0.0.0',
        platform: 'MacIntel',
        maxTouchPoints: 0,
    });
    assert.equal(classifyWebPushEnvironment(desktop), 'supported');

    const missingNotification = caps({ hasNotification: false });
    assert.equal(classifyWebPushEnvironment(missingNotification), 'unsupported');
});

test('beginNotificationPermissionRequest starts the prompt synchronously', async () => {
    const original = (globalThis as { Notification?: typeof Notification }).Notification;
    let called = false;
    (globalThis as { Notification?: typeof Notification }).Notification = {
        permission: 'default',
        requestPermission() {
            called = true;
            return Promise.resolve('granted' as NotificationPermission);
        },
    } as typeof Notification;

    try {
        const started = beginNotificationPermissionRequest();
        assert.equal(called, true, 'requestPermission must run before any await');
        assert.equal(started.kind, 'promise');
        if (started.kind === 'promise') {
            assert.equal(await started.promise, 'granted');
        }

        (globalThis as { Notification?: typeof Notification }).Notification = {
            permission: 'denied',
            requestPermission: () => Promise.resolve('denied' as NotificationPermission),
        } as typeof Notification;
        const alreadyDenied = beginNotificationPermissionRequest();
        assert.equal(alreadyDenied.kind, 'promise');
        if (alreadyDenied.kind === 'promise') {
            assert.equal(await alreadyDenied.promise, 'denied');
        }
    } finally {
        if (original === undefined) {
            delete (globalThis as { Notification?: typeof Notification }).Notification;
        } else {
            (globalThis as { Notification?: typeof Notification }).Notification = original;
        }
    }

    delete (globalThis as { Notification?: typeof Notification }).Notification;
    assert.equal(beginNotificationPermissionRequest().kind, 'unsupported');
});

test('subscribePushAfterPermission rejects non-granted permission without touching service worker', async () => {
    const denied = await subscribePushAfterPermission('denied');
    assert.deepEqual(denied, { ok: false, reason: 'denied' });
});

test('welcome setup modal wires gesture-safe notification handler and iOS card', () => {
    const modal = read('components/dashboard/first-visit-setup-modal.tsx');
    assert.match(modal, /beginNotificationPermissionRequest/);
    assert.match(modal, /subscribePushAfterPermission/);
    assert.match(modal, /allowNotificationsClick/);
    assert.match(modal, /IosHomeScreenNotificationsCard/);
    assert.match(modal, /toast\.(success|warning|error|info)/);
    assert.doesNotMatch(modal, /void allowNotifications\(\)/);
    assert.match(read('lib/push/browser.ts'), /enablePushNotificationsFromUserGesture/);
});

test('playwright: iOS Home Screen notifications help card at mobile and iPad widths', async () => {
    const cssDir = path.join(root, '.next/static/css');
    const cssChunks = readdirSync(cssDir)
        .filter((name) => name.endsWith('.css'))
        .map((name) => readFileSync(path.join(cssDir, name), 'utf8'));
    assert.ok(cssChunks.length > 0, 'run next build before notification card screenshots');
    const css = cssChunks.join('\n');
    const markup = renderToStaticMarkup(
        createElement(IosHomeScreenNotificationsCard, {
            onSkip: () => undefined,
            className: 'mt-3',
        }),
    );
    const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><style>${css}</style></head>
<body class="bg-[#fafafa] p-6 dark:bg-[#060818] dark"><div class="panel max-w-[600px] mx-auto p-4">${markup}</div></body></html>`;
    assert.match(markup, /data-ios-home-screen-notifications-card/);
    assert.match(markup, new RegExp(IOS_HOME_SCREEN_NOTIFICATIONS_COPY.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));

    const artifactDir = '/opt/cursor/artifacts';
    mkdirSync(artifactDir, { recursive: true });
    const htmlPath = path.join(root, '.tmp/ios-notifications-card.html');
    mkdirSync(path.dirname(htmlPath), { recursive: true });
    const { writeFileSync } = await import('node:fs');
    writeFileSync(htmlPath, html);

    const { chromium } = await import('playwright');
    const browser = await chromium.launch();
    try {
        for (const { name, width, height } of [
            { name: 'onboarding-notifications-ios-card-390', width: 390, height: 844 },
            { name: 'onboarding-notifications-ios-card-1024', width: 1024, height: 768 },
        ] as const) {
            const page = await browser.newPage({ viewport: { width, height } });
            await page.goto(`file://${htmlPath}`, { waitUntil: 'load' });
            await page.locator('[data-ios-home-screen-notifications-card]').waitFor({ state: 'visible' });
            await page.screenshot({ path: path.join(artifactDir, `${name}.png`), fullPage: false });
            await page.close();
        }
    } finally {
        await browser.close();
    }
});