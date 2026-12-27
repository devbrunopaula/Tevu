import { COST_PROFILE_DEFAULTS } from '@/lib/cost-profile/defaults';
import { COST_PROFILE_SELECT_COLUMNS, mapCostProfileRow } from '@/lib/cost-profile/schema';
import type { CostProfileRecord } from '@/lib/cost-profile/types';
import { equipmentFromProfiles, normalizeEquipmentLabel } from '@/lib/profit-map/agents';
import { asNumber, asString, equipmentTypeFromPayload } from '@/lib/profit-map/payload';
import type { ProfitMapContact, ProfitMapLoad } from '@/lib/profit-map/types';
import { createClient } from '@/lib/supabase/server';

const LOAD_COLUMNS =
    'id, tenant_id, load_number, status, origin_city, origin_state, destination_city, destination_state, pickup_date, delivery_date, loaded_miles, linehaul_cents, fsc_cents, accessorials_cents, bco_gross_cents, rpm, parsed_payload, created_at, broker_or_agent, agent_code';

export type ProfitMapSource = {
    loads: ProfitMapLoad[];
    contacts: ProfitMapContact[];
    costProfile: CostProfileRecord;
    costProfileSaved: boolean;
    equipmentHint: string | null;
    profileEquipment: string[];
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
        equipmentType: normalizeEquipmentLabel(equipmentTypeFromPayload(row.parsed_payload)),
        createdAt: asString(row.created_at),
        loadNumber: asString(row.load_number),
        brokerOrAgent: asString(row.broker_or_agent),
        agentCode: asString(row.agent_code),
    };
}

function mapContact(row: Record<string, unknown>): ProfitMapContact {
    return {
        id: String(row.id),
        fullName: asString(row.full_name) ?? 'Contact',
        company: asString(row.company),
        contactType: asString(row.contact_type),
    };
}

const EMPTY_SOURCE: Omit<ProfitMapSource, 'error'> = {
    loads: [],
    contacts: [],
    costProfile: { ...COST_PROFILE_DEFAULTS },
    costProfileSaved: false,
    equipmentHint: null,
    profileEquipment: [],
};

/** Tenant-scoped Profit Map source. RLS plus an explicit company filter keep rows inside the signed-in company. */
export async function loadProfitMapSource(tenantId: string): Promise<ProfitMapSource> {
    try {
        const supabase = createClient();
        const [loadsResult, profileResult, truckResult, contactsResult, unitsResult] = await Promise.all([
            supabase.from('loads').select(LOAD_COLUMNS).eq('tenant_id', tenantId).neq('status', 'draft').limit(2000),
            supabase.from('cost_profiles').select(COST_PROFILE_SELECT_COLUMNS).eq('tenant_id', tenantId).maybeSingle(),
            supabase.from('tenant_truck_setup').select('equipment_type').eq('tenant_id', tenantId).maybeSingle(),
            supabase.from('contacts').select('id, full_name, company, contact_type').eq('tenant_id', tenantId).limit(500),
            supabase.from('equipment_units').select('unit_type').eq('tenant_id', tenantId).limit(500),
        ]);
        if (loadsResult.error) {
            return {
                ...EMPTY_SOURCE,
                error: 'Profit Map data is unavailable right now.',
            };
        }
        const saved = Boolean(profileResult.data) && !profileResult.error;
        const equipmentHint = asString((truckResult.data as { equipment_type?: string | null } | null)?.equipment_type);
        const unitTypes = ((unitsResult.data as Array<{ unit_type?: string | null }> | null) ?? []).map((row) => row.unit_type ?? '');
        return {
            loads: ((loadsResult.data as Record<string, unknown>[] | null) ?? []).map(mapLoad),
            contacts: contactsResult.error ? [] : ((contactsResult.data as Record<string, unknown>[] | null) ?? []).map(mapContact),
            costProfile: saved ? mapCostProfileRow(profileResult.data as Record<string, unknown>) : { ...COST_PROFILE_DEFAULTS },
            costProfileSaved: saved,
            equipmentHint,
            profileEquipment: equipmentFromProfiles(equipmentHint, unitTypes),
            error: null,
        };
    } catch {
        return {
            ...EMPTY_SOURCE,
            error: 'Profit Map data is unavailable right now.',
        };
    }
}
