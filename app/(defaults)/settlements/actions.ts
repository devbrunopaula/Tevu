'use server';

import { requireAccess } from '@/lib/auth/session';
import { canManageSettlements } from '@/lib/settlements/access';
import { breakdownFromItems, nextStatementNumber } from '@/lib/settlements/calc';
import { getSettlement, listDeductionRules, listPayPlans, listSettlementDrivers, listSettlements, previewSettlementDraft } from '@/lib/settlements/queries';
import { assertPaymentDetails, nextStatus } from '@/lib/settlements/status';
import type { DeductionCategory, DeductionFrequency, DriverType, PayPlanType, SettlementItemKind } from '@/lib/settlements/types';
import { createClient } from '@/lib/supabase/server';
import { revalidatePath } from 'next/cache';

export type ActionResult = { ok: true; id?: string } | { ok: false; error: string };

async function officeAccess() {
    const access = await requireAccess('/settlements');
    if (!access.tenant) {
        return { access, error: 'This account is not linked to a company.' };
    }
    if (!canManageSettlements(access.role)) {
        return { access, error: 'You cannot change settlements.' };
    }
    return { access, error: null };
}

function revalidateSettlements(id?: string) {
    revalidatePath('/settlements');
    revalidatePath('/settlements/new');
    revalidatePath('/settlements/deductions');
    revalidatePath('/settlements/fuel-deductions');
    revalidatePath('/settlements/pay-plans');
    revalidatePath('/settlements/reports');
    if (id) {
        revalidatePath(`/settlements/${id}`);
    }
}

export async function savePayPlan(input: {
    id?: string;
    name: string;
    planType: PayPlanType;
    driverType: DriverType;
    percentOfGross?: number | null;
    percentOfFsc?: number | null;
    percentOfAccessorials?: number | null;
    loadedCentsPerMile?: number | null;
    emptyCentsPerMile?: number | null;
    flatCentsPerLoad?: number | null;
    isDefault?: boolean;
    assignedDriverUserIds?: string[];
}): Promise<ActionResult> {
    const gate = await officeAccess();
    if (gate.error || !gate.access.tenant) {
        return { ok: false, error: gate.error ?? 'Missing company.' };
    }
    const name = input.name.trim();
    if (!name) {
        return { ok: false, error: 'Enter a plan name.' };
    }
    const supabase = createClient();
    const tenantId = gate.access.tenant.id;
    if (input.isDefault) {
        await supabase.from('driver_pay_plans').update({ is_default: false }).eq('tenant_id', tenantId);
    }
    const row = {
        tenant_id: tenantId,
        name,
        plan_type: input.planType,
        driver_type: input.driverType,
        percent_of_gross: input.percentOfGross ?? null,
        percent_of_fsc: input.percentOfFsc ?? null,
        percent_of_accessorials: input.percentOfAccessorials ?? null,
        loaded_cents_per_mile: input.loadedCentsPerMile ?? null,
        empty_cents_per_mile: input.emptyCentsPerMile ?? null,
        flat_cents_per_load: input.flatCentsPerLoad ?? null,
        is_default: Boolean(input.isDefault),
        is_active: true,
        assigned_driver_user_ids: input.assignedDriverUserIds ?? [],
        created_by: gate.access.user.id,
    };
    const query = input.id
        ? supabase.from('driver_pay_plans').update(row).eq('tenant_id', tenantId).eq('id', input.id).select('id').maybeSingle()
        : supabase.from('driver_pay_plans').insert(row).select('id').maybeSingle();
    const { data, error } = await query;
    if (error || !data) {
        return { ok: false, error: 'Could not save the pay plan.' };
    }
    revalidateSettlements();
    return { ok: true, id: String((data as { id: string }).id) };
}

