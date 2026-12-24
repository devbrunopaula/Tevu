import { COST_PROFILE_DEFAULTS } from '@/lib/cost-profile/defaults';
import { mapCostProfileRow } from '@/lib/cost-profile/schema';
import type { CostProfileRecord } from '@/lib/cost-profile/types';
import { asNumber, asString, equipmentTypeFromPayload } from '@/lib/profit-map/payload';
import type { ProfitMapLoad } from '@/lib/profit-map/types';
import { createClient } from '@/lib/supabase/server';

const LOAD_COLUMNS =
    'id, tenant_id, status, origin_city, origin_state, destination_city, destination_state, pickup_date, delivery_date, loaded_miles, linehaul_cents, fsc_cents, accessorials_cents, bco_gross_cents, rpm, parsed_payload, created_at';

const COST_COLUMNS =
    'tenant_id, mode, monthly_miles, estimated_annual_miles, insurance_monthly, license_plates_monthly, permits_prepass_monthly, permits_annual, truck_trailer_payment_monthly, eld_software_monthly, fuel_monthly, food_monthly, freight_costs_monthly, maintenance_tires_monthly, misc_variable_monthly, fuel_price_per_gallon, fuel_mpg, maintenance_per_mile, tires_per_mile, driver_pay_per_mile, target_margin_percent, solo_all_other_per_mile';

export type ProfitMapSource = {
    loads: ProfitMapLoad[];
    costProfile: CostProfileRecord;
    costProfileSaved: boolean;
    equipmentHint: string | null;
    error: string | null;
};

function mapLoad(row: Record<string, unknown>): ProfitMapLoad {
    return {
        id: String(row.id),
        tenantId: String(row.tenant_id),
        status: asString(row.status) ?? 'booked',
        originCity: asString(row.origin_city),
        originState: asString(row.origin_state),
        destinationCity: asString(row.destination_city),
        destinationState: asString(row.destination_state),
        pickupDate: asString(row.pickup_date),
        deliveryDate: asString(row.delivery_date),
        loadedMiles: asNumber(row.loaded_miles),
        linehaulCents: asNumber(row.linehaul_cents),
        fscCents: asNumber(row.fsc_cents),
        accessorialsCents: asNumber(row.accessorials_cents),
        bcoGrossCents: asNumber(row.bco_gross_cents),
        rpm: asNumber(row.rpm),
        equipmentType: equipmentTypeFromPayload(row.parsed_payload),
        createdAt: asString(row.created_at),
    };
}

/** Tenant-scoped Profit Map source. RLS plus an explicit company filter keep rows inside the signed-in company. */
export async function loadProfitMapSource(tenantId: string): Promise<ProfitMapSource> {
    try {
        const supabase = createClient();
        const [loadsResult, profileResult, truckResult] = await Promise.all([
            supabase.from('loads').select(LOAD_COLUMNS).eq('tenant_id', tenantId).neq('status', 'draft').limit(2000),
            supabase.from('cost_profiles').select(COST_COLUMNS).eq('tenant_id', tenantId).maybeSingle(),
            supabase.from('tenant_truck_setup').select('equipment_type').eq('tenant_id', tenantId).maybeSingle(),
        ]);
        if (loadsResult.error) {
            return {
                loads: [],
                costProfile: { ...COST_PROFILE_DEFAULTS },
                costProfileSaved: false,
                equipmentHint: null,
                error: 'Profit Map data is unavailable right now.',
            };
        }
        const saved = Boolean(profileResult.data) && !profileResult.error;
        return {
            loads: ((loadsResult.data as Record<string, unknown>[] | null) ?? []).map(mapLoad),
            costProfile: saved ? mapCostProfileRow(profileResult.data as Record<string, unknown>) : { ...COST_PROFILE_DEFAULTS },
            costProfileSaved: saved,
            equipmentHint: asString((truckResult.data as { equipment_type?: string | null } | null)?.equipment_type),
            error: null,
        };
    } catch {
        return {
            loads: [],
            costProfile: { ...COST_PROFILE_DEFAULTS },
            costProfileSaved: false,
            equipmentHint: null,
            error: 'Profit Map data is unavailable right now.',
        };
    }
}
