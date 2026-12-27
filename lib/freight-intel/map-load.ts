import type { FreightIntelLoad } from '@/lib/freight-intel/types';
import { deadheadMilesFromPayload } from '@/lib/loads/reports';
import { normalizeEquipmentLabel } from '@/lib/profit-map/agents';
import { asNumber, asString, equipmentTypeFromPayload } from '@/lib/profit-map/payload';

export function mapFreightIntelLoad(row: Record<string, unknown>): FreightIntelLoad {
    const loadedMiles = asNumber(row.loaded_miles);
    const deadheadColumn = asNumber(row.deadhead_miles);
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
        loadedMiles,
        deadheadMiles: deadheadColumn ?? deadheadMilesFromPayload(row.parsed_payload, loadedMiles),
        linehaulCents: asNumber(row.linehaul_cents),
        fscCents: asNumber(row.fsc_cents),
        accessorialsCents: asNumber(row.accessorials_cents),
        bcoGrossCents: asNumber(row.bco_gross_cents),
        rpm: asNumber(row.rpm),
        equipmentType: normalizeEquipmentLabel(equipmentTypeFromPayload(row.parsed_payload)),
        brokerOrAgent: asString(row.broker_or_agent),
        agentCode: asString(row.agent_code),
        driverName: asString(row.driver_name),
        createdAt: asString(row.created_at),
    };
}
