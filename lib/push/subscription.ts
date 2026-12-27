const ENDPOINT_LIMIT = 2048;
const KEY_LIMIT = 512;

export type PushSubscriptionKeys = {
    endpoint: string;
    p256dh: string;
    auth: string;
};

function httpUrl(value: string): boolean {
    try {
        const url = new URL(value);
        return url.protocol === 'https:' || url.protocol === 'http:';
    } catch {
        return false;
    }
}

export function parsePushSubscriptionBody(value: unknown): PushSubscriptionKeys | null {
    if (!value || typeof value !== 'object') {
        return null;
    }
    const record = value as { endpoint?: unknown; keys?: unknown };
    const endpoint = typeof record.endpoint === 'string' ? record.endpoint.trim() : '';
    const keys = record.keys && typeof record.keys === 'object' ? (record.keys as { p256dh?: unknown; auth?: unknown }) : null;
    const p256dh = typeof keys?.p256dh === 'string' ? keys.p256dh.trim() : '';
    const auth = typeof keys?.auth === 'string' ? keys.auth.trim() : '';
    if (!endpoint || !p256dh || !auth) {
        return null;
    }
    if (endpoint.length > ENDPOINT_LIMIT || p256dh.length > KEY_LIMIT || auth.length > KEY_LIMIT) {
        return null;
    }
    if (!httpUrl(endpoint)) {
        return null;
    }
    return { endpoint, p256dh, auth };
}

export function parsePushEndpoint(value: unknown): string | null {
    if (!value || typeof value !== 'object') {
        return null;
    }
    const endpoint = typeof (value as { endpoint?: unknown }).endpoint === 'string' ? (value as { endpoint: string }).endpoint.trim() : '';
    if (!endpoint || endpoint.length > ENDPOINT_LIMIT || !httpUrl(endpoint)) {
        return null;
    }
    return endpoint;
}

export function userAgentFrom(header: string | null): string | null {
    const trimmed = header?.trim() ?? '';
    if (!trimmed) {
        return null;
    }
    return trimmed.slice(0, 512);
}
