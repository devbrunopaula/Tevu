import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { getSupabaseEnv, SupabaseNotConfiguredError } from '@/lib/supabase/env';

/**
 * Server-component Supabase client. Cookie writes are best-effort here;
 * middleware refreshes the session when the component cannot set cookies.
 */
export function createClient() {
    const env = getSupabaseEnv();
    if (!env) {
        throw new SupabaseNotConfiguredError();
    }

    const cookieStore = cookies();

    return createServerClient(env.url, env.anonKey, {
        cookies: {
            getAll() {
                return cookieStore.getAll();
            },
            setAll(cookiesToSet) {
                try {
                    cookiesToSet.forEach(({ name, value, options }) => {
                        cookieStore.set(name, value, options);
                    });
                } catch {
                    // Server Components cannot always write cookies. Middleware covers refresh.
                }
            },
        },
    });
}
