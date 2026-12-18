import { loadAccount } from '@/lib/auth/account';
import { decideAccess, type AppRole } from '@/lib/auth/access';
import { avatarUrlFromMetadata, encodeForwardedSession, FORWARDED_SESSION_HEADER } from '@/lib/auth/forwarded-session';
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

export async function middleware(request: NextRequest) {
    const { pathname, search } = request.nextUrl;
    const pathWithSearch = `${pathname}${search}`;

    if (!getSupabaseEnv()) {
        if (pathname === '/setup') {
            return NextResponse.next();
        }
        return rewriteSetup(request);
    }

    const requestHeaders = new Headers(request.headers);
    requestHeaders.delete(FORWARDED_SESSION_HEADER);
    requestHeaders.set('x-dashve-pathname', pathWithSearch);
    const client = createMiddlewareClient(request, requestHeaders);
    if (!client) {
        return rewriteSetup(request);
    }

    let user: Awaited<ReturnType<typeof client.supabase.auth.getUser>>['data']['user'] = null;
    try {
        const { data } = await client.supabase.auth.getUser();
        user = data.user;
    } catch {
        user = null;
    }

    let role: AppRole | null = null;
    if (user) {
        try {
            const account = await loadAccount(client.supabase, user);
            role = account.role;
            requestHeaders.set(
                FORWARDED_SESSION_HEADER,
                encodeForwardedSession({
                    userId: user.id,
                    account,
                    avatarUrl: avatarUrlFromMetadata(user.user_metadata),
                }),
            );
        } catch {
            role = 'unassigned';
        }
    }

    const decision = decideAccess({
        authenticated: Boolean(user),
        role,
        pathname: pathWithSearch,
    });

    if (!decision.allow) {
        const redirectUrl = new URL(decision.redirectTo, request.url);
        const url = request.nextUrl.clone();
        url.pathname = redirectUrl.pathname;
        url.search = redirectUrl.search;
        return withSessionCookies(client.getResponse(), NextResponse.redirect(url));
    }

    return withSessionCookies(client.getResponse(), NextResponse.next({ request: { headers: requestHeaders } }));
}

export const config = {
    matcher: ['/((?!_next/static|_next/image|favicon.ico|assets/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)'],
};