export async function saveDeductionRule(input: {
    id?: string;
    name: string;
    category: DeductionCategory;
    frequency: DeductionFrequency;
    amountCents: number;
    driverUserId?: string | null;
    driverName?: string | null;
    truckLabel?: string | null;
    isActive?: boolean;
    isEscrow?: boolean;
}): Promise<ActionResult> {
    const gate = await officeAccess();
    if (gate.error || !gate.access.tenant) {
        return { ok: false, error: gate.error ?? 'Missing company.' };
    }
    const name = input.name.trim();
    if (!name) {
        return { ok: false, error: 'Enter a deduction name.' };
    }
    if (!Number.isFinite(input.amountCents) || input.amountCents < 0) {
        return { ok: false, error: 'Enter a deduction amount.' };
    }
    const supabase = createClient();
    const tenantId = gate.access.tenant.id;
    const row = {
        tenant_id: tenantId,
        name,
        category: input.category,
        frequency: input.frequency,
        amount_cents: Math.round(input.amountCents),
        driver_user_id: input.driverUserId ?? null,
        driver_name: input.driverName ?? null,
        truck_label: input.truckLabel ?? null,
        is_active: input.isActive !== false,
        is_escrow: Boolean(input.isEscrow) || input.category === 'maintenance_escrow',
        created_by: gate.access.user.id,
    };
    const query = input.id
        ? supabase.from('settlement_deduction_rules').update(row).eq('tenant_id', tenantId).eq('id', input.id).select('id').maybeSingle()
        : supabase.from('settlement_deduction_rules').insert(row).select('id').maybeSingle();
    const { data, error } = await query;
    if (error || !data) {
        return { ok: false, error: 'Could not save the deduction rule.' };
    }
    revalidateSettlements();
    return { ok: true, id: String((data as { id: string }).id) };
}

export async function toggleDeductionRule(id: string, isActive: boolean): Promise<ActionResult> {
    const gate = await officeAccess();
    if (gate.error || !gate.access.tenant) {
        return { ok: false, error: gate.error ?? 'Missing company.' };
    }
    const supabase = createClient();
    const { error } = await supabase.from('settlement_deduction_rules').update({ is_active: isActive }).eq('tenant_id', gate.access.tenant.id).eq('id', id);
    if (error) {
        return { ok: false, error: 'Could not update the deduction rule.' };
    }
    revalidateSettlements();
    return { ok: true, id };
}

export async function releaseEscrow(id: string, amountCents: number, note: string): Promise<ActionResult> {
    const gate = await officeAccess();
    if (gate.error || !gate.access.tenant) {
        return { ok: false, error: gate.error ?? 'Missing company.' };
    }
    const listed = await listDeductionRules(gate.access.tenant.id);
    const rule = listed.rules.find((row) => row.id === id);
    if (!rule || !rule.isEscrow) {
        return { ok: false, error: 'Escrow rule not found.' };
    }
    const amount = Math.round(amountCents);
    if (amount <= 0 || amount > rule.escrowBalanceCents) {
        return { ok: false, error: 'Release amount must be within the escrow balance.' };
    }
    const history = [
        ...rule.escrowHistory,
        { at: new Date().toISOString(), kind: 'release' as const, amountCents: amount, settlementId: null, note: note.trim() || null },
    ];
    const supabase = createClient();
    const { error } = await supabase
        .from('settlement_deduction_rules')
        .update({ escrow_balance_cents: rule.escrowBalanceCents - amount, escrow_history: history })
        .eq('tenant_id', gate.access.tenant.id)
        .eq('id', id);
    if (error) {
        return { ok: false, error: 'Could not release escrow.' };
    }
    revalidateSettlements();
    return { ok: true, id };
}

type ItemInput = {
    kind: SettlementItemKind;
    loadId?: string | null;
    fuelPurchaseId?: string | null;
    deductionRuleId?: string | null;
    description: string;
    amountCents: number;
    included: boolean;
};

