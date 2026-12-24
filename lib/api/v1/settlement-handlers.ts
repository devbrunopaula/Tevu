import { apiError, validationError } from '@/lib/api/v1/errors';
import { completeGuarded, guardApiRequest, type GuardSuccess } from '@/lib/api/v1-guard';
import type { SettlementsApiStore } from '@/lib/api/v1/settlements-store';
import type { ApiV1Store } from '@/lib/api/v1/store';
import type { ApiScope } from '@/lib/api/v1/types';
import { nextStatus } from '@/lib/settlements/status';
import { DEDUCTION_CATEGORIES, DEDUCTION_FREQUENCIES, DRIVER_TYPES, PAY_PLAN_TYPES, SETTLEMENT_ITEM_KINDS } from '@/lib/settlements/types';
import { z } from 'zod';

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const itemSchema = z
    .object({
        kind: z.enum(SETTLEMENT_ITEM_KINDS),
        load_id: z.string().uuid().nullable().optional(),
        fuel_purchase_id: z.string().uuid().nullable().optional(),
        deduction_rule_id: z.string().uuid().nullable().optional(),
        description: z.string().trim().min(1).max(240),
        amount_cents: z.number().int().nonnegative(),
        included: z.boolean().optional(),
    })
    .strict();

const createSettlementSchema = z
    .object({
        driver_user_id: z.string().uuid().nullable().optional(),
        driver_name: z.string().trim().min(1).max(160),
        truck_label: z.string().trim().max(40).nullable().optional(),
        driver_type: z.enum(DRIVER_TYPES),
        pay_plan_id: z.string().uuid().nullable().optional(),
        period_start: day,
        period_end: day,
        items: z.array(itemSchema).optional(),
    })
    .strict();

const patchSettlementSchema = z
    .object({
        status: z.enum(['draft', 'approved', 'paid']).optional(),
        payment_method: z.string().trim().max(40).nullable().optional(),
        payment_reference: z.string().trim().max(80).nullable().optional(),
        items: z.array(itemSchema).optional(),
    })
    .strict()
    .refine((value) => Object.keys(value).length > 0, { message: 'Provide at least one field to update.' });

const payPlanSchema = z
    .object({
        name: z.string().trim().min(1).max(120),
        plan_type: z.enum(PAY_PLAN_TYPES),
        driver_type: z.enum(DRIVER_TYPES),
        percent_of_gross: z.number().min(0).max(100).nullable().optional(),
        percent_of_fsc: z.number().min(0).max(100).nullable().optional(),
        percent_of_accessorials: z.number().min(0).max(100).nullable().optional(),
        loaded_cents_per_mile: z.number().int().nonnegative().nullable().optional(),
        empty_cents_per_mile: z.number().int().nonnegative().nullable().optional(),
        flat_cents_per_load: z.number().int().nonnegative().nullable().optional(),
        is_default: z.boolean().optional(),
        assigned_driver_user_ids: z.array(z.string().uuid()).optional(),
    })
    .strict();

const deductionSchema = z
    .object({
        name: z.string().trim().min(1).max(120),
        category: z.enum(DEDUCTION_CATEGORIES),
        frequency: z.enum(DEDUCTION_FREQUENCIES),
        amount_cents: z.number().int().nonnegative(),
        driver_user_id: z.string().uuid().nullable().optional(),
        driver_name: z.string().trim().max(160).nullable().optional(),
        truck_label: z.string().trim().max(40).nullable().optional(),
        is_active: z.boolean().optional(),
        is_escrow: z.boolean().optional(),
    })
    .strict();

async function guarded(
    request: Request,
    store: ApiV1Store,
    scope: ApiScope,
    now: Date,
    run: (auth: GuardSuccess) => Promise<Response>,
): Promise<Response> {
    const auth = await guardApiRequest(request, store, scope, now);
    if (!auth.ok) {
        return auth.response;
    }
    const response = await run(auth);
    return completeGuarded(request, store, auth, response, now);
}

async function readJson(request: Request): Promise<unknown | Response> {
    try {
        return await request.json();
    } catch {
        return apiError(400, 'invalid_request', 'Request body must be JSON.');
    }
}

