import type { SupabaseClient } from '@supabase/supabase-js';
import { breakdownFromItems, nextStatementNumber } from '@/lib/settlements/calc';
import type { DeductionRuleRecord, PayPlanRecord, SettlementItemRecord, SettlementRecord } from '@/lib/settlements/types';
import type { DeductionWrite, PayPlanWrite, SettlementWrite, SettlementsApiStore } from '@/lib/api/v1/settlements-store';

function asNumber(value: unknown): number {
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (typeof value === 'string' && value.trim()) {
        const parsed = Number(value);
        return Number.isFinite(parsed) ? parsed : 0;
    }
    return 0;
}

function asString(value: unknown): string | null {
    return typeof value === 'string' && value ? value : null;
}

export class SupabaseSettlementsStore implements SettlementsApiStore {
    constructor(private readonly client: SupabaseClient) {}

    async listSettlements(tenantId: string): Promise<SettlementRecord[]> {
        const { data, error } = await this.client.from('driver_settlements').select('*').eq('tenant_id', tenantId).order('created_at', { ascending: false });
        if (error) throw new Error('list settlements');
        const rows = (data as Record<string, unknown>[] | null) ?? [];
        const items = await this.itemsFor(
            tenantId,
            rows.map((row) => String(row.id)),
        );
        return rows.map((row) => mapSettlement(row, items.get(String(row.id)) ?? []));
    }

    async getSettlement(tenantId: string, id: string): Promise<SettlementRecord | null> {
        const { data, error } = await this.client.from('driver_settlements').select('*').eq('tenant_id', tenantId).eq('id', id).maybeSingle();
        if (error) throw new Error('get settlement');
        if (!data) return null;
        const items = await this.itemsFor(tenantId, [id]);
        return mapSettlement(data as Record<string, unknown>, items.get(id) ?? []);
    }

    async createSettlement(tenantId: string, input: SettlementWrite, now: Date): Promise<SettlementRecord> {
        const existing = await this.listSettlements(tenantId);
        const items = input.items ?? [];
        const totals = breakdownFromItems(items);
        const { data, error } = await this.client
            .from('driver_settlements')
            .insert({
                tenant_id: tenantId,
                statement_number: nextStatementNumber(
                    existing.map((row) => row.statementNumber),
                    now.getUTCFullYear(),
                ),
                driver_user_id: input.driverUserId ?? null,
                driver_name: input.driverName,
                truck_label: input.truckLabel ?? null,
                driver_type: input.driverType,
                pay_plan_id: input.payPlanId ?? null,
                period_start: input.periodStart,
                period_end: input.periodEnd,
                status: input.status ?? 'draft',
                loads_count: totals.loadsCount,
                gross_pay_cents: totals.grossPayCents,
                additions_cents: totals.additionsCents,
                fuel_deductions_cents: totals.fuelDeductionsCents,
                recurring_escrow_cents: totals.recurringEscrowCents,
                deductions_cents: totals.deductionsCents,
                net_pay_cents: totals.netPayCents,
            })
            .select('*')
            .maybeSingle();
        if (error || !data) throw new Error('create settlement');
        const id = String((data as { id: string }).id);
        await this.replaceItems(tenantId, id, items);
        const saved = await this.getSettlement(tenantId, id);
        if (!saved) throw new Error('create settlement');
        return saved;
    }

    async updateSettlement(tenantId: string, id: string, input: Partial<SettlementWrite>, now: Date): Promise<SettlementRecord | null> {
        const current = await this.getSettlement(tenantId, id);
        if (!current) return null;
        const items = input.items ?? current.items;
        const totals = breakdownFromItems(items);
        const { error } = await this.client
            .from('driver_settlements')
            .update({
                driver_user_id: input.driverUserId === undefined ? current.driverUserId : input.driverUserId,
                driver_name: input.driverName ?? current.driverName,
                truck_label: input.truckLabel === undefined ? current.truckLabel : input.truckLabel,
                driver_type: input.driverType ?? current.driverType,
                pay_plan_id: input.payPlanId === undefined ? current.payPlanId : input.payPlanId,
                period_start: input.periodStart ?? current.periodStart,
                period_end: input.periodEnd ?? current.periodEnd,
                status: input.status ?? current.status,
                payment_method: input.paymentMethod === undefined ? current.paymentMethod : input.paymentMethod,
                payment_reference: input.paymentReference === undefined ? current.paymentReference : input.paymentReference,
                loads_count: totals.loadsCount,
                gross_pay_cents: totals.grossPayCents,
                additions_cents: totals.additionsCents,
                fuel_deductions_cents: totals.fuelDeductionsCents,
                recurring_escrow_cents: totals.recurringEscrowCents,
                deductions_cents: totals.deductionsCents,
                net_pay_cents: totals.netPayCents,
                approved_at: input.status === 'approved' || input.status === 'paid' ? current.approvedAt ?? now.toISOString() : current.approvedAt,
                paid_at: input.status === 'paid' ? now.toISOString() : current.paidAt,
            })
            .eq('tenant_id', tenantId)
            .eq('id', id);
        if (error) throw new Error('update settlement');
        if (input.items) {
            await this.replaceItems(tenantId, id, input.items);
        }
        return this.getSettlement(tenantId, id);
    }

