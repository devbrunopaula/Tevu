import { searchExtrasFromPayload } from '@/lib/loads/search';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import type { ReportsApiStore } from '@/lib/reports/api-handlers';
import type { ReportSourceBundle, ReportSourceLoad } from '@/lib/reports/types';

export class MemoryReportsStore implements ReportsApiStore {
    constructor(private readonly bundles: Map<string, ReportSourceBundle>) {}

    async loadBundle(tenantId: string): Promise<ReportSourceBundle> {
        return (
            this.bundles.get(tenantId) ?? {
                tenantId,
                companyName: 'Your company',
                loads: [],
                settlements: [],
                fuel: [],
                maintenance: [],
                costPerMile: 0,
                driverPayPerMile: 0,
                truckCostPerMile: 0,
            }
        );
    }
}

export class SupabaseReportsStore implements ReportsApiStore {
    async loadBundle(tenantId: string): Promise<ReportSourceBundle> {
        const client = createServiceRoleClient();
        const [tenant, loads, settlements, items, fuel, logs, units, cost] = await Promise.all([
            client.from('tenants').select('name').eq('id', tenantId).maybeSingle(),
            client.from('loads').select('*').eq('tenant_id', tenantId),
            client.from('driver_settlements').select('*').eq('tenant_id', tenantId),
            client.from('driver_settlement_items').select('*').eq('tenant_id', tenantId),
            client.from('fuel_purchases').select('*').eq('tenant_id', tenantId),
            client.from('equipment_maintenance_logs').select('*').eq('tenant_id', tenantId),
            client.from('equipment_units').select('id, unit_number').eq('tenant_id', tenantId),
            client.from('cost_profiles').select('break_even_per_mile, driver_pay_per_mile').eq('tenant_id', tenantId).maybeSingle(),
        ]);
        const unitLabel = new Map(((units.data as Array<{ id: string; unit_number: string }> | null) ?? []).map((row) => [row.id, row.unit_number]));
        const itemsBy = new Map<string, ReportSourceBundle['settlements'][number]['items']>();
        for (const row of (items.data as Record<string, unknown>[] | null) ?? []) {
            const settlementId = String(row.settlement_id);
            const list = itemsBy.get(settlementId) ?? [];
            list.push({
                id: String(row.id),
                kind: String(row.kind ?? ''),
                description: String(row.description ?? ''),
                amountCents: Number(row.amount_cents ?? 0),
                included: row.included !== false,
            });
            itemsBy.set(settlementId, list);
        }
        const mappedLoads: ReportSourceLoad[] = ((loads.data as Record<string, unknown>[] | null) ?? []).map((row) => {
            const extras = searchExtrasFromPayload(row.parsed_payload);
            return {
                id: String(row.id),
                tenantId: String(row.tenant_id),
                loadNumber: (row.load_number as string | null) ?? null,
                status: String(row.status ?? ''),
                agentCode: (row.agent_code as string | null) ?? null,
                driverName: (row.driver_name as string | null) ?? null,
                originCity: (row.origin_city as string | null) ?? null,
                originState: (row.origin_state as string | null) ?? null,
                destinationCity: (row.destination_city as string | null) ?? null,
                destinationState: (row.destination_state as string | null) ?? null,
                pickupDate: (row.pickup_date as string | null) ?? null,
                deliveryDate: (row.delivery_date as string | null) ?? null,
                loadedMiles: row.loaded_miles == null ? null : Number(row.loaded_miles),
                deadheadMiles: row.deadhead_miles == null ? null : Number(row.deadhead_miles),
                linehaulCents: row.linehaul_cents == null ? null : Number(row.linehaul_cents),
                fscCents: row.fsc_cents == null ? null : Number(row.fsc_cents),
                accessorialsCents: row.accessorials_cents == null ? null : Number(row.accessorials_cents),
                bcoGrossCents: row.bco_gross_cents == null ? null : Number(row.bco_gross_cents),
                rpm: row.rpm == null ? null : Number(row.rpm),
                brokerOrAgent: (row.broker_or_agent as string | null) ?? null,
                truckNumber: extras.truckNumber,
                trailerNumber: extras.trailerNumber,
                referenceNumber: extras.referenceNumber,
                customerName: extras.customerName ?? ((row.broker_or_agent as string | null) ?? null),
                shipperName: extras.customerName ?? ((row.broker_or_agent as string | null) ?? null),
            };
        });
        return {
            tenantId,
            companyName: String((tenant.data as { name?: string } | null)?.name ?? 'Your company'),
            loads: mappedLoads.filter((row) => row.tenantId === tenantId),
            settlements: ((settlements.data as Record<string, unknown>[] | null) ?? [])
                .filter((row) => String(row.tenant_id) === tenantId)
                .map((row) => ({
                    id: String(row.id),
                    tenantId: String(row.tenant_id),
                    driverUserId: (row.driver_user_id as string | null) ?? null,
                    driverName: String(row.driver_name ?? ''),
                    truckLabel: (row.truck_label as string | null) ?? null,
                    periodStart: String(row.period_start ?? ''),
                    periodEnd: String(row.period_end ?? ''),
                    status: String(row.status ?? ''),
                    grossPayCents: Number(row.gross_pay_cents ?? 0),
                    additionsCents: Number(row.additions_cents ?? 0),
                    deductionsCents: Number(row.deductions_cents ?? 0),
                    netPayCents: Number(row.net_pay_cents ?? 0),
                    items: itemsBy.get(String(row.id)) ?? [],
                })),
            fuel: ((fuel.data as Record<string, unknown>[] | null) ?? [])
                .filter((row) => String(row.tenant_id) === tenantId)
                .map((row) => ({
                    id: String(row.id),
                    tenantId: String(row.tenant_id),
                    purchasedAt: String(row.purchased_at ?? ''),
                    gallons: Number(row.gallons ?? 0),
                    totalCents: Number(row.total_cents ?? 0),
                    fuelType: String(row.fuel_type ?? 'diesel'),
                    vehicleExternalId: (row.vehicle_external_id as string | null) ?? null,
                })),
            maintenance: ((logs.data as Record<string, unknown>[] | null) ?? [])
                .filter((row) => String(row.tenant_id) === tenantId)
                .map((row) => ({
                    id: String(row.id),
                    tenantId: String(row.tenant_id),
                    serviceDate: String(row.service_date ?? ''),
                    category: String(row.category ?? ''),
                    title: String(row.title ?? ''),
                    costCents: Number(row.cost_cents ?? 0),
                    unitLabel: unitLabel.get(String(row.unit_id)) ?? null,
                })),
            costPerMile: Number((cost.data as { break_even_per_mile?: number } | null)?.break_even_per_mile ?? 0),
            driverPayPerMile: Number((cost.data as { driver_pay_per_mile?: number } | null)?.driver_pay_per_mile ?? 0),
            truckCostPerMile: 0,
        };
    }
}