function publicSettlement(row: Awaited<ReturnType<SettlementsApiStore['getSettlement']>>) {
    if (!row) return null;
    return {
        id: row.id,
        statement_number: row.statementNumber,
        driver_user_id: row.driverUserId,
        driver_name: row.driverName,
        truck_label: row.truckLabel,
        driver_type: row.driverType,
        pay_plan_id: row.payPlanId,
        period_start: row.periodStart,
        period_end: row.periodEnd,
        status: row.status,
        loads_count: row.loadsCount,
        gross_pay_cents: row.grossPayCents,
        additions_cents: row.additionsCents,
        fuel_deductions_cents: row.fuelDeductionsCents,
        recurring_escrow_cents: row.recurringEscrowCents,
        deductions_cents: row.deductionsCents,
        net_pay_cents: row.netPayCents,
        payment_method: row.paymentMethod,
        payment_reference: row.paymentReference,
        items: row.items.map((item) => ({
            id: item.id,
            kind: item.kind,
            load_id: item.loadId,
            fuel_purchase_id: item.fuelPurchaseId,
            deduction_rule_id: item.deductionRuleId,
            description: item.description,
            amount_cents: item.amountCents,
            included: item.included,
        })),
    };
}

export async function handleListSettlements(request: Request, authStore: ApiV1Store, settlements: SettlementsApiStore, now = new Date()) {
    return guarded(request, authStore, 'settlements:read', now, async (auth) => {
        const rows = await settlements.listSettlements(auth.tenantId);
        return Response.json({ data: rows.map((row) => publicSettlement(row)) });
    });
}

export async function handleCreateSettlement(request: Request, authStore: ApiV1Store, settlements: SettlementsApiStore, now = new Date()) {
    return guarded(request, authStore, 'settlements:write', now, async (auth) => {
        const body = await readJson(request);
        if (body instanceof Response) return body;
        const parsed = createSettlementSchema.safeParse(body);
        if (!parsed.success) return validationError(parsed.error);
        if (parsed.data.period_end < parsed.data.period_start) {
            return apiError(400, 'invalid_request', 'period_end must be on or after period_start.');
        }
        const created = await settlements.createSettlement(
            auth.tenantId,
            {
                driverUserId: parsed.data.driver_user_id ?? null,
                driverName: parsed.data.driver_name,
                truckLabel: parsed.data.truck_label ?? null,
                driverType: parsed.data.driver_type,
                payPlanId: parsed.data.pay_plan_id ?? null,
                periodStart: parsed.data.period_start,
                periodEnd: parsed.data.period_end,
                items: (parsed.data.items ?? []).map((item, index) => ({
                    id: '',
                    tenantId: auth.tenantId,
                    settlementId: '',
                    kind: item.kind,
                    loadId: item.load_id ?? null,
                    fuelPurchaseId: item.fuel_purchase_id ?? null,
                    deductionRuleId: item.deduction_rule_id ?? null,
                    description: item.description,
                    amountCents: item.amount_cents,
                    included: item.included !== false,
                    sortOrder: index,
                })),
            },
            now,
        );
        return Response.json({ data: publicSettlement(created) }, { status: 201 });
    });
}

export async function handleGetSettlement(request: Request, authStore: ApiV1Store, settlements: SettlementsApiStore, id: string, now = new Date()) {
    return guarded(request, authStore, 'settlements:read', now, async (auth) => {
        const row = await settlements.getSettlement(auth.tenantId, id);
        if (!row) return apiError(404, 'not_found', 'Settlement not found.');
        return Response.json({ data: publicSettlement(row) });
    });
}

export async function handlePatchSettlement(request: Request, authStore: ApiV1Store, settlements: SettlementsApiStore, id: string, now = new Date()) {
    return guarded(request, authStore, 'settlements:write', now, async (auth) => {
        const current = await settlements.getSettlement(auth.tenantId, id);
        if (!current) return apiError(404, 'not_found', 'Settlement not found.');
        const body = await readJson(request);
        if (body instanceof Response) return body;
        const parsed = patchSettlementSchema.safeParse(body);
        if (!parsed.success) return validationError(parsed.error);
        if (parsed.data.status === 'approved' && !nextStatus(current.status, 'approve')) {
            return apiError(409, 'conflict', 'Only draft statements can be approved.');
        }
        if (parsed.data.status === 'paid' && !nextStatus(current.status, 'mark_paid')) {
            return apiError(409, 'conflict', 'Approve the statement before marking it paid.');
        }
        const updated = await settlements.updateSettlement(
            auth.tenantId,
            id,
            {
                status: parsed.data.status,
                paymentMethod: parsed.data.payment_method,
                paymentReference: parsed.data.payment_reference,
                items: parsed.data.items?.map((item, index) => ({
                    id: '',
                    tenantId: auth.tenantId,
                    settlementId: id,
                    kind: item.kind,
                    loadId: item.load_id ?? null,
                    fuelPurchaseId: item.fuel_purchase_id ?? null,
                    deductionRuleId: item.deduction_rule_id ?? null,
                    description: item.description,
                    amountCents: item.amount_cents,
                    included: item.included !== false,
                    sortOrder: index,
                })),
            },
            now,
        );
        return Response.json({ data: publicSettlement(updated) });
    });
}

