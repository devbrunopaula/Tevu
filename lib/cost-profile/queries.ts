import { loadCostProfileAutoSources } from '@/lib/cost-profile/auto-sources';
import { COST_PROFILE_DEFAULTS } from '@/lib/cost-profile/defaults';
import { applyFuelAutoSources } from '@/lib/cost-profile/fuel-locks';
import { COST_PROFILE_SELECT_COLUMNS, mapCostProfileRow } from '@/lib/cost-profile/schema';
import type { CostProfileRecord } from '@/lib/cost-profile/types';
import { createClient } from '@/lib/supabase/server';

export async function getTenantCostProfile(tenantId: string): Promise<CostProfileRecord> {
    try {
        const supabase = createClient();
        const { data, error } = await supabase.from('cost_profiles').select(COST_PROFILE_SELECT_COLUMNS).eq('tenant_id', tenantId).maybeSingle();
        const mapped = error || !data ? { ...COST_PROFILE_DEFAULTS } : mapCostProfileRow(data as Record<string, unknown>);
        const auto = await loadCostProfileAutoSources(tenantId);
        return applyFuelAutoSources(mapped, auto);
    } catch {
        return { ...COST_PROFILE_DEFAULTS };
    }
}

export async function getTenantTruckUnitLabel(tenantId: string): Promise<string | null> {
    try {
        const supabase = createClient();
        const { data, error } = await supabase.from('tenant_truck_setup').select('truck_unit_number').eq('tenant_id', tenantId).maybeSingle();
        if (error) {
            return null;
        }
        const label = (data as { truck_unit_number?: string | null } | null)?.truck_unit_number?.trim();
        return label || null;
    } catch {
        return null;
    }
}