export async function saveSettlementDraft(input: {
    id?: string;
    driverUserId: string;
    payPlanId: string;
    viewMode: 'driver' | 'truck';
    periodStart: string;
    periodEnd: string;
    items?: ItemInput[];
}): Promise<ActionResult> {
    const gate = await officeAccess();
    if (gate.error || !gate.access.tenant) {
        return { ok: false, error: gate.error ?? 'Missing company.' };
    }
    if (!input.periodStart || !input.periodEnd || input.periodEnd < input.periodStart) {
        return { ok: false, error: 'Choose a valid pay period.' };
    }
    const tenantId = gate.access.tenant.id;
    const [drivers, plans, existing] = await Promise.all([
        listSettlementDrivers(tenantId),
        listPayPlans(tenantId),
        listSettlements(tenantId, { role: gate.access.role, userId: gate.access.user.id }),
    ]);
    const driver = drivers.find((row) => row.userId === input.driverUserId);
    const plan = plans.plans.find((row) => row.id === input.payPlanId);
    if (!driver || !plan) {
        return { ok: false, error: 'Choose a driver and pay plan.' };
    }

    let items = input.items;
    if (!items) {
        const preview = await previewSettlementDraft({
            tenantId,
            driver,
            plan,
            viewMode: input.viewMode,
            periodStart: input.periodStart,
            periodEnd: input.periodEnd,
        });
        items = preview.items;
    }
    const totals = breakdownFromItems(items.map((item, index) => ({ ...item, included: item.included, kind: item.kind, amountCents: item.amountCents, sortOrder: index })));
    const supabase = createClient();
    const year = Number(input.periodEnd.slice(0, 4)) || new Date().getFullYear();

    if (input.id) {
        const current = await getSettlement(tenantId, input.id, { role: gate.access.role, userId: gate.access.user.id });
        if (!current.settlement) {
            return { ok: false, error: 'Statement not found.' };
        }
        if (current.settlement.status !== 'draft') {
            return { ok: false, error: 'Only draft statements can be edited.' };
        }
        const { error } = await supabase
            .from('driver_settlements')
            .update({
                driver_user_id: driver.userId,
                driver_name: driver.name,
                truck_label: driver.truckLabel,
                driver_type: driver.driverType,
                pay_plan_id: plan.id,
                period_start: input.periodStart,
                period_end: input.periodEnd,
                loads_count: totals.loadsCount,
                gross_pay_cents: totals.grossPayCents,
                additions_cents: totals.additionsCents,
                fuel_deductions_cents: totals.fuelDeductionsCents,
                recurring_escrow_cents: totals.recurringEscrowCents,
                deductions_cents: totals.deductionsCents,
                net_pay_cents: totals.netPayCents,
            })
            .eq('tenant_id', tenantId)
            .eq('id', input.id);
        if (error) {
            return { ok: false, error: 'Could not save the statement.' };
        }
        await supabase.from('driver_settlement_items').delete().eq('tenant_id', tenantId).eq('settlement_id', input.id);
        await insertItems(tenantId, input.id, items);
        revalidateSettlements(input.id);
        return { ok: true, id: input.id };
    }

    const statementNumber = nextStatementNumber(
        existing.settlements.map((row) => row.statementNumber),
        year,
    );
    const { data, error } = await supabase
        .from('driver_settlements')
        .insert({
            tenant_id: tenantId,
            statement_number: statementNumber,
            driver_user_id: driver.userId,
            driver_name: driver.name,
            truck_label: driver.truckLabel,
            driver_type: driver.driverType,
            pay_plan_id: plan.id,
            period_start: input.periodStart,
            period_end: input.periodEnd,
            status: 'draft',
            loads_count: totals.loadsCount,
            gross_pay_cents: totals.grossPayCents,
            additions_cents: totals.additionsCents,
            fuel_deductions_cents: totals.fuelDeductionsCents,
            recurring_escrow_cents: totals.recurringEscrowCents,
            deductions_cents: totals.deductionsCents,
            net_pay_cents: totals.netPayCents,
            created_by: gate.access.user.id,
        })
        .select('id')
        .maybeSingle();
    if (error || !data) {
        return { ok: false, error: 'Could not create the statement.' };
    }
    const id = String((data as { id: string }).id);
    await insertItems(tenantId, id, items);
    revalidateSettlements(id);
    return { ok: true, id };
}

async function insertItems(tenantId: string, settlementId: string, items: ItemInput[]) {
    if (items.length === 0) {
        return;
    }
    const supabase = createClient();
    await supabase.from('driver_settlement_items').insert(
        items.map((item, index) => ({
            tenant_id: tenantId,
            settlement_id: settlementId,
            kind: item.kind,
            load_id: item.loadId ?? null,
            fuel_purchase_id: item.fuelPurchaseId ?? null,
            deduction_rule_id: item.deductionRuleId ?? null,
            description: item.description.trim() || 'Line item',
            amount_cents: Math.abs(Math.round(item.amountCents)),
            included: item.included,
            sort_order: index,
        })),
    );
}

