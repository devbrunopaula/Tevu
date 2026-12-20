import { apiError } from '@/lib/api/v1/errors';
import { SupabaseApiStore } from '@/lib/api/v1/supabase-store';
import { createClient } from '@/lib/supabase/server';
import { createServiceRoleClient } from '@/lib/supabase/service-role';

export function userApiStore(): SupabaseApiStore {
    return new SupabaseApiStore(createClient());
}

export function serviceApiStore(): SupabaseApiStore {
    return new SupabaseApiStore(createServiceRoleClient());
}

export async function runApi(work: () => Promise<Response>): Promise<Response> {
    try {
        return await work();
    } catch {
        return apiError(503, 'unavailable', 'The API is temporarily unavailable.');
    }
}
