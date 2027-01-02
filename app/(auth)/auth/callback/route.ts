import {
    isEmailConfirmationCallbackNext,
    parseEmailOtpCallbackType,
    resolveAuthCallbackFailureRedirect,
    resolveAuthCallbackSuccessRedirect,
} from '@/lib/auth/auth-callback';
import { resolvePostEmailConfirmRedirect } from '@/lib/auth/post-auth-redirect-server';
import { stampSignInSessionWithWriter } from '@/lib/auth/active-session-server';
import { secureCookie } from '@/lib/auth/active-session';
import { safeNextPath } from '@/lib/auth/access';
import { getSupabaseEnv } from '@/lib/supabase/env';
import { createSupabaseRouteHandlerClient } from '@/lib/supabase/route-handler';
import { NextRequest, NextResponse } from 'next/server';

function publicOrigin(request: NextRequest, fallback: string) {
    const forwardedHost = request.headers.get('x-forwarded-host')?.split(',')[0]?.trim();
    const forwardedProto = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim();
    if (forwardedHost) {
        return `${forwardedProto || 'https'}://${forwardedHost}`;
    }
    return fallback;
}

async function completeAuthCallback(request: NextRequest, requestUrl: URL, nextParam: string | null) {
    const client = createSupabaseRouteHandlerClient(request);
    if (!client) {
        return NextResponse.redirect(new URL('/setup', publicOrigin(request, requestUrl.origin)));
    }

    const code = requestUrl.searchParams.get('code');
    const tokenHash = requestUrl.searchParams.get('token_hash');
    const otpType = parseEmailOtpCallbackType(requestUrl.searchParams.get('type'));
    const next = safeNextPath(nextParam);
    const emailFlow = isEmailConfirmationCallbackNext(next);

    let success = false;
    let attemptedEmailConfirmation = emailFlow;

    if (tokenHash && otpType) {
        attemptedEmailConfirmation = true;
        const { error } = await client.supabase.auth.verifyOtp({
            token_hash: tokenHash,
            type: otpType,
        });
        success = !error;
    } else if (code) {
        const { error } = await client.supabase.auth.exchangeCodeForSession(code);
        success = !error;
    }

    const secure = secureCookie(request.headers.get('x-forwarded-proto') ?? requestUrl.protocol.replace(':', ''));

    if (success) {
        let destination = resolveAuthCallbackSuccessRedirect(nextParam);
        if (emailFlow || attemptedEmailConfirmation) {
            const { data: userData } = await client.supabase.auth.getUser();
            if (userData.user) {
                destination = await resolvePostEmailConfirmRedirect(client.supabase, userData.user);
            }
        }
        const redirect = NextResponse.redirect(new URL(destination, publicOrigin(request, requestUrl.origin)));
        client.attachCookies(redirect);
        try {
            await stampSignInSessionWithWriter(
                client.supabase,
                (name, value, options) => {
                    redirect.cookies.set(name, value, options);
                },
                secure,
            );
        } catch {
            // Session stamp failed; Supabase cookies still allow confirm-email/onboarding retry.
        }
        client.attachCookies(redirect);
        return redirect;
    }

    const failurePath = resolveAuthCallbackFailureRedirect(nextParam, { attemptedEmailConfirmation });
    return NextResponse.redirect(new URL(failurePath, publicOrigin(request, requestUrl.origin)));
}

export async function GET(request: NextRequest) {
    const requestUrl = new URL(request.url);
    if (!getSupabaseEnv()) {
        return NextResponse.redirect(new URL('/setup', publicOrigin(request, requestUrl.origin)));
    }

    const nextParam = requestUrl.searchParams.get('next');
    const code = requestUrl.searchParams.get('code');
    const tokenHash = requestUrl.searchParams.get('token_hash');
    const otpType = parseEmailOtpCallbackType(requestUrl.searchParams.get('type'));

    if (!code && !(tokenHash && otpType)) {
        const failurePath = resolveAuthCallbackFailureRedirect(nextParam, {
            attemptedEmailConfirmation: isEmailConfirmationCallbackNext(safeNextPath(nextParam)),
        });
        return NextResponse.redirect(new URL(failurePath, publicOrigin(request, requestUrl.origin)));
    }

    return completeAuthCallback(request, requestUrl, nextParam);
}