import type { AppRole } from '@/lib/auth/access';
import { communicationDisplayName } from '@/lib/communication/display-name';
import { listTenantLoads } from '@/lib/loads/queries';
import { createClient } from '@/lib/supabase/server';
import { canManageSettlements, filterSettlementsForActor, isNecEligible } from '@/lib/settlements/access';
import {
    applicableDeductionRules,
    breakdownFromItems,
    buildDraftItems,
    filterEligibleFuel,
    filterEligibleLoads,
    nextStatementNumber,
} from '@/lib/settlements/calc';
import type {
    DeductionRuleRecord,
    DriverType,
    EligibleFuelStop,
    EligibleLoad,
    EscrowHistoryEntry,
    PayPlanRecord,
    SettlementDriverOption,
    SettlementItemRecord,
    SettlementRecord,
    YearEndDriverRow,
} from '@/lib/settlements/types';

const UNAVAILABLE = 'Settlements are unavailable right now.';

function asNumber(value: unknown): number {
    if (typeof value === 'number' && Number.isFinite(value)) {
        return value;
    }
    if (typeof value === 'string' && value.trim()) {
        const parsed = Number(value);
        return Number.isFinite(parsed) ? parsed : 0;
    }
    return 0;
}

function asString(value: unknown): string | null {
    return typeof value === 'string' && value.trim() ? value : null;
}

function asStringArray(value: unknown): string[] {
    return Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string') : [];
}

function asHistory(value: unknown): EscrowHistoryEntry[] {
    if (!Array.isArray(value)) {
        return [];
    }
    return value.flatMap((entry) => {
        if (!entry || typeof entry !== 'object') {
            return [];
        }
        const row = entry as Record<string, unknown>;
        const kind = row.kind === 'release' ? 'release' : 'withhold';
        return [
            {
                at: typeof row.at === 'string' ? row.at : new Date().toISOString(),
                kind,
                amountCents: asNumber(row.amountCents ?? row.amount_cents),
                settlementId: asString(row.settlementId ?? row.settlement_id),
                note: asString(row.note),
            },
        ];
    });
}

function mapPlan(row: Record<string, unknown>): PayPlanRecord {
    return {
        id: String(row.id),
        tenantId: String(row.tenant_id),
        name: String(row.name ?? ''),
        planType: row.plan_type as PayPlanRecord['planType'],
        driverType: row.driver_type as DriverType,
        percentOfGross: row.percent_of_gross == null ? null : asNumber(row.percent_of_gross),
        percentOfFsc: row.percent_of_fsc == null ? null : asNumber(row.percent_of_fsc),
        percentOfAccessorials: row.percent_of_accessorials == null ? null : asNumber(row.percent_of_accessorials),
        loadedCentsPerMile: row.loaded_cents_per_mile == null ? null : asNumber(row.loaded_cents_per_mile),
        emptyCentsPerMile: row.empty_cents_per_mile == null ? null : asNumber(row.empty_cents_per_mile),
        flatCentsPerLoad: row.flat_cents_per_load == null ? null : asNumber(row.flat_cents_per_load),
        isDefault: row.is_default === true,
        isActive: row.is_active !== false,
        assignedDriverUserIds: asStringArray(row.assigned_driver_user_ids),
        createdAt: String(row.created_at ?? ''),
        updatedAt: String(row.updated_at ?? ''),
    };
}

function mapRule(row: Record<string, unknown>): DeductionRuleRecord {
    return {
        id: String(row.id),
        tenantId: String(row.tenant_id),
        name: String(row.name ?? ''),
        category: row.category as DeductionRuleRecord['category'],
        frequency: row.frequency as DeductionRuleRecord['frequency'],
        amountCents: asNumber(row.amount_cents),
        driverUserId: asString(row.driver_user_id),
        driverName: asString(row.driver_name),
        truckLabel: asString(row.truck_label),
        isActive: row.is_active !== false,
        isEscrow: row.is_escrow === true,
        escrowBalanceCents: asNumber(row.escrow_balance_cents),
        escrowHistory: asHistory(row.escrow_history),
        createdAt: String(row.created_at ?? ''),
        updatedAt: String(row.updated_at ?? ''),
    };
}

