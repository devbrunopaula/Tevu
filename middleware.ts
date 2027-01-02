import {
    ACTIVE_SESSION_COOKIE,
    ACTIVE_SESSION_REJECTED_HEADER,
    authCookieNamesToClear,
    decideActiveSession,
    decideDisplacedSession,
    expiredAuthCookieOptions,
    isAuthVerificationUnavailable,
    isManualSignOutMarker,
    isSingleSessionDisabled,
    MANUAL_SIGNOUT_COOKIE,
    OTHER_DEVICE_REASON,
    secureCookie,
    isSingleSessionDisabled,
    shouldEnforceActiveSession,
    type ActiveSessionDecision,
} from '@/lib/auth/active-session';
import { loadAccount } from '@/lib/auth/account';
import { userFromAccessClaims } from '@/lib/auth/access-claims';
import { decideAccess, isUngatedAssetPath, normalizePath, type AppRole } from '@/lib/auth/access';
import { settleTwo } from '@/lib/auth/parallel-lookups';
import { isEmailVerified } from '@/lib/auth/verified-email';
import { avatarUrlFromMetadata, encodeForwardedSession, FORWARDED_SESSION_HEADER } from '@/lib/auth/forwarded-session';
import { hasSupabaseAuthCookie, hintedUserFromAuthCookies, hintedUserRecord } from '@/lib/auth/session-hint';
import { resolveVerifiedAccount } from '@/lib/auth/verified-account';
import { getSupabaseEnv } from '@/lib/supabase/env';
import { createMiddlewareClient } from '@/lib/supabase/middleware';
import type { User } from '@supabase/supabase-js';
import { withStagingSeoHeaders } from '@/lib/seo/middleware-headers';
import { NextResponse, type NextRequest } from 'next/server';

function finalizeMiddlewareResponse(request: NextRequest, response: NextResponse) {
    return withStagingSeoHeaders(request, response);
}

