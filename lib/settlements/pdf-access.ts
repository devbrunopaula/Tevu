import { apiError } from '@/lib/api/v1/errors';
import { completeGuarded, guardApiRequest, readBearerToken, type GuardSuccess } from '@/lib/api/v1-guard';
import type { ApiV1Store } from '@/lib/api/v1/store';
import type { SettlementsApiStore } from '@/lib/api/v1/settlements-store';
import { loadAccount } from '@/lib/auth/account';
import type { AppRole } from '@/lib/auth/access';
import { settlementVisibleToActor } from '@/lib/settlements/access';
import type { SettlementRecord } from '@/lib/settlements/types';
import { getSupabaseEnv } from '@/lib/supabase/env';
import { createClient } from '@/lib/supabase/server';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import type { SupabaseClient } from '@supabase/supabase-js';

export type SettlementPdfAuth =
    | { mode: 'api'; auth: GuardSuccess; supabase: SupabaseClient }
    | { mode: 'session'; userId: string; tenantId: string | null; role: AppRole; supabase: SupabaseClient };

export async function resolveSettlementPdfAuth(request: Request, store: ApiV1Store, now = new Date()): Promise<SettlementPdfAuth | Response> {
    const token = readBearerToken(request);
    if (token?.startsWith('tv_live_')) {
        const guarded = await guardApiRequest(request, store, 'settlements:read', now);
        if (!guarded.ok) {
            return guarded.response;
        }
        return { mode: 'api', auth: guarded, supabase: createServiceRoleClient() };
    }

    if (!getSupabaseEnv()) {
        return apiError(401, 'unauthorized', 'Sign in or provide a valid API key.');
    }

    const supabase = createClient();
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) {
        return apiError(401, 'unauthorized', 'Sign in or provide a valid API key.');
    }

    const account = await loadAccount(supabase, data.user);
    if (account.role === 'unassigned') {
        return apiError(403, 'forbidden', 'No active workspace membership.');
    }

    const tenantId = account.tenant?.id;
    if (!tenantId && account.role !== 'platform_super_admin') {
        return apiError(403, 'forbidden', 'No active workspace membership.');
    }

    return {
        mode: 'session',
        userId: data.user.id,
        tenantId: tenantId ?? null,
        role: account.role,
        supabase,
    };
}

function mapSettlementRow(row: Record<string, unknown>, items: SettlementRecord['items']): SettlementRecord {
    return {
        id: String(row.id),
        tenantId: String(row.tenant_id),
        statementNumber: String(row.statement_number ?? ''),
        driverUserId: typeof row.driver_user_id === 'string' ? row.driver_user_id : null,
        driverName: String(row.driver_name ?? ''),
        truckLabel: typeof row.truck_label === 'string' ? row.truck_label : null,
        driverType: row.driver_type as SettlementRecord['driverType'],
        payPlanId: typeof row.pay_plan_id === 'string' ? row.pay_plan_id : null,
        periodStart: String(row.period_start ?? ''),
        periodEnd: String(row.period_end ?? ''),
        status: row.status as SettlementRecord['status'],
        loadsCount: Number(row.loads_count ?? 0),
        grossPayCents: Number(row.gross_pay_cents ?? 0),
        additionsCents: Number(row.additions_cents ?? 0),
        fuelDeductionsCents: Number(row.fuel_deductions_cents ?? 0),
        recurringEscrowCents: Number(row.recurring_escrow_cents ?? 0),
        deductionsCents: Number(row.deductions_cents ?? 0),
        netPayCents: Number(row.net_pay_cents ?? 0),
        paymentMethod: typeof row.payment_method === 'string' ? row.payment_method : null,
        paymentReference: typeof row.payment_reference === 'string' ? row.payment_reference : null,
        approvedAt: typeof row.approved_at === 'string' ? row.approved_at : null,
        paidAt: typeof row.paid_at === 'string' ? row.paid_at : null,
        createdAt: String(row.created_at ?? ''),
        updatedAt: String(row.updated_at ?? ''),
        items,
    };
}

async function loadSettlementWithItems(supabase: SupabaseClient, tenantId: string, id: string): Promise<SettlementRecord | null> {
    const { data, error } = await supabase.from('driver_settlements').select('*').eq('tenant_id', tenantId).eq('id', id).maybeSingle();
    if (error || !data) {
        return null;
    }
    const { data: itemRows } = await supabase
        .from('driver_settlement_items')
        .select('*')
        .eq('tenant_id', tenantId)
        .eq('settlement_id', id)
        .order('sort_order');
    const items =
        ((itemRows as Record<string, unknown>[] | null) ?? []).map((row) => ({
            id: String(row.id),
            tenantId,
            settlementId: id,
            kind: row.kind as SettlementRecord['items'][number]['kind'],
            loadId: typeof row.load_id === 'string' ? row.load_id : null,
            fuelPurchaseId: typeof row.fuel_purchase_id === 'string' ? row.fuel_purchase_id : null,
            deductionRuleId: typeof row.deduction_rule_id === 'string' ? row.deduction_rule_id : null,
            description: String(row.description ?? ''),
            amountCents: Number(row.amount_cents ?? 0),
            included: row.included !== false,
            sortOrder: Number(row.sort_order ?? 0),
        })) ?? [];
    return mapSettlementRow(data as Record<string, unknown>, items);
}

export async function loadSettlementForPdfActor(
    auth: SettlementPdfAuth,
    settlementsStore: SettlementsApiStore,
    settlementId: string,
): Promise<SettlementRecord | Response> {
    if (auth.mode === 'api') {
        const row = await settlementsStore.getSettlement(auth.auth.tenantId, settlementId);
        if (!row) {
            return apiError(404, 'not_found', 'Settlement not found.');
        }
        return row;
    }

    const { data, error } = await auth.supabase.from('driver_settlements').select('*').eq('id', settlementId).maybeSingle();
    if (error || !data) {
        return apiError(404, 'not_found', 'Settlement not found.');
    }
    const record = data as Record<string, unknown>;
    const tenantId = String(record.tenant_id);

    const settlement = await loadSettlementWithItems(auth.supabase, tenantId, settlementId);
    if (!settlement) {
        return apiError(404, 'not_found', 'Settlement not found.');
    }

    const visible = settlementVisibleToActor(settlement, {
        role: auth.role,
        tenantId: auth.tenantId,
        userId: auth.userId,
    });
    if (!visible) {
        return apiError(404, 'not_found', 'Settlement not found.');
    }
    return settlement;
}

export async function finishPdfResponse(request: Request, store: ApiV1Store, auth: SettlementPdfAuth, response: Response, now = new Date()): Promise<Response> {
    if (auth.mode === 'api') {
        return completeGuarded(request, store, auth.auth, response, now);
    }
    return response;
}