function mapItem(row: Record<string, unknown>): SettlementItemRecord {
    return {
        id: String(row.id),
        tenantId: String(row.tenant_id),
        settlementId: String(row.settlement_id),
        kind: row.kind as SettlementItemRecord['kind'],
        loadId: asString(row.load_id),
        fuelPurchaseId: asString(row.fuel_purchase_id),
        deductionRuleId: asString(row.deduction_rule_id),
        description: String(row.description ?? ''),
        amountCents: asNumber(row.amount_cents),
        included: row.included !== false,
        sortOrder: asNumber(row.sort_order),
    };
}

function mapSettlement(row: Record<string, unknown>, items: SettlementItemRecord[]): SettlementRecord {
    return {
        id: String(row.id),
        tenantId: String(row.tenant_id),
        statementNumber: String(row.statement_number ?? ''),
        driverUserId: asString(row.driver_user_id),
        driverName: String(row.driver_name ?? ''),
        truckLabel: asString(row.truck_label),
        driverType: row.driver_type as DriverType,
        payPlanId: asString(row.pay_plan_id),
        periodStart: String(row.period_start ?? ''),
        periodEnd: String(row.period_end ?? ''),
        status: row.status as SettlementRecord['status'],
        loadsCount: asNumber(row.loads_count),
        grossPayCents: asNumber(row.gross_pay_cents),
        additionsCents: asNumber(row.additions_cents),
        fuelDeductionsCents: asNumber(row.fuel_deductions_cents),
        recurringEscrowCents: asNumber(row.recurring_escrow_cents),
        deductionsCents: asNumber(row.deductions_cents),
        netPayCents: asNumber(row.net_pay_cents),
        paymentMethod: asString(row.payment_method),
        paymentReference: asString(row.payment_reference),
        approvedAt: asString(row.approved_at),
        paidAt: asString(row.paid_at),
        createdAt: String(row.created_at ?? ''),
        updatedAt: String(row.updated_at ?? ''),
        items,
    };
}

export async function listPayPlans(tenantId: string): Promise<{ plans: PayPlanRecord[]; error: string | null }> {
    try {
        const supabase = createClient();
        const { data, error } = await supabase.from('driver_pay_plans').select('*').eq('tenant_id', tenantId).order('name');
        if (error) {
            return { plans: [], error: UNAVAILABLE };
        }
        return { plans: ((data as Record<string, unknown>[] | null) ?? []).map(mapPlan), error: null };
    } catch {
        return { plans: [], error: UNAVAILABLE };
    }
}

export async function listDeductionRules(tenantId: string): Promise<{ rules: DeductionRuleRecord[]; error: string | null }> {
    try {
        const supabase = createClient();
        const { data, error } = await supabase.from('settlement_deduction_rules').select('*').eq('tenant_id', tenantId).order('name');
        if (error) {
            return { rules: [], error: UNAVAILABLE };
        }
        return { rules: ((data as Record<string, unknown>[] | null) ?? []).map(mapRule), error: null };
    } catch {
        return { rules: [], error: UNAVAILABLE };
    }
}

export async function listSettlements(
    tenantId: string,
    actor: { role: AppRole; userId: string },
): Promise<{ settlements: SettlementRecord[]; error: string | null }> {
    try {
        const supabase = createClient();
        const { data, error } = await supabase.from('driver_settlements').select('*').eq('tenant_id', tenantId).order('created_at', { ascending: false });
        if (error) {
            return { settlements: [], error: UNAVAILABLE };
        }
        const rows = (data as Record<string, unknown>[] | null) ?? [];
        const ids = rows.map((row) => String(row.id));
        const itemsBySettlement = await loadItemsBySettlement(tenantId, ids);
        const settlements = rows.map((row) => mapSettlement(row, itemsBySettlement.get(String(row.id)) ?? []));
        return {
            settlements: filterSettlementsForActor(settlements, { role: actor.role, tenantId, userId: actor.userId }),
            error: null,
        };
    } catch {
        return { settlements: [], error: UNAVAILABLE };
    }
}

