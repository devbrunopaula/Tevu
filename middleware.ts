import { loadAccount } from '@/lib/auth/account';
import { decideAccess, type AppRole } from '@/lib/auth/access';
import { avatarUrlFromMetadata, encodeForwardedSession, FORWARDED_SESSION_HEADER } from '@/lib/auth/forwarded-session';
import { hintedUserFromAuthCookies, hintedUserRecord } from '@/lib/auth/session-hint';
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

    let user: Awaited<ReturnType<typeof client.supabase.auth.getUser>>['data']['user'] = null;
    try {
        const verified = hinted ? await client.supabase.auth.getUser(hinted.accessToken) : await client.supabase.auth.getUser();
        user = verified.data.user;
    } catch {
        user = null;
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
