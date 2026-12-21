import {
    ACTIVE_SESSION_COOKIE,
    ACTIVE_SESSION_REJECTED_HEADER,
    authCookieNamesToClear,
    decideActiveSession,
    decideDisplacedSession,
    expiredAuthCookieOptions,
    isAuthVerificationUnavailable,
    isManualSignOutMarker,
    MANUAL_SIGNOUT_COOKIE,
    OTHER_DEVICE_REASON,
    secureCookie,
    shouldEnforceActiveSession,
    type ActiveSessionDecision,
} from '@/lib/auth/active-session';
import { loadAccount } from '@/lib/auth/account';
import { decideAccess, type AppRole } from '@/lib/auth/access';
import { isEmailVerified } from '@/lib/auth/verified-email';
import { avatarUrlFromMetadata, encodeForwardedSession, FORWARDED_SESSION_HEADER } from '@/lib/auth/forwarded-session';
import { hasSupabaseAuthCookie, hintedUserFromAuthCookies, hintedUserRecord } from '@/lib/auth/session-hint';
import { resolveVerifiedAccount } from '@/lib/auth/verified-account';
import { getSupabaseEnv } from '@/lib/supabase/env';
import { createMiddlewareClient } from '@/lib/supabase/middleware';
import { NextResponse, type NextRequest } from 'next/server';

function rewriteSetup(request: NextRequest) {
    const url = request.nextUrl.clone();
    url.pathname = '/setup';
    url.search = '';
    return NextResponse.rewrite(url);
}

function withSessionCookies(from: NextResponse, to: NextResponse) {
    const setCookies = from.headers.getSetCookie();
    for (const cookie of setCookies) {
        to.headers.append('set-cookie', cookie);
    }
    return to;
}

function clearReplacedSession(request: NextRequest, response: NextResponse) {
    const options = expiredAuthCookieOptions(secureCookie(request.headers.get('x-forwarded-proto') ?? request.nextUrl.protocol.replace(':', '')));
    for (const name of authCookieNamesToClear(request.cookies.getAll().map((cookie) => cookie.name))) {
        response.cookies.set(name, '', options);
    }
    return response;
}

function respondToSessionDecision(request: NextRequest, requestHeaders: Headers, decision: ActiveSessionDecision) {
    if (decision.type === 'redirect') {
        return clearReplacedSession(request, NextResponse.redirect(new URL(decision.location, request.url)));
    }
    if (decision.type === 'unauthorized') {
        return clearReplacedSession(
            request,
            NextResponse.json({ error: OTHER_DEVICE_REASON }, { status: 401, headers: { 'cache-control': 'no-store' } }),
        );
    }
    if (decision.type === 'continue-signed-out') {
        requestHeaders.set(ACTIVE_SESSION_REJECTED_HEADER, 'rejected');
        return clearReplacedSession(request, NextResponse.next({ request: { headers: requestHeaders } }));
    }
    return null;
}