export async function approveSettlement(id: string): Promise<ActionResult> {
    const gate = await officeAccess();
    if (gate.error || !gate.access.tenant) {
        return { ok: false, error: gate.error ?? 'Missing company.' };
    }
    const current = await getSettlement(gate.access.tenant.id, id, { role: gate.access.role, userId: gate.access.user.id });
    if (!current.settlement) {
        return { ok: false, error: 'Statement not found.' };
    }
    const status = nextStatus(current.settlement.status, 'approve');
    if (!status) {
        return { ok: false, error: 'Only draft statements can be approved.' };
    }
    const supabase = createClient();
    const { error } = await supabase
        .from('driver_settlements')
        .update({ status, approved_at: new Date().toISOString() })
        .eq('tenant_id', gate.access.tenant.id)
        .eq('id', id);
    if (error) {
        return { ok: false, error: 'Could not approve the statement.' };
    }
    await applyEscrowWithholds(gate.access.tenant.id, current.settlement.items, id);
    await markLoadsSettled(gate.access.tenant.id, current.settlement.items);
    revalidateSettlements(id);
    return { ok: true, id };
}

export async function markSettlementPaid(id: string, paymentMethod: string, paymentReference: string): Promise<ActionResult> {
    const gate = await officeAccess();
    if (gate.error || !gate.access.tenant) {
        return { ok: false, error: gate.error ?? 'Missing company.' };
    }
    const paymentError = assertPaymentDetails(paymentMethod, paymentReference);
    if (paymentError) {
        return { ok: false, error: paymentError };
    }
    const current = await getSettlement(gate.access.tenant.id, id, { role: gate.access.role, userId: gate.access.user.id });
    if (!current.settlement) {
        return { ok: false, error: 'Statement not found.' };
    }
    const status = nextStatus(current.settlement.status, 'mark_paid');
    if (!status) {
        return { ok: false, error: 'Approve the statement before marking it paid.' };
    }
    const supabase = createClient();
    const { error } = await supabase
        .from('driver_settlements')
        .update({
            status,
            paid_at: new Date().toISOString(),
            payment_method: paymentMethod.trim(),
            payment_reference: paymentReference.trim(),
        })
        .eq('tenant_id', gate.access.tenant.id)
        .eq('id', id);
    if (error) {
        return { ok: false, error: 'Could not mark the statement paid.' };
    }
    revalidateSettlements(id);
    return { ok: true, id };
}

async function applyEscrowWithholds(tenantId: string, items: Array<{ included: boolean; kind: string; deductionRuleId: string | null; amountCents: number }>, settlementId: string) {
    const supabase = createClient();
    const rules = await listDeductionRules(tenantId);
    for (const item of items) {
        if (!item.included || item.kind !== 'escrow' || !item.deductionRuleId) {
            continue;
        }
        const rule = rules.rules.find((row) => row.id === item.deductionRuleId);
        if (!rule) {
            continue;
        }
        const history = [
            ...rule.escrowHistory,
            { at: new Date().toISOString(), kind: 'withhold' as const, amountCents: item.amountCents, settlementId, note: null },
        ];
        await supabase
            .from('settlement_deduction_rules')
            .update({ escrow_balance_cents: rule.escrowBalanceCents + item.amountCents, escrow_history: history })
            .eq('tenant_id', tenantId)
            .eq('id', rule.id);
    }
}

async function markLoadsSettled(tenantId: string, items: Array<{ included: boolean; kind: string; loadId: string | null }>) {
    const ids = items.filter((item) => item.included && item.kind === 'load' && item.loadId).map((item) => item.loadId as string);
    if (ids.length === 0) {
        return;
    }
    const supabase = createClient();
    await supabase.from('loads').update({ status: 'settled' }).eq('tenant_id', tenantId).in('id', ids);
}

export async function previewDraftAction(input: {
    driverUserId: string;
    payPlanId: string;
    viewMode: 'driver' | 'truck';
    periodStart: string;
    periodEnd: string;
}) {
    const gate = await officeAccess();
    if (gate.error || !gate.access.tenant) {
        return { ok: false as const, error: gate.error ?? 'Missing company.' };
    }
    const [drivers, plans] = await Promise.all([listSettlementDrivers(gate.access.tenant.id), listPayPlans(gate.access.tenant.id)]);
    const driver = drivers.find((row) => row.userId === input.driverUserId);
    const plan = plans.plans.find((row) => row.id === input.payPlanId);
    if (!driver || !plan) {
        return { ok: false as const, error: 'Choose a driver and pay plan.' };
    }
    const preview = await previewSettlementDraft({
        tenantId: gate.access.tenant.id,
        driver,
        plan,
        viewMode: input.viewMode,
        periodStart: input.periodStart,
        periodEnd: input.periodEnd,
    });
    return { ok: true as const, items: preview.items, driver, plan };
}
