import type { User } from '@supabase/supabase-js';

const BASE64_PREFIX = 'base64-';
/** Matches the Auth client's refresh window so a near-expiry token is not used as a hint. */
const TOKEN_SKEW_MS = 90_000;

export type SessionHint = {
    id: string;
    email: string | null;
    accessToken: string;
};

type CookiePair = {
    name: string;
    value: string;
};

export function supabaseAuthCookieName(supabaseUrl: string): string | null {
    try {
        const host = new URL(supabaseUrl).hostname.split('.')[0];
        if (!host) {
            return null;
        }
        return `sb-${host}-auth-token`;
    } catch {
        return null;
    }
}

/** True when Supabase auth storage cookies are still present (even if the session was revoked). */
export function hasSupabaseAuthCookie(cookies: CookiePair[], supabaseUrl: string): boolean {
    const cookieName = supabaseAuthCookieName(supabaseUrl);
    if (!cookieName) {
        return false;
    }
    return readAuthCookieValue(cookieName, cookies) !== null;
}

export function readAuthCookieValue(cookieName: string, cookies: CookiePair[]): string | null {
    const direct = cookies.find((cookie) => cookie.name === cookieName)?.value;
    if (direct) {
        return direct;
    }
    const parts: string[] = [];
    for (let index = 0; ; index += 1) {
        const chunk = cookies.find((cookie) => cookie.name === `${cookieName}.${index}`)?.value;
        if (!chunk) {
            break;
        }
        parts.push(chunk);
    }
    return parts.length > 0 ? parts.join('') : null;
}

function decodeBase64Url(value: string): string | null {
    try {
        const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
        const padded = normalized.length % 4 === 0 ? normalized : normalized + '='.repeat(4 - (normalized.length % 4));
        const binary = atob(padded);
        const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
        return new TextDecoder().decode(bytes);
    } catch {
        return null;
    }
}

function accessTokenFromCookie(raw: string): string | null {
    const payload = raw.startsWith(BASE64_PREFIX) ? decodeBase64Url(raw.slice(BASE64_PREFIX.length)) : raw;
    if (!payload) {
        return null;
    }
    try {
        const parsed = JSON.parse(payload) as { access_token?: unknown };
        return typeof parsed.access_token === 'string' && parsed.access_token.split('.').length === 3 ? parsed.access_token : null;
    } catch {
        return null;
    }
}

function claimsFromAccessToken(token: string, now: number): { id: string; email: string | null } | null {
    const payload = decodeBase64Url(token.split('.')[1] ?? '');
    if (!payload) {
        return null;
    }
    try {
        const claims = JSON.parse(payload) as { sub?: unknown; email?: unknown; exp?: unknown };
        if (typeof claims.sub !== 'string' || claims.sub.length === 0 || claims.sub.length > 500) {
            return null;
        }
        if (typeof claims.exp !== 'number' || claims.exp * 1000 <= now + TOKEN_SKEW_MS) {
            return null;
        }
        const email = typeof claims.email === 'string' && claims.email.length > 0 && claims.email.length <= 500 ? claims.email : null;
        return { id: claims.sub, email };
    } catch {
        return null;
    }
}

/**
 * Reads the user id from the Supabase auth cookie without verifying the signature.
 * Callers must still verify the access token with auth.getClaims() before granting access.
 * Expired and near-expiry tokens return null so the Auth client can refresh them.
 */
export function hintedUserFromAuthCookies(cookies: CookiePair[], supabaseUrl: string, now = Date.now()): SessionHint | null {
    const cookieName = supabaseAuthCookieName(supabaseUrl);
    if (!cookieName) {
        return null;
    }
    const raw = readAuthCookieValue(cookieName, cookies);
    if (!raw) {
        return null;
    }
    const accessToken = accessTokenFromCookie(raw);
    if (!accessToken) {
        return null;
    }
    const claims = claimsFromAccessToken(accessToken, now);
    if (!claims) {
        return null;
    }
    return { id: claims.id, email: claims.email, accessToken };
}

export function hintedUserRecord(hint: SessionHint): User {
    return {
        id: hint.id,
        email: hint.email ?? undefined,
        app_metadata: {},
        user_metadata: {},
        aud: 'authenticated',
        created_at: '',
    } as User;
}