export async function handleListPayPlans(request: Request, authStore: ApiV1Store, settlements: SettlementsApiStore, now = new Date()) {
    return guarded(request, authStore, 'settlements:read', now, async (auth) => {
        const rows = await settlements.listPayPlans(auth.tenantId);
        return Response.json({
            data: rows.map((row) => ({
                id: row.id,
                name: row.name,
                plan_type: row.planType,
                driver_type: row.driverType,
                percent_of_gross: row.percentOfGross,
                percent_of_fsc: row.percentOfFsc,
                percent_of_accessorials: row.percentOfAccessorials,
                loaded_cents_per_mile: row.loadedCentsPerMile,
                empty_cents_per_mile: row.emptyCentsPerMile,
                flat_cents_per_load: row.flatCentsPerLoad,
                is_default: row.isDefault,
                assigned_driver_user_ids: row.assignedDriverUserIds,
            })),
        });
    });
}

export async function handleCreatePayPlan(request: Request, authStore: ApiV1Store, settlements: SettlementsApiStore, now = new Date()) {
    return guarded(request, authStore, 'settlements:write', now, async (auth) => {
        const body = await readJson(request);
        if (body instanceof Response) return body;
        const parsed = payPlanSchema.safeParse(body);
        if (!parsed.success) return validationError(parsed.error);
        const created = await settlements.createPayPlan(
            auth.tenantId,
            {
                name: parsed.data.name,
                planType: parsed.data.plan_type,
                driverType: parsed.data.driver_type,
                percentOfGross: parsed.data.percent_of_gross ?? null,
                percentOfFsc: parsed.data.percent_of_fsc ?? null,
                percentOfAccessorials: parsed.data.percent_of_accessorials ?? null,
                loadedCentsPerMile: parsed.data.loaded_cents_per_mile ?? null,
                emptyCentsPerMile: parsed.data.empty_cents_per_mile ?? null,
                flatCentsPerLoad: parsed.data.flat_cents_per_load ?? null,
                isDefault: parsed.data.is_default,
                assignedDriverUserIds: parsed.data.assigned_driver_user_ids,
            },
            now,
        );
        return Response.json({ data: created }, { status: 201 });
    });
}

export async function handleListDeductions(request: Request, authStore: ApiV1Store, settlements: SettlementsApiStore, now = new Date()) {
    return guarded(request, authStore, 'settlements:read', now, async (auth) => {
        const rows = await settlements.listDeductions(auth.tenantId);
        return Response.json({
            data: rows.map((row) => ({
                id: row.id,
                name: row.name,
                category: row.category,
                frequency: row.frequency,
                amount_cents: row.amountCents,
                driver_user_id: row.driverUserId,
                truck_label: row.truckLabel,
                is_active: row.isActive,
                is_escrow: row.isEscrow,
                escrow_balance_cents: row.escrowBalanceCents,
            })),
        });
    });
}

export async function handleCreateDeduction(request: Request, authStore: ApiV1Store, settlements: SettlementsApiStore, now = new Date()) {
    return guarded(request, authStore, 'settlements:write', now, async (auth) => {
        const body = await readJson(request);
        if (body instanceof Response) return body;
        const parsed = deductionSchema.safeParse(body);
        if (!parsed.success) return validationError(parsed.error);
        const created = await settlements.createDeduction(
            auth.tenantId,
            {
                name: parsed.data.name,
                category: parsed.data.category,
                frequency: parsed.data.frequency,
                amountCents: parsed.data.amount_cents,
                driverUserId: parsed.data.driver_user_id ?? null,
                driverName: parsed.data.driver_name ?? null,
                truckLabel: parsed.data.truck_label ?? null,
                isActive: parsed.data.is_active,
                isEscrow: parsed.data.is_escrow,
            },
            now,
        );
        return Response.json({ data: created }, { status: 201 });
    });
}
