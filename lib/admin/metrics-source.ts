import { createClient } from '@/lib/supabase/server';
import {
    backfillSnapshots,
    buildDashboardMetrics,
    type BillingMetricRow,
    type ChecklistMetricRow,
    type DashboardMetricsPayload,
    type DraftMetricRow,
    type PlanPriceRow,
    type SnapshotRow,
    type TenantMetricRow,
} from '@/lib/admin/metrics';

export type DashboardSource = {
    tenants: TenantMetricRow[];
    billing: BillingMetricRow[];
    drafts: DraftMetricRow[];
    checklist: ChecklistMetricRow[];
    plans: PlanPriceRow[];
    snapshots: SnapshotRow[];
};

function asArray<T>(value: unknown): T[] {
    return Array.isArray(value) ? (value as T[]) : [];
}

export async function fetchDashboardSource(): Promise<DashboardSource> {
    const supabase = createClient();
    const { data, error } = await supabase.rpc('admin_dashboard_source');
    if (error || !data || typeof data !== 'object') {
        return { tenants: [], billing: [], drafts: [], checklist: [], plans: [], snapshots: [] };
    }
    const payload = data as Record<string, unknown>;
    return {
        tenants: asArray<TenantMetricRow>(payload.tenants),
        billing: asArray<BillingMetricRow>(payload.billing),
        drafts: asArray<DraftMetricRow>(payload.drafts),
        checklist: asArray<ChecklistMetricRow>(payload.checklist),
        plans: asArray<PlanPriceRow>(payload.plans),
        snapshots: asArray<SnapshotRow>(payload.snapshots),
    };
}

export async function fetchDashboardMetrics(now = new Date()): Promise<DashboardMetricsPayload> {
    const source = await fetchDashboardSource();
    const snapshots = source.snapshots.length > 0 ? source.snapshots : backfillSnapshots({ ...source, now });
    return buildDashboardMetrics({ ...source, snapshots, now });
}