export async function getSettlement(
    tenantId: string,
    id: string,
    actor: { role: AppRole; userId: string },
): Promise<{ settlement: SettlementRecord | null; error: string | null }> {
    try {
        const supabase = createClient();
        const { data, error } = await supabase.from('driver_settlements').select('*').eq('tenant_id', tenantId).eq('id', id).maybeSingle();
        if (error) {
            return { settlement: null, error: UNAVAILABLE };
        }
        if (!data) {
            return { settlement: null, error: null };
        }
        const items = await loadItemsBySettlement(tenantId, [id]);
        const settlement = mapSettlement(data as Record<string, unknown>, items.get(id) ?? []);
        const visible = filterSettlementsForActor([settlement], { role: actor.role, tenantId, userId: actor.userId });
        return { settlement: visible[0] ?? null, error: null };
    } catch {
        return { settlement: null, error: UNAVAILABLE };
    }
}

async function loadItemsBySettlement(tenantId: string, settlementIds: string[]): Promise<Map<string, SettlementItemRecord[]>> {
    const map = new Map<string, SettlementItemRecord[]>();
    if (settlementIds.length === 0) {
        return map;
    }
    const supabase = createClient();
    const { data } = await supabase.from('driver_settlement_items').select('*').eq('tenant_id', tenantId).in('settlement_id', settlementIds).order('sort_order');
    for (const row of (data as Record<string, unknown>[] | null) ?? []) {
        const item = mapItem(row);
        const list = map.get(item.settlementId) ?? [];
        list.push(item);
        map.set(item.settlementId, list);
    }
    return map;
}

export async function listSettlementDrivers(tenantId: string): Promise<SettlementDriverOption[]> {
    try {
        const supabase = createClient();
        const [members, setup, plans] = await Promise.all([
            supabase.rpc('list_tenant_members', { p_tenant_id: tenantId }),
            supabase.from('tenant_truck_setup').select('truck_unit_number').eq('tenant_id', tenantId).maybeSingle(),
            listPayPlans(tenantId),
        ]);
        const truckLabel = asString((setup.data as { truck_unit_number?: string | null } | null)?.truck_unit_number);
        const rows = Array.isArray(members.data) ? (members.data as Array<{ user_id: string; full_name: string | null; email?: string | null; role: string }>) : [];
        return rows
            .filter((row) => row.role === 'driver' || row.role === 'tenant_owner')
            .map((row) => {
                const assigned = plans.plans.find((plan) => plan.assignedDriverUserIds.includes(row.user_id) && plan.isActive);
                const fallback = plans.plans.find((plan) => plan.isDefault && plan.isActive) ?? plans.plans.find((plan) => plan.isActive) ?? null;
                const plan = assigned ?? fallback;
                return {
                    userId: row.user_id,
                    name: communicationDisplayName(null, row.full_name, row.email ?? null) || 'Driver',
                    role: row.role,
                    driverType: plan?.driverType ?? (row.role === 'tenant_owner' ? 'owner_operator' : 'company_driver'),
                    truckLabel,
                    payPlanId: plan?.id ?? null,
                };
            });
    } catch {
        return [];
    }
}

export async function listEligibleLoads(tenantId: string): Promise<EligibleLoad[]> {
    const listed = await listTenantLoads(tenantId);
    return listed.loads.map((load) => ({
        id: load.id,
        loadNumber: load.loadNumber,
        driverName: load.driverName,
        truckNumber: load.truckNumber ?? null,
        deliveryDate: load.deliveryDate,
        deliveredAt: load.deliveredAt ?? load.deliveryAt,
        loadedMiles: load.loadedMiles,
        deadheadMiles: load.deadheadMiles ?? 0,
        linehaulCents: load.linehaulCents,
        fscCents: load.fscCents,
        accessorialsCents: load.accessorialsCents,
        status: load.status,
    }));
}

export async function listFuelStops(tenantId: string): Promise<EligibleFuelStop[]> {
    const settlements = await listSettlementsUnscoped(tenantId);
    const deducted = new Map<string, { id: string; number: string }>();
    for (const settlement of settlements) {
        for (const item of settlement.items) {
            if (item.included && item.fuelPurchaseId && settlement.status !== 'draft') {
                deducted.set(item.fuelPurchaseId, { id: settlement.id, number: settlement.statementNumber });
            }
        }
    }
    try {
        const supabase = createClient();
        const { data, error } = await supabase
            .from('fuel_purchases')
            .select('id, purchased_at, gallons, total_cents, vendor, payment_method, vehicle_external_id, pump_price_per_gallon, carrier_discount_price_per_gallon')
            .eq('tenant_id', tenantId)
            .order('purchased_at', { ascending: false });
        if (error) {
            return [];
        }
        return ((data as Record<string, unknown>[] | null) ?? []).map((row) => {
            const gallons = asNumber(row.gallons);
            const totalCents = asNumber(row.total_cents);
            const discount = row.carrier_discount_price_per_gallon == null ? null : asNumber(row.carrier_discount_price_per_gallon);
            const pump = row.pump_price_per_gallon == null ? null : asNumber(row.pump_price_per_gallon);
            const price = discount ?? pump ?? (gallons > 0 ? totalCents / 100 / gallons : null);
            const hit = deducted.get(String(row.id));
            return {
                id: String(row.id),
                purchasedAt: String(row.purchased_at ?? ''),
                gallons,
                totalCents,
                pricePerGallon: price,
                vendor: asString(row.vendor),
                paymentMethod: asString(row.payment_method),
                vehicleExternalId: asString(row.vehicle_external_id),
                deductedSettlementId: hit?.id ?? null,
                deductedStatementNumber: hit?.number ?? null,
            };
        });
    } catch {
        return [];
    }
}

async function listSettlementsUnscoped(tenantId: string): Promise<SettlementRecord[]> {
    const listed = await listSettlements(tenantId, { role: 'tenant_owner', userId: '00000000-0000-4000-8000-000000000000' });
    return listed.settlements;
}

export async function previewSettlementDraft(input: {
    tenantId: string;
    driver: SettlementDriverOption;
    plan: PayPlanRecord;
    viewMode: 'driver' | 'truck';
    periodStart: string;
    periodEnd: string;
}): Promise<{ items: Array<Omit<SettlementItemRecord, 'id' | 'tenantId' | 'settlementId'>>; loads: EligibleLoad[]; fuel: EligibleFuelStop[] }> {
    const [loads, fuel, rules] = await Promise.all([listEligibleLoads(input.tenantId), listFuelStops(input.tenantId), listDeductionRules(input.tenantId)]);
    const eligibleLoads = filterEligibleLoads(loads, {
        driverName: input.driver.name,
        truckLabel: input.driver.truckLabel,
        viewMode: input.viewMode,
        periodStart: input.periodStart,
        periodEnd: input.periodEnd,
    });
    const eligibleFuel = filterEligibleFuel(fuel, {
        truckLabel: input.driver.truckLabel,
        periodStart: input.periodStart,
        periodEnd: input.periodEnd,
    });
    const eligibleRules = applicableDeductionRules(rules.rules, {
        driverUserId: input.driver.userId,
        driverName: input.driver.name,
        truckLabel: input.driver.truckLabel,
        periodStart: input.periodStart,
        periodEnd: input.periodEnd,
    });
    return {
        items: buildDraftItems({ loads: eligibleLoads, plan: input.plan, fuel: eligibleFuel, rules: eligibleRules }),
        loads: eligibleLoads,
        fuel: eligibleFuel,
    };
}

export function yearEndRows(settlements: readonly SettlementRecord[], year: number): YearEndDriverRow[] {
    const paid = settlements.filter((row) => row.status === 'paid' && row.periodEnd.startsWith(String(year)));
    const byDriver = new Map<string, YearEndDriverRow>();
    for (const row of paid) {
        const key = row.driverUserId ?? row.driverName;
        const current = byDriver.get(key) ?? {
            driverUserId: row.driverUserId,
            driverName: row.driverName,
            driverType: row.driverType,
            grossPaidCents: 0,
            deductionsCents: 0,
            netPaidCents: 0,
            statementCount: 0,
            necEligible: isNecEligible(row.driverType),
        };
        current.grossPaidCents += row.grossPayCents + row.additionsCents;
        current.deductionsCents += row.deductionsCents;
        current.netPaidCents += row.netPayCents;
        current.statementCount += 1;
        byDriver.set(key, current);
    }
    return Array.from(byDriver.values()).sort((left, right) => left.driverName.localeCompare(right.driverName));
}

export function nextNumberForTenant(settlements: readonly SettlementRecord[], year: number): string {
    return nextStatementNumber(
        settlements.map((row) => row.statementNumber),
        year,
    );
}

export { breakdownFromItems, canManageSettlements };