    async listPayPlans(tenantId: string): Promise<PayPlanRecord[]> {
        const { data, error } = await this.client.from('driver_pay_plans').select('*').eq('tenant_id', tenantId).order('name');
        if (error) throw new Error('list pay plans');
        return ((data as Record<string, unknown>[] | null) ?? []).map(mapPlan);
    }

    async createPayPlan(tenantId: string, input: PayPlanWrite, now: Date): Promise<PayPlanRecord> {
        void now;
        const { data, error } = await this.client
            .from('driver_pay_plans')
            .insert({
                tenant_id: tenantId,
                name: input.name,
                plan_type: input.planType,
                driver_type: input.driverType,
                percent_of_gross: input.percentOfGross ?? null,
                percent_of_fsc: input.percentOfFsc ?? null,
                percent_of_accessorials: input.percentOfAccessorials ?? null,
                loaded_cents_per_mile: input.loadedCentsPerMile ?? null,
                empty_cents_per_mile: input.emptyCentsPerMile ?? null,
                flat_cents_per_load: input.flatCentsPerLoad ?? null,
                is_default: Boolean(input.isDefault),
                assigned_driver_user_ids: input.assignedDriverUserIds ?? [],
            })
            .select('*')
            .maybeSingle();
        if (error || !data) throw new Error('create pay plan');
        return mapPlan(data as Record<string, unknown>);
    }

    async listDeductions(tenantId: string): Promise<DeductionRuleRecord[]> {
        const { data, error } = await this.client.from('settlement_deduction_rules').select('*').eq('tenant_id', tenantId).order('name');
        if (error) throw new Error('list deductions');
        return ((data as Record<string, unknown>[] | null) ?? []).map(mapDeduction);
    }

    async createDeduction(tenantId: string, input: DeductionWrite, now: Date): Promise<DeductionRuleRecord> {
        void now;
        const { data, error } = await this.client
            .from('settlement_deduction_rules')
            .insert({
                tenant_id: tenantId,
                name: input.name,
                category: input.category,
                frequency: input.frequency,
                amount_cents: input.amountCents,
                driver_user_id: input.driverUserId ?? null,
                driver_name: input.driverName ?? null,
                truck_label: input.truckLabel ?? null,
                is_active: input.isActive !== false,
                is_escrow: Boolean(input.isEscrow) || input.category === 'maintenance_escrow',
            })
            .select('*')
            .maybeSingle();
        if (error || !data) throw new Error('create deduction');
        return mapDeduction(data as Record<string, unknown>);
    }

    private async itemsFor(tenantId: string, ids: string[]): Promise<Map<string, SettlementItemRecord[]>> {
        const map = new Map<string, SettlementItemRecord[]>();
        if (ids.length === 0) return map;
        const { data } = await this.client.from('driver_settlement_items').select('*').eq('tenant_id', tenantId).in('settlement_id', ids).order('sort_order');
        for (const row of (data as Record<string, unknown>[] | null) ?? []) {
            const item = mapItem(row);
            const list = map.get(item.settlementId) ?? [];
            list.push(item);
            map.set(item.settlementId, list);
        }
        return map;
    }

    private async replaceItems(tenantId: string, settlementId: string, items: SettlementItemRecord[]) {
        await this.client.from('driver_settlement_items').delete().eq('tenant_id', tenantId).eq('settlement_id', settlementId);
        if (items.length === 0) return;
        await this.client.from('driver_settlement_items').insert(
            items.map((item, index) => ({
                tenant_id: tenantId,
                settlement_id: settlementId,
                kind: item.kind,
                load_id: item.loadId,
                fuel_purchase_id: item.fuelPurchaseId,
                deduction_rule_id: item.deductionRuleId,
                description: item.description,
                amount_cents: item.amountCents,
                included: item.included,
                sort_order: item.sortOrder ?? index,
            })),
        );
    }
}

function mapPlan(row: Record<string, unknown>): PayPlanRecord {
    return {
        id: String(row.id),
        tenantId: String(row.tenant_id),
        name: String(row.name ?? ''),
        planType: row.plan_type as PayPlanRecord['planType'],
        driverType: row.driver_type as PayPlanRecord['driverType'],
        percentOfGross: row.percent_of_gross == null ? null : asNumber(row.percent_of_gross),
        percentOfFsc: row.percent_of_fsc == null ? null : asNumber(row.percent_of_fsc),
        percentOfAccessorials: row.percent_of_accessorials == null ? null : asNumber(row.percent_of_accessorials),
        loadedCentsPerMile: row.loaded_cents_per_mile == null ? null : asNumber(row.loaded_cents_per_mile),
        emptyCentsPerMile: row.empty_cents_per_mile == null ? null : asNumber(row.empty_cents_per_mile),
        flatCentsPerLoad: row.flat_cents_per_load == null ? null : asNumber(row.flat_cents_per_load),
        isDefault: row.is_default === true,
        isActive: row.is_active !== false,
        assignedDriverUserIds: Array.isArray(row.assigned_driver_user_ids) ? (row.assigned_driver_user_ids as string[]) : [],
        createdAt: String(row.created_at ?? ''),
        updatedAt: String(row.updated_at ?? ''),
    };
}

function mapDeduction(row: Record<string, unknown>): DeductionRuleRecord {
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
        escrowHistory: [],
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
        driverType: row.driver_type as SettlementRecord['driverType'],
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