function publicOrigin(request: NextRequest) {
    const forwardedHost = request.headers.get('x-forwarded-host')?.split(',')[0]?.trim();
    const forwardedProto = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim();
    if (forwardedHost) {
        return `${forwardedProto || 'https'}://${forwardedHost}`;
    }
    return request.nextUrl.origin;
}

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
        return clearReplacedSession(request, NextResponse.redirect(new URL(decision.location, publicOrigin(request))));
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
    if (isUngatedAssetPath(pathname)) {
        return finalizeMiddlewareResponse(request, NextResponse.next());
    }

    if (pathname === '/robots.txt' || pathname === '/sitemap.xml') {
        return finalizeMiddlewareResponse(request, NextResponse.next());
    }
    const pathWithSearch = `${pathname}${search}`;

    const env = getSupabaseEnv();
    if (!env) {
        if (pathname === '/setup') {
            return finalizeMiddlewareResponse(request, NextResponse.next());
        }
        return finalizeMiddlewareResponse(request, rewriteSetup(request));
    }

    const requestHeaders = new Headers(request.headers);
    requestHeaders.delete(FORWARDED_SESSION_HEADER);
    requestHeaders.delete(ACTIVE_SESSION_REJECTED_HEADER);
    requestHeaders.set('x-dashve-pathname', pathWithSearch);
    const requestId = request.headers.get('x-request-id') || crypto.randomUUID();
    requestHeaders.set('x-request-id', requestId);
    const client = createMiddlewareClient(request, requestHeaders);
    if (!client) {
        return finalizeMiddlewareResponse(request, rewriteSetup(request));
    }

    const hinted = hintedUserFromAuthCookies(request.cookies.getAll(), env.url);
    const hintedAccount = hinted ? loadAccount(client.supabase, hintedUserRecord(hinted)) : null;
    if (hintedAccount) {
        void hintedAccount.catch(() => undefined);
    }

    const enforceSession = !isSingleSessionDisabled() && shouldEnforceActiveSession(pathname);
    const hintedNonce =
        enforceSession && hinted
            ? client.supabase.from('user_active_sessions').select('session_nonce').eq('user_id', hinted.id).maybeSingle()
            : null;

    let user: User | null = null;
    let authVerificationUnavailable = false;
    try {
        // ES256 projects verify this locally from the cached JWKS. Passing no
        // token lets the client refresh a near-expiry session and write cookies.
        const verified = hinted ? await client.supabase.auth.getClaims(hinted.accessToken) : await client.supabase.auth.getClaims();
        user = userFromAccessClaims(verified.data?.claims);
        if (!user && isAuthVerificationUnavailable(verified.error)) {
            authVerificationUnavailable = true;
        }
    } catch {
        user = null;
        authVerificationUnavailable = true;
    }

    const signedInUser = user;
    const accountPromise = signedInUser
        ? resolveVerifiedAccount(signedInUser.id, hinted?.id ?? null, hintedAccount, () => loadAccount(client.supabase, signedInUser))
        : null;

    let sessionDowngraded = false;
    let prefetchedAccount: Awaited<NonNullable<typeof accountPromise>> | null | undefined;
    if (signedInUser && enforceSession && accountPromise) {
        if (hintedNonce && hinted?.id !== signedInUser.id) {
            void hintedNonce.then(
                () => undefined,
                () => undefined,
            );
        }
        const noncePromise = (async () => {
            if (hinted?.id === signedInUser.id && hintedNonce) {
                return hintedNonce;
            }
            return client.supabase.from('user_active_sessions').select('session_nonce').eq('user_id', signedInUser.id).maybeSingle();
        })();
        const [nonceResult, accountResult] = await settleTwo(noncePromise, accountPromise);
        let storedNonce: string | null = null;
        let lookupFailed = false;
        if (nonceResult.status !== 'fulfilled' || nonceResult.value.error) {
            lookupFailed = true;
        } else {
            const row = nonceResult.value.data as { session_nonce?: string | null } | null;
            storedNonce = row?.session_nonce ?? null;
        }
        prefetchedAccount = accountResult.status === 'fulfilled' ? accountResult.value : null;

        const sessionDecision = decideActiveSession({
            authenticated: true,
            pathname: pathWithSearch,
            cookieNonce: request.cookies.get(ACTIVE_SESSION_COOKIE)?.value ?? null,
            storedNonce,
            lookupFailed,
        });
        const sessionResponse = respondToSessionDecision(request, requestHeaders, sessionDecision);
        if (sessionResponse) {
            return finalizeMiddlewareResponse(request, sessionResponse);
        }
        if (sessionDecision.type === 'continue-signed-out') {
            user = null;
            sessionDowngraded = true;
            prefetchedAccount = undefined;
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
            return finalizeMiddlewareResponse(request, displacedResponse);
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
    let pendingApproval = false;
    if (user) {
        const verifiedUser = user;
        try {
            const account = prefetchedAccount !== undefined ? prefetchedAccount : accountPromise ? await accountPromise : null;
            if (!account) {
                role = 'unassigned';
            } else {
                role = account.role;
                pendingApproval = account.pendingApproval === true;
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
    } else if (accountPromise) {
        void accountPromise.then(
            () => undefined,
            () => undefined,
        );
    }

    if (pendingApproval) {
        const pendingPath = normalizePath(pathWithSearch);
        if (pendingPath !== '/pending-approval' && !pendingPath.startsWith('/auth/') && !pendingPath.startsWith('/api/auth/')) {
            const redirectUrl = new URL('/pending-approval', publicOrigin(request));
            return finalizeMiddlewareResponse(request, withSessionCookies(client.getResponse(), NextResponse.redirect(redirectUrl)));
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
        if (pathname.startsWith('/api/admin/') || pathname.startsWith('/api/settings/api-keys')) {
            const status = user ? 403 : 401;
            const message = !user
                ? 'Sign in to continue.'
                : pathname.startsWith('/api/settings/api-keys')
                  ? 'Only the account owner can create or revoke API keys.'
                  : pathname.startsWith('/api/admin/api')
                    ? 'You do not have access to API controls.'
                    : 'You do not have access to this admin page.';
            return finalizeMiddlewareResponse(
                request,
                withSessionCookies(
                    client.getResponse(),
                    NextResponse.json({ error: { code: status === 401 ? 'unauthorized' : 'forbidden', message } }, { status, headers: { 'cache-control': 'no-store' } }),
                ),
            );
        }
        const redirectUrl = new URL(decision.redirectTo, publicOrigin(request));
        return finalizeMiddlewareResponse(request, withSessionCookies(client.getResponse(), NextResponse.redirect(redirectUrl)));
    }

    if (!user && pathname === '/') {
        const url = request.nextUrl.clone();
        url.pathname = '/home';
        return finalizeMiddlewareResponse(
            request,
            withSessionCookies(client.getResponse(), NextResponse.rewrite(url, { request: { headers: requestHeaders } })),
        );
    }

    if (sessionDowngraded) {
        return finalizeMiddlewareResponse(request, clearReplacedSession(request, NextResponse.next({ request: { headers: requestHeaders } })));
    }

    return finalizeMiddlewareResponse(request, withSessionCookies(client.getResponse(), NextResponse.next({ request: { headers: requestHeaders } })));
}

export const config = {
    matcher: ['/((?!_next/static|_next/image|favicon.ico|assets/|splash(?:/|$)|sw\\.js$|manifest\\.webmanifest$|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)'],
};
