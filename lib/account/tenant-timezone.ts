import { DEFAULT_TENANT_TIMEZONE, normalizeTenantTimezone } from '@/lib/time/tenant-timezone';
import { createClient } from '@/lib/supabase/server';

export async function getTenantTimezone(tenantId: string): Promise<string> {
    try {
        const supabase = createClient();
        const { data, error } = await supabase.from('tenant_truck_setup').select('timezone').eq('tenant_id', tenantId).maybeSingle();
        if (error) {
            return DEFAULT_TENANT_TIMEZONE;
        }
        const row = data as { timezone?: string | null } | null;
        return normalizeTenantTimezone(row?.timezone);
    } catch {
        return DEFAULT_TENANT_TIMEZONE;
    }
}