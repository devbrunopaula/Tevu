import { createServerClient, type CookieOptions } from '@supabase/ssr';
import type { NextRequest, NextResponse } from 'next/server';
import { getSupabaseEnv } from '@/lib/supabase/env';

type PendingCookie = { name: string; value: string; options: CookieOptions };

/**
 * Supabase client for Route Handlers — collects auth cookie writes so they can
 * be attached to `NextResponse.redirect()` (required in the App Router).
 */
export function createSupabaseRouteHandlerClient(request: NextRequest) {
    const env = getSupabaseEnv();
    if (!env) {
        return null;
    }

    const pending: PendingCookie[] = [];

    const supabase = createServerClient(env.url, env.anonKey, {
        cookies: {
            getAll() {
                return request.cookies.getAll();
            },
            setAll(cookiesToSet) {
                cookiesToSet.forEach(({ name, value, options }) => {
                    pending.push({ name, value, options });
                    request.cookies.set(name, value);
                });
            },
        },
    });

    function attachCookies(response: NextResponse) {
        for (const { name, value, options } of pending) {
            response.cookies.set(name, value, options);
        }
        return response;
    }

    return { supabase, attachCookies };
}