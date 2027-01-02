import { isAuthEntryPath, isPublicPath, normalizePath } from '@/lib/auth/access';

/**
 * One active browser session per user.
 *
 * Supabase access tokens stay valid until they expire, including after
 * signOut({ scope: 'others' }). Protected requests compare this HttpOnly
 * cookie with the nonce stored for the user and reject the request when
 * they differ, so the previous device is signed out on its next navigation
 * or API call.
 */
export const ACTIVE_SESSION_COOKIE = 'tevu_active_session';

/**
 * Short-lived marker set when the user intentionally signs out. In-flight
 * middleware or session probes can still hold stale auth cookies for a moment;
 * this prevents them from showing the other-device sign-out banner.
 */
export const MANUAL_SIGNOUT_COOKIE = 'tevu_manual_signout';

/** Set by middleware when this request's cookies belong to a replaced session. */
export const ACTIVE_SESSION_REJECTED_HEADER = 'x-dashve-active-session';

export const OTHER_DEVICE_REASON = 'signed_out_other_device';

export const OTHER_DEVICE_SIGN_IN_PATH = '/auth/boxed-signin';

/** Opt-in dev/local toggle to pause single-session enforcement (production default: off). */
export function isSingleSessionDisabled(): boolean {
    return process.env.TEVU_DISABLE_SINGLE_SESSION === 'true';
}

const NONCE_PATTERN = /^[A-Za-z0-9_-]{43,128}$/;

const SESSION_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type ActiveSessionDecision = { type: 'allow' } | { type: 'continue-signed-out' } | { type: 'redirect'; location: string } | { type: 'unauthorized' };

export function otherDeviceSignInLocation(): string {
    return `${OTHER_DEVICE_SIGN_IN_PATH}?reason=${OTHER_DEVICE_REASON}`;
}

export function isOtherDeviceSignOut(reason: string | null | undefined): boolean {
    return reason === OTHER_DEVICE_REASON;
}

export function isManualSignOutMarker(value: string | null | undefined): boolean {
    return value === '1';
}

/**
 * When true, getUser() failed for infrastructure reasons rather than an invalid
 * session. Displacement must not be inferred in that case.
 */
export function isAuthVerificationUnavailable(error: { status?: number } | null | undefined): boolean {
    if (!error) {
        return false;
    }
    const status = error.status;
    if (status === undefined || status === null) {
        return true;
    }
    if (status >= 500) {
        return true;
    }
    if (status === 0 || status === 408 || status === 429) {
        return true;
    }
    return false;
}

/**
 * The stamp route and passkey sign-in run before the cookie exists.
 * Every other authenticated request, including the sign-in pages, is checked
 * so a replaced session cannot bounce between home and the sign-in screen.
 */
export function shouldEnforceActiveSession(pathname: string): boolean {
    const path = normalizePath(pathname);
    if (path === '/api/auth/session' || path.startsWith('/api/auth/session/')) {
        return false;
    }
    if (path === '/api/auth/passkey/authenticate' || path.startsWith('/api/auth/passkey/authenticate/')) {
        return false;
    }
    if (isAuthEntryPath(path)) {
        return true;
    }
    if (path === '/api/mailgun/inbound' || path.startsWith('/api/mailgun/inbound/')) {
        return false;
    }
    if (isPublicPath(path)) {
        return false;
    }
    return true;
}

export function readNonce(value: string | null | undefined): string | null {
    if (!value || !NONCE_PATTERN.test(value)) {
        return null;
    }
    return value;
}

export function nonceMatches(stored: string, cookie: string): boolean {
    if (stored.length !== cookie.length || stored.length === 0) {
        return false;
    }
    let diff = 0;
    for (let index = 0; index < stored.length; index += 1) {
        diff |= stored.charCodeAt(index) ^ cookie.charCodeAt(index);
    }
    return diff === 0;
}

