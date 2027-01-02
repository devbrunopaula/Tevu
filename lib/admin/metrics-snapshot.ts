import { createServiceRoleClient } from '@/lib/supabase/service-role';
import {
    backfillSnapshots,
    snapshotFromLive,
    type BillingMetricRow,
    type PlanPriceRow,
    type SnapshotRow,
    type TenantMetricRow,
} from '@/lib/admin/metrics';

function asArray<T>(value: unknown): T[] {
    return Array.isArray(value) ? (value as T[]) : [];
}

async function loadServiceSource() {
    const service = createServiceRoleClient();
    const [tenants, billing, plans] = await Promise.all([
        service.from('tenants').select('id, status, plan_tier, created_at, trial_ends_at, deactivated_at, updated_at'),
        service.from('tenant_billing').select('tenant_id, plan, status, trial_end, current_period_end, updated_at'),
        service.from('platform_plans').select('plan, monthly_cents'),
    ]);
    return {
        tenants: asArray<TenantMetricRow>(tenants.data),
        billing: asArray<BillingMetricRow>(billing.data),
        plans: asArray<PlanPriceRow>(plans.data),
    };
}

async function upsertSnapshots(rows: SnapshotRow[]) {
    if (rows.length === 0) {
        return 0;
    }
    const service = createServiceRoleClient();
    const payload = rows.map((row) => ({
        snapshot_date: row.snapshot_date,
        mrr_cents: row.mrr_cents,
        arr_cents: row.mrr_cents * 12,
        active_count: row.active_count,
        trialing_count: row.trialing_count,
        past_due_count: row.past_due_count,
        canceled_count: row.canceled_count,
        deactivated_count: row.deactivated_count,
        new_signups: 0,
        churned_30d: row.churned_30d,
        churn_30d_pct: row.churn_30d_pct,
        paid_count: row.active_count + row.past_due_count,
        plan_mix: {},
        updated_at: new Date().toISOString(),
    }));
    const { error } = await service.from('platform_metrics_daily').upsert(payload, { onConflict: 'snapshot_date' });
    if (error) {
        throw new Error(error.message);
    }
    return payload.length;
}

export async function writeTodayPlatformMetrics(now = new Date()) {
    const source = await loadServiceSource();
    const today = snapshotFromLive({ ...source, now });
    await upsertSnapshots([today]);
    return { ok: true, snapshot_date: today.snapshot_date, mrr_cents: today.mrr_cents };
}

export async function backfillPlatformMetrics(now = new Date()) {
    const source = await loadServiceSource();
    const rows = backfillSnapshots({ ...source, now });
    const written = await upsertSnapshots(rows);
    const today = await writeTodayPlatformMetrics(now);
    return { ok: true, written, today };
}
