import {
    ACTIVE_SESSION_COOKIE,
    decideDisplacedSession,
    isAuthVerificationUnavailable,
    isManualSignOutMarker,
    MANUAL_SIGNOUT_COOKIE,
    manualSignOutCookieOptions,
    OTHER_DEVICE_REASON,
    secureCookie,
} from '@/lib/auth/active-session';
import { clearActiveSessionCookies, SessionStampError, stampSignInSession } from '@/lib/auth/active-session-server';
import { hasSupabaseAuthCookie } from '@/lib/auth/session-hint';
import { activeSessionAllows } from '@/lib/auth/session-check';
import { getSupabaseEnv } from '@/lib/supabase/env';
import { createClient } from '@/lib/supabase/server';
import { cookies, headers } from 'next/headers';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const NO_STORE = { 'cache-control': 'no-store' } as const;

/**
 * Lightweight active-session probe for the client watchdog.
 */
export async function GET() {
    const env = getSupabaseEnv();
    if (!env) {
        return Response.json({ error: 'not_configured' }, { status: 503, headers: NO_STORE });
    }

    const jar = cookies();
    const cookieNonce = jar.get(ACTIVE_SESSION_COOKIE)?.value ?? null;
    const hasAuthCookie = hasSupabaseAuthCookie(
        jar.getAll().map((cookie) => ({ name: cookie.name, value: cookie.value })),
        env.url,
    );

    const supabase = createClient();
    const verified = await supabase.auth.getUser();
    const user = verified.data.user;

    if (!user) {
        const displaced = decideDisplacedSession({
            pathname: '/loads',
            cookieNonce,
            hasSupabaseAuthCookie: hasAuthCookie,
            manualSignOut: isManualSignOutMarker(jar.get(MANUAL_SIGNOUT_COOKIE)?.value),
            authVerificationUnavailable: isAuthVerificationUnavailable(verified.error),
        });
        if (displaced.type === 'unauthorized' || displaced.type === 'redirect') {
            clearActiveSessionCookies(secureCookie(headers().get('x-forwarded-proto')));
            return Response.json({ error: OTHER_DEVICE_REASON }, { status: 401, headers: NO_STORE });
        }
        return Response.json({ active: false }, { status: 401, headers: NO_STORE });
    }

    if (!(await activeSessionAllows(supabase, user.id))) {
        clearActiveSessionCookies(secureCookie(headers().get('x-forwarded-proto')));
        return Response.json({ error: OTHER_DEVICE_REASON }, { status: 401, headers: NO_STORE });
    }

    return Response.json({ active: true }, { status: 200, headers: NO_STORE });
}

/**
 * Called after email/password sign-in. The browser already holds the new
 * Supabase cookies. This stamps the single active nonce and revokes the
 * other refresh tokens.
 */
export async function POST() {
    try {
        await stampSignInSession(createClient());
        return Response.json({ ok: true }, { headers: NO_STORE });
    } catch (error) {
        const status = error instanceof SessionStampError ? error.status : 500;
        return Response.json({ error: 'session_stamp_failed' }, { status, headers: NO_STORE });
    }
}

/** Clears Supabase auth and the active-session stamp (intentional sign-out). */
export async function DELETE() {
    const secure = secureCookie(headers().get('x-forwarded-proto'));
    const jar = cookies();
    jar.set(MANUAL_SIGNOUT_COOKIE, '1', manualSignOutCookieOptions(secure));

    const supabase = createClient();
    try {
        await supabase.auth.signOut({ scope: 'local' });
    } catch {
        // Cookies are cleared either way.
    }
    clearActiveSessionCookies(secure);
    return Response.json({ ok: true }, { headers: NO_STORE });
}