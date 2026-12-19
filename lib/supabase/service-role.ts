import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { BillingConfigError } from '@/lib/stripe/errors';

/**
 * Service-role Supabase client. Bypasses RLS. Used only on the server to write
 * Stripe billing columns, which authenticated sessions are not allowed to change.
 */
export function createServiceRoleClient(): SupabaseClient {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ?? '';
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? '';
    if (!url || !serviceRoleKey) {
        throw new BillingConfigError('SUPABASE_SERVICE_ROLE_KEY is not set. Stripe billing updates require the Supabase service role.');
    }

    return createClient(url, serviceRoleKey, {
        auth: {
            persistSession: false,
            autoRefreshToken: false,
        },
    });
}