export async function middleware(request: NextRequest) {
    const { pathname, search } = request.nextUrl;
    const pathWithSearch = `${pathname}${search}`;

    const env = getSupabaseEnv();
    if (!env) {
        if (pathname === '/setup') {
            return NextResponse.next();
        }
        return rewriteSetup(request);
    }

    const requestHeaders = new Headers(request.headers);
    requestHeaders.delete(FORWARDED_SESSION_HEADER);
    requestHeaders.delete(ACTIVE_SESSION_REJECTED_HEADER);
    requestHeaders.set('x-dashve-pathname', pathWithSearch);
    const client = createMiddlewareClient(request, requestHeaders);
    if (!client) {
        return rewriteSetup(request);
    }

    const hinted = hintedUserFromAuthCookies(request.cookies.getAll(), env.url);
    const hintedAccount = hinted ? loadAccount(client.supabase, hintedUserRecord(hinted)) : null;
    if (hintedAccount) {
        void hintedAccount.catch(() => undefined);
    }

    const enforceSession = shouldEnforceActiveSession(pathname);
    const hintedNonce =
        enforceSession && hinted
            ? client.supabase.from('user_active_sessions').select('session_nonce').eq('user_id', hinted.id).maybeSingle()
            : null;

    let user: Awaited<ReturnType<typeof client.supabase.auth.getUser>>['data']['user'] = null;
    let authVerificationUnavailable = false;
    try {
        const verified = hinted ? await client.supabase.auth.getUser(hinted.accessToken) : await client.supabase.auth.getUser();
        user = verified.data.user;
        if (!user && isAuthVerificationUnavailable(verified.error)) {
            authVerificationUnavailable = true;
        }
    } catch {
        user = null;
        authVerificationUnavailable = true;
    }

    let sessionDowngraded = false;
    if (user && enforceSession) {
        let storedNonce: string | null = null;
        let lookupFailed = false;
        try {
            const nonce = hinted?.id === user.id && hintedNonce ? await hintedNonce : await client.supabase.from('user_active_sessions').select('session_nonce').eq('user_id', user.id).maybeSingle();
            if (nonce.error) {
                lookupFailed = true;
            } else {
                const row = nonce.data as { session_nonce?: string | null } | null;
                storedNonce = row?.session_nonce ?? null;
            }
        } catch {
            lookupFailed = true;
        }

        const sessionDecision = decideActiveSession({
            authenticated: true,
            pathname: pathWithSearch,
            cookieNonce: request.cookies.get(ACTIVE_SESSION_COOKIE)?.value ?? null,
            storedNonce,
            lookupFailed,
        });
        const sessionResponse = respondToSessionDecision(request, requestHeaders, sessionDecision);
        if (sessionResponse) {
            return sessionResponse;
        }
        if (sessionDecision.type === 'continue-signed-out') {
            user = null;
            sessionDowngraded = true;
        }
    } else if (enforceSession) {
        const cookieNonce = request.cookies.get(ACTIVE_SESSION_COOKIE)?.value ?? null;
        const displacedDecision = decideDisplacedSession({
            pathname: pathWithSearch,
            cookieNonce,
            hasSupabaseAuthCookie: hasSupabaseAuthCookie(request.cookies.getAll(), env.url),
            manualSignOut: isManualSignOutMarker(request.cookies.get(MANUAL_SIGNOUT_COOKIE)?.value),
            authVerificationUnavailable,
        });
        const displacedResponse = respondToSessionDecision(request, requestHeaders, displacedDecision);
        if (displacedResponse) {
            return displacedResponse;
        }
        if (hintedNonce) {
            void hintedNonce.then(
                () => undefined,
                () => undefined,
            );
        }
    } else if (hintedNonce) {
        void hintedNonce.then(
            () => undefined,
            () => undefined,
        );
    }

    let role: AppRole | null = null;
    if (user) {
        const verifiedUser = user;
        try {
            const account = await resolveVerifiedAccount(verifiedUser.id, hinted?.id ?? null, hintedAccount, () => loadAccount(client.supabase, verifiedUser));
            if (!account) {
                role = 'unassigned';
            } else {
                role = account.role;
                requestHeaders.set(
                    FORWARDED_SESSION_HEADER,
                    encodeForwardedSession({
                        userId: verifiedUser.id,
                        account,
                        avatarUrl: avatarUrlFromMetadata(verifiedUser.user_metadata),
                    }),
                );
            }
        } catch {
            role = 'unassigned';
        }
    }

    const decision = decideAccess({
        authenticated: Boolean(user),
        role,
        pathname: pathWithSearch,
        emailVerified: user ? isEmailVerified(user) : undefined,
        userEmail: user?.email ?? null,
    });

    if (!decision.allow) {
        if (pathname.startsWith('/api/admin/api') || pathname.startsWith('/api/settings/api-keys')) {
            const status = user ? 403 : 401;
            const message = !user
                ? 'Sign in to continue.'
                : pathname.startsWith('/api/admin/api')
                  ? 'You do not have access to API controls.'
                  : 'Only the account owner can create or revoke API keys.';
            return withSessionCookies(
                client.getResponse(),
                NextResponse.json({ error: { code: status === 401 ? 'unauthorized' : 'forbidden', message } }, { status, headers: { 'cache-control': 'no-store' } }),
            );
        }
        const redirectUrl = new URL(decision.redirectTo, request.url);
        const url = request.nextUrl.clone();
        url.pathname = redirectUrl.pathname;
        url.search = redirectUrl.search;
        return withSessionCookies(client.getResponse(), NextResponse.redirect(url));
    }

    if (sessionDowngraded) {
        return clearReplacedSession(request, NextResponse.next({ request: { headers: requestHeaders } }));
    }

    return withSessionCookies(client.getResponse(), NextResponse.next({ request: { headers: requestHeaders } }));
}

export const config = {
    matcher: ['/((?!_next/static|_next/image|favicon.ico|assets/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)'],
};
