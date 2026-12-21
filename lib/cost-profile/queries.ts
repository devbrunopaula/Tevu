import { COST_PROFILE_DEFAULTS } from '@/lib/cost-profile/defaults';
import { mapCostProfileRow } from '@/lib/cost-profile/schema';
import type { CostProfileRecord } from '@/lib/cost-profile/types';
import { createClient } from '@/lib/supabase/server';

const SELECT_COLUMNS =
    'tenant_id, mode, estimated_annual_miles, insurance_monthly, permits_annual, truck_trailer_payment_monthly, eld_software_monthly, fuel_price_per_gallon, fuel_mpg, maintenance_per_mile, tires_per_mile, driver_pay_per_mile, target_margin_percent, solo_all_other_per_mile';

export async function getTenantCostProfile(tenantId: string): Promise<CostProfileRecord> {
    try {
        const supabase = createClient();
        const { data, error } = await supabase.from('cost_profiles').select(SELECT_COLUMNS).eq('tenant_id', tenantId).maybeSingle();
        if (error || !data) {
            return { ...COST_PROFILE_DEFAULTS };
        }
        return mapCostProfileRow(data as Record<string, unknown>);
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
