import { beginNotificationPermissionRequest, readBrowserWebPushEnvironment } from '@/lib/push/notification-environment';
import { publicVapidStatus } from '@/lib/push/payload';

export const PUSH_PROMPT_DISMISS_KEY = 'tevu-push-prompt-dismissed';

export type PushToggleResult = { ok: true } | { ok: false; reason: 'unsupported' | 'unconfigured' | 'denied' | 'failed' };

export function urlBase64ToUint8Array(value: string): Uint8Array {
    const padding = '='.repeat((4 - (value.length % 4)) % 4);
    const base64 = `${value}${padding}`.replace(/-/g, '+').replace(/_/g, '/');
    const raw = atob(base64);
    const output = new Uint8Array(raw.length);
    for (let index = 0; index < raw.length; index += 1) {
        output[index] = raw.charCodeAt(index);
    }
    return output;
}

export function isStandaloneDisplay(): boolean {
    if (typeof window === 'undefined') {
        return false;
    }
    const media = typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches;
    const ios = (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
    return media || ios;
}

export async function readPushConfigured(): Promise<boolean> {
    const response = await fetch('/api/push/public-key', { cache: 'no-store' });
    if (!response.ok) {
        return false;
    }
    const body = (await response.json()) as { configured?: unknown };
    return body.configured === true;
}

async function applicationKey(): Promise<Uint8Array | null> {
    const response = await fetch('/api/push/public-key', { cache: 'no-store' });
    if (!response.ok) {
        return null;
    }
    const body = (await response.json()) as { publicKey?: unknown; configured?: unknown };
    const status = publicVapidStatus({
        NEXT_PUBLIC_VAPID_PUBLIC_KEY: typeof body.publicKey === 'string' ? body.publicKey : '',
        VAPID_PRIVATE_KEY: body.configured === true ? 'configured' : '',
        VAPID_SUBJECT: body.configured === true ? 'configured' : '',
    });
    if (!status.configured || !status.publicKey) {
        return null;
    }
    return urlBase64ToUint8Array(status.publicKey);
}

export async function subscribePushAfterPermission(permission: NotificationPermission): Promise<PushToggleResult> {
    if (permission !== 'granted') {
        return { ok: false, reason: 'denied' };
    }
    if (typeof window === 'undefined' || !('serviceWorker' in navigator) || !('PushManager' in window)) {
        return { ok: false, reason: 'unsupported' };
    }
    try {
        const applicationServerKey = await applicationKey();
        if (!applicationServerKey) {
            return { ok: false, reason: 'unconfigured' };
        }
        const registration = await navigator.serviceWorker.register('/sw.js');
        await navigator.serviceWorker.ready;
        let subscription = await registration.pushManager.getSubscription();
        if (!subscription) {
            subscription = await registration.pushManager.subscribe({
                userVisibleOnly: true,
                applicationServerKey: applicationServerKey as BufferSource,
            });
        }
        const json = subscription.toJSON();
        const saved = await fetch('/api/push/subscribe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ endpoint: json.endpoint, keys: json.keys }),
        });
        if (!saved.ok) {
            return { ok: false, reason: 'failed' };
        }
        return { ok: true };
    } catch {
        return { ok: false, reason: 'failed' };
    }
}

/** Request permission inside a user gesture, then register push. For settings toggles. */
export async function enablePushNotifications(): Promise<PushToggleResult> {
    if (readBrowserWebPushEnvironment() !== 'supported') {
        return { ok: false, reason: 'unsupported' };
    }
    const started = beginNotificationPermissionRequest();
    if (started.kind === 'unsupported') {
        return { ok: false, reason: 'unsupported' };
    }
    try {
        const permission = await started.promise;
        return subscribePushAfterPermission(permission);
    } catch {
        return { ok: false, reason: 'failed' };
    }
}

/** Call synchronously from a click handler: starts the permission prompt, then runs push subscribe. */
export function enablePushNotificationsFromUserGesture(onSettled: (result: PushToggleResult) => void): void {
    if (readBrowserWebPushEnvironment() !== 'supported') {
        onSettled({ ok: false, reason: 'unsupported' });
        return;
    }
    const started = beginNotificationPermissionRequest();
    if (started.kind === 'unsupported') {
        onSettled({ ok: false, reason: 'unsupported' });
        return;
    }
    void started.promise
        .then((permission) => subscribePushAfterPermission(permission))
        .then(onSettled)
        .catch(() => onSettled({ ok: false, reason: 'failed' }));
}

export async function disablePushNotifications(): Promise<PushToggleResult> {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
        return { ok: false, reason: 'unsupported' };
    }
    try {
        const registration = await navigator.serviceWorker.getRegistration('/sw.js');
        const subscription = await registration?.pushManager.getSubscription();
        if (subscription) {
            const removed = await fetch('/api/push/subscribe', {
                method: 'DELETE',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ endpoint: subscription.endpoint }),
            });
            if (!removed.ok) {
                return { ok: false, reason: 'failed' };
            }
            await subscription.unsubscribe();
        }
        return { ok: true };
    } catch {
        return { ok: false, reason: 'failed' };
    }
}

export async function currentPushSubscription(): Promise<PushSubscription | null> {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
        return null;
    }
    const registration = await navigator.serviceWorker.getRegistration('/sw.js');
    return (await registration?.pushManager.getSubscription()) ?? null;
}
