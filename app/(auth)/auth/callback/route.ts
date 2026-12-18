import { safeNextPath } from '@/lib/auth/access';
import { getSupabaseEnv } from '@/lib/supabase/env';
import { createClient } from '@/lib/supabase/server';
import { NextResponse } from 'next/server';

export async function GET(request: Request) {
    const requestUrl = new URL(request.url);
    if (!getSupabaseEnv()) {
        return NextResponse.redirect(new URL('/setup', requestUrl.origin));
    }

    const code = requestUrl.searchParams.get('code');
    const next = safeNextPath(requestUrl.searchParams.get('next'));
    if (code) {
        const supabase = createClient();
        const { error } = await supabase.auth.exchangeCodeForSession(code);
        if (!error) {
            return NextResponse.redirect(new URL(next, requestUrl.origin));
        }
    }

    return NextResponse.redirect(new URL('/auth/login?error=auth_callback', requestUrl.origin));
}