export function decideActiveSession(input: {
    authenticated: boolean;
    pathname: string;
    cookieNonce: string | null;
    storedNonce: string | null;
    lookupFailed?: boolean;
}): ActiveSessionDecision {
    if (!input.authenticated || !shouldEnforceActiveSession(input.pathname)) {
        return { type: 'allow' };
    }

    const cookie = readNonce(input.cookieNonce);
    const stored = readNonce(input.storedNonce);

    if (input.lookupFailed !== true && stored === null) {
        // No row for this user yet (new sign-up / first sign-in) or stamp pending.
        // A stale tevu_active_session from another account must not count as displacement.
        return { type: 'allow' };
    }

    const matches = input.lookupFailed !== true && cookie !== null && stored !== null && nonceMatches(stored, cookie);
    if (matches) {
        return { type: 'allow' };
    }

    const path = normalizePath(input.pathname);
    if (path.startsWith('/api/')) {
        return { type: 'unauthorized' };
    }
    if (isAuthEntryPath(path)) {
        return { type: 'continue-signed-out' };
    }
    return { type: 'redirect', location: otherDeviceSignInLocation() };
}

/**
 * When Supabase auth.getUser() fails but this browser still holds the HttpOnly
 * active-session stamp and Supabase auth cookies, the refresh session was
 * revoked (for example signOut({ scope: 'others' })). Intentional sign-out
 * should clear both cookie families first.
 */
export function decideDisplacedSession(input: {
    pathname: string;
    cookieNonce: string | null;
    hasSupabaseAuthCookie: boolean;
    manualSignOut?: boolean;
    authVerificationUnavailable?: boolean;
}): ActiveSessionDecision {
    if (!shouldEnforceActiveSession(input.pathname)) {
        return { type: 'allow' };
    }
    if (input.manualSignOut === true || input.authVerificationUnavailable === true) {
        return { type: 'allow' };
    }
    if (!input.hasSupabaseAuthCookie || readNonce(input.cookieNonce) === null) {
        return { type: 'allow' };
    }

    const path = normalizePath(input.pathname);
    if (path.startsWith('/api/')) {
        return { type: 'unauthorized' };
    }
    if (isAuthEntryPath(path)) {
        return { type: 'continue-signed-out' };
    }
    return { type: 'redirect', location: otherDeviceSignInLocation() };
}

export function authCookieNamesToClear(names: readonly string[]): string[] {
    return names.filter((name) => name === ACTIVE_SESSION_COOKIE || name.startsWith('sb-'));
}

export function activeSessionCookieOptions(secure: boolean) {
    return {
        httpOnly: true,
        sameSite: 'lax' as const,
        secure,
        path: '/',
        maxAge: 60 * 60 * 24 * 400,
    };
}

export function manualSignOutCookieOptions(secure: boolean) {
    return {
        httpOnly: false,
        sameSite: 'lax' as const,
        secure,
        path: '/',
        maxAge: 60,
    };
}

export function expiredAuthCookieOptions(secure: boolean) {
    return {
        httpOnly: true,
        sameSite: 'lax' as const,
        secure,
        path: '/',
        maxAge: 0,
    };
}

export function secureCookie(forwardedProto: string | null | undefined): boolean {
    const proto = forwardedProto?.split(',')[0]?.trim().toLowerCase();
    if (proto === 'https') {
        return true;
    }
    if (proto === 'http') {
        return false;
    }
    return process.env.NODE_ENV === 'production';
}

type AccessTokenClaims = {
    sessionId: string;
    userId: string;
};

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

/**
 * Reads session_id and sub from an access token that auth.getUser() already
 * verified. The signature is not checked again here.
 */
export function sessionClaimsFromAccessToken(token: string | null | undefined): AccessTokenClaims | null {
    if (!token) {
        return null;
    }
    const payload = token.split('.')[1];
    if (!payload) {
        return null;
    }
    const decoded = decodeBase64Url(payload);
    if (!decoded) {
        return null;
    }
    try {
        const claims = JSON.parse(decoded) as { session_id?: unknown; sub?: unknown };
        if (typeof claims.session_id !== 'string' || !SESSION_UUID.test(claims.session_id)) {
            return null;
        }
        if (typeof claims.sub !== 'string' || !SESSION_UUID.test(claims.sub)) {
            return null;
        }
        return { sessionId: claims.session_id, userId: claims.sub };
    } catch {
        return null;
    }
}

export function isSingleSessionDisabled(): boolean {
    return process.env.TEVU_DISABLE_SINGLE_SESSION === 'true';
}
