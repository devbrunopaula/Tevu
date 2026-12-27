import { RATE_CONFIRMATION_FORWARDING_PURPOSE } from '@/lib/account/rate-confirmation-forwarding';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';

export async function fetchRateConfirmationForwardingToken(tenantId: string): Promise<{ ok: true; token: string } | { ok: false }> {
    const supabase = createBrowserSupabaseClient();
    if (!supabase || !tenantId) {
        return { ok: false };
    }
    const { data, error } = await supabase
        .from('tenant_inbound_addresses')
        .select('token')
        .eq('tenant_id', tenantId)
        .eq('purpose', RATE_CONFIRMATION_FORWARDING_PURPOSE)
        .eq('active', true)
        .maybeSingle();

    if (error || !data?.token) {
        return { ok: false };
    }
    return { ok: true, token: data.token };
}