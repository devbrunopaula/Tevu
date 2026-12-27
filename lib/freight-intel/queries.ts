import { COST_PROFILE_DEFAULTS } from '@/lib/cost-profile/defaults';
import { calculateCostProfileMetrics } from '@/lib/cost-profile/calculations';
import { COST_PROFILE_SELECT_COLUMNS, mapCostProfileRow } from '@/lib/cost-profile/schema';
import type { CostProfileRecord } from '@/lib/cost-profile/types';
import { ratesFromCostProfile, type CostRates } from '@/lib/freight-intel/calculator';
import { mapFreightIntelLoad } from '@/lib/freight-intel/map-load';
import type { FreightIntelLoad } from '@/lib/freight-intel/types';
import { createClient } from '@/lib/supabase/server';

const LOAD_COLUMNS =
    'id, tenant_id, load_number, status, origin_city, origin_state, destination_city, destination_state, pickup_date, delivery_date, loaded_miles, deadhead_miles, linehaul_cents, fsc_cents, accessorials_cents, bco_gross_cents, rpm, parsed_payload, created_at, broker_or_agent, agent_code, driver_name';

export type FreightIntelSource = {
    loads: FreightIntelLoad[];
    costProfile: CostProfileRecord;
    costProfileSaved: boolean;
    rates: CostRates;
    dieselByState: Record<string, number>;
    error: string | null;
};

/** Tenant-scoped Freight Intel source. RLS plus an explicit company filter keep rows inside the signed-in company. */
export async function loadFreightIntelSource(tenantId: string): Promise<FreightIntelSource> {
    const fallbackMetrics = calculateCostProfileMetrics(COST_PROFILE_DEFAULTS);
    const empty: FreightIntelSource = {
        loads: [],
        costProfile: { ...COST_PROFILE_DEFAULTS },
        costProfileSaved: false,
        rates: ratesFromCostProfile({
            breakEvenPerMile: fallbackMetrics.breakEvenPerMile,
            fuelPricePerGallon: COST_PROFILE_DEFAULTS.fuelPricePerGallon,
            fuelMpg: COST_PROFILE_DEFAULTS.fuelMpg,
            targetRatePerMile: fallbackMetrics.targetRatePerMile,
        }),
        dieselByState: {},
        error: null,
    };
    try {
        const supabase = createClient();
        const [loadsResult, profileResult, dieselResult] = await Promise.all([
            supabase
                .from('loads')
                .select(LOAD_COLUMNS)
                .eq('tenant_id', tenantId)
                .neq('status', 'draft')
                .order('delivery_date', { ascending: false, nullsFirst: false })
                .limit(2000),
            supabase.from('cost_profiles').select(COST_PROFILE_SELECT_COLUMNS).eq('tenant_id', tenantId).maybeSingle(),
            supabase.from('state_diesel_prices').select('state_code, pump_price, as_of_date').order('as_of_date', { ascending: false }).limit(120),
        ]);
        if (loadsResult.error) {
            return { ...empty, error: 'Freight Intel data is unavailable right now.' };
        }
        const saved = Boolean(profileResult.data) && !profileResult.error;
        const costProfile = saved ? mapCostProfileRow(profileResult.data as Record<string, unknown>) : { ...COST_PROFILE_DEFAULTS };
        const metrics = calculateCostProfileMetrics(costProfile);
        const dieselByState: Record<string, number> = {};
        if (!dieselResult.error) {
            for (const row of (dieselResult.data as Array<{ state_code?: string; pump_price?: number }> | null) ?? []) {
                if (row.state_code && row.pump_price && dieselByState[row.state_code] == null) {
                    dieselByState[row.state_code] = Number(row.pump_price);
                }
            }
        }
        return {
            loads: ((loadsResult.data as Record<string, unknown>[] | null) ?? []).map(mapFreightIntelLoad),
            costProfile,
            costProfileSaved: saved,
            rates: ratesFromCostProfile({
                breakEvenPerMile: metrics.breakEvenPerMile,
                fuelPricePerGallon: costProfile.fuelPricePerGallon,
                fuelMpg: costProfile.fuelMpg,
                targetRatePerMile: metrics.targetRatePerMile,
            }),
            dieselByState,
            error: null,
        };
    } catch {
        return { ...empty, error: 'Freight Intel data is unavailable right now.' };
    }
}

export function ratesFromProfile(profile: CostProfileRecord, saved: boolean): CostRates {
    const metrics = calculateCostProfileMetrics(saved ? profile : COST_PROFILE_DEFAULTS);
    return ratesFromCostProfile({
        breakEvenPerMile: metrics.breakEvenPerMile,
        fuelPricePerGallon: profile.fuelPricePerGallon,
        fuelMpg: profile.fuelMpg,
        targetRatePerMile: metrics.targetRatePerMile,
    });
}
