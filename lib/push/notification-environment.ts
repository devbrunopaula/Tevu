/**
 * Web Push and Notification permission environment checks (browser + testable inputs).
 */

export type WebPushEnvironment = 'supported' | 'ios_home_screen_required' | 'unsupported';

export type BrowserPushCapabilities = {
    userAgent: string;
    platform: string;
    maxTouchPoints: number;
    standalone: boolean;
    hasNotification: boolean;
    hasServiceWorker: boolean;
    hasPushManager: boolean;
    canRequestPermission: boolean;
};

export function isIosLikeTabletOrPhone(userAgent: string, platform: string, maxTouchPoints: number): boolean {
    const ua = userAgent.toLowerCase();
    if (/ipad|iphone|ipod/.test(ua)) {
        return true;
    }
    return platform === 'MacIntel' && maxTouchPoints > 1;
}

export function classifyWebPushEnvironment(capabilities: BrowserPushCapabilities): WebPushEnvironment {
    if (isIosLikeTabletOrPhone(capabilities.userAgent, capabilities.platform, capabilities.maxTouchPoints) && !capabilities.standalone) {
        return 'ios_home_screen_required';
    }
    if (!capabilities.hasNotification || !capabilities.canRequestPermission || !capabilities.hasServiceWorker || !capabilities.hasPushManager) {
        return 'unsupported';
    }
    return 'supported';
}

export function readBrowserPushCapabilities(): BrowserPushCapabilities | null {
    if (typeof window === 'undefined') {
        return null;
    }
    const nav = window.navigator as Navigator & { standalone?: boolean };
    const mediaStandalone = typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches;
    const standalone = mediaStandalone || nav.standalone === true;
    const notificationCtor = (window as Window & { Notification?: typeof Notification }).Notification;
    return {
        userAgent: nav.userAgent ?? '',
        platform: nav.platform ?? '',
        maxTouchPoints: nav.maxTouchPoints ?? 0,
        standalone,
        hasNotification: typeof notificationCtor !== 'undefined',
        hasServiceWorker: 'serviceWorker' in nav,
        hasPushManager: 'PushManager' in window,
        canRequestPermission: typeof notificationCtor?.requestPermission === 'function',
    };
}

export function readBrowserWebPushEnvironment(): WebPushEnvironment {
    const capabilities = readBrowserPushCapabilities();
    if (!capabilities) {
        return 'unsupported';
    }
    return classifyWebPushEnvironment(capabilities);
}

export type NotificationPermissionRequest =
    | { kind: 'unsupported' }
    | { kind: 'promise'; promise: Promise<NotificationPermission> };

/**
 * Start the permission prompt inside a user gesture. Call synchronously from click/tap
 * with no await beforehand.
 */
export function beginNotificationPermissionRequest(): NotificationPermissionRequest {
    if (typeof window === 'undefined') {
        return { kind: 'unsupported' };
    }
    if (!('Notification' in window) || typeof Notification.requestPermission !== 'function') {
        return { kind: 'unsupported' };
    }
    if (Notification.permission === 'granted') {
        return { kind: 'promise', promise: Promise.resolve('granted' as NotificationPermission) };
    }
    if (Notification.permission === 'denied') {
        return { kind: 'promise', promise: Promise.resolve('denied' as NotificationPermission) };
    }
    try {
        return { kind: 'promise', promise: Notification.requestPermission() };
    } catch {
        return { kind: 'unsupported' };
    }
}