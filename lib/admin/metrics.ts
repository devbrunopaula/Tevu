/**
 * Platform Admin Dashboard metric computations.
 * Inputs are real tenant, billing, onboarding, and snapshot rows.
 */

export const PLAN_KEYS = ['solo', 'fleet', 'enterprise'] as const;
export type PlanKey = (typeof PLAN_KEYS)[number];

export const ACCOUNT_STATUSES = ['active', 'trialing', 'past_due', 'canceled', 'deactivated'] as const;
export type AccountStatus = (typeof ACCOUNT_STATUSES)[number];

export const FALLBACK_PLAN_CENTS: Record<PlanKey, number> = {
    solo: 999,
    fleet: 3999,
    enterprise: 9900,
};

export type MetricsPeriod = '30d' | '3m' | '12m' | '12w' | '8w' | '4w';

export type TenantMetricRow = {
    id: string;
    status: string;
    plan_tier: string;
    created_at: string;
    trial_ends_at: string | null;
    deactivated_at: string | null;
    updated_at: string | null;
};

export type BillingMetricRow = {
    tenant_id: string;
    plan: string | null;
    status: string | null;
    trial_end: string | null;
    current_period_end: string | null;
    updated_at: string | null;
};

export type DraftMetricRow = {
    user_id: string;
    created_at: string;
};

export type ChecklistMetricRow = {
    tenant_id: string;
    item: string;
    status: string;
};

export type PlanPriceRow = {
    plan: string;
    monthly_cents: number;
};

export type SnapshotRow = {
    snapshot_date: string;
    mrr_cents: number;
    past_due_count: number;
    churned_30d: number;
    churn_30d_pct: number;
    active_count: number;
    trialing_count: number;
    canceled_count: number;
    deactivated_count: number;
};

export type MrrPoint = { label: string; date: string; mrr_cents: number };
export type SignupPoint = { label: string; week_start: string; count: number };
export type StatusSlice = { status: AccountStatus; label: string; count: number; pct: number };
export type FunnelStep = {
    key: string;
    label: string;
    count: number;
    pct_of_previous: number | null;
    pct_of_signed_up: number | null;
};
export type ChurnPoint = { label: string; date: string; churn_pct: number; past_due: number };
export type PlanMixRow = {
    plan: PlanKey;
    label: string;
    accounts: number;
    mrr_cents: number;
    mrr_share_pct: number;
    accounts_share_pct: number;
};

export type DashboardMetricsPayload = {
    generated_at: string;
    current_mrr_cents: number;
    previous_month_mrr_cents: number;
    mrr_change_pct: number;
    previous_month_label: string;
    has_history: boolean;
    mrr: Record<'30d' | '3m' | '12m', MrrPoint[]>;
    signups: Record<'12w' | '8w' | '4w', SignupPoint[]>;
    status: Record<'30d' | '3m' | '12m', { total: number; slices: StatusSlice[] }>;
    funnel: Record<'30d' | '3m' | '12m', { steps: FunnelStep[]; converted: number; trials: number; conversion_pct: number }>;
    churn: Record<'30d' | '3m' | '12m', ChurnPoint[]>;
    plan_mix: Record<'30d' | '3m' | '12m', PlanMixRow[]>;
};

const STATUS_LABELS: Record<AccountStatus, string> = {
    active: 'Active',
    trialing: 'Trialing',
    past_due: 'Past due',
    canceled: 'Canceled',
    deactivated: 'Deactivated',
};

const PLAN_LABELS: Record<PlanKey, string> = {
    solo: 'Solo',
    fleet: 'Fleet',
    enterprise: 'Enterprise',
};

export function isPlanKey(value: string | null | undefined): value is PlanKey {
    return value === 'solo' || value === 'fleet' || value === 'enterprise';
}

export function normalizeAccountStatus(status: string | null | undefined): AccountStatus | null {
    if (status === 'active' || status === 'trialing' || status === 'past_due' || status === 'canceled' || status === 'deactivated') {
        return status;
    }
    if (status === 'suspended') {
        return 'deactivated';
    }
    return null;
}

export function planPriceMap(rows: PlanPriceRow[] | null | undefined): Record<PlanKey, number> {
    const prices = { ...FALLBACK_PLAN_CENTS };
    for (const row of rows ?? []) {
        if (isPlanKey(row.plan) && Number.isFinite(row.monthly_cents) && row.monthly_cents >= 0) {
            prices[row.plan] = row.monthly_cents;
        }
    }
    return prices;
}

export function tenantPlan(tenant: TenantMetricRow, billing: BillingMetricRow | undefined): PlanKey {
    if (isPlanKey(billing?.plan)) {
        return billing.plan;
    }
    if (isPlanKey(tenant.plan_tier)) {
        return tenant.plan_tier;
    }
    return 'solo';
}

/** MRR is attributed to the tenant's actual plan and only when the account is paying. */
export function tenantMrrCents(
    tenant: TenantMetricRow,
    billing: BillingMetricRow | undefined,
    prices: Record<PlanKey, number> = FALLBACK_PLAN_CENTS,
): number {
    const status = normalizeAccountStatus(tenant.status);
    if (status !== 'active' && status !== 'past_due') {
        return 0;
    }
    return prices[tenantPlan(tenant, billing)] ?? 0;
}

export function currentMrrCents(
    tenants: TenantMetricRow[],
    billingRows: BillingMetricRow[],
    prices: Record<PlanKey, number> = FALLBACK_PLAN_CENTS,
): number {
    const billingByTenant = new Map(billingRows.map((row) => [row.tenant_id, row]));
    return tenants.reduce((sum, tenant) => sum + tenantMrrCents(tenant, billingByTenant.get(tenant.id), prices), 0);
}

export function percentChange(current: number, previous: number): number {
    if (previous === 0) {
        return current === 0 ? 0 : 100;
    }
    return Math.round(((current - previous) / previous) * 1000) / 10;
}

export function startOfUtcDay(value: Date): Date {
    return new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate()));
}

export function addUtcDays(value: Date, days: number): Date {
    const next = new Date(value.getTime());
    next.setUTCDate(next.getUTCDate() + days);
    return next;
}

export function addUtcMonths(value: Date, months: number): Date {
    return new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth() + months, 1));
}

export function isoDate(value: Date): string {
    return value.toISOString().slice(0, 10);
}

export function parseTime(value: string | null | undefined): number | null {
    if (!value) {
        return null;
    }
    const time = new Date(value).getTime();
    return Number.isNaN(time) ? null : time;
}

export function periodStart(period: '30d' | '3m' | '12m', now: Date): Date {
    if (period === '30d') {
        return addUtcDays(startOfUtcDay(now), -29);
    }
    if (period === '3m') {
        return addUtcMonths(startOfUtcDay(now), -2);
    }
    return addUtcMonths(startOfUtcDay(now), -11);
}

export function monthLabel(value: Date): string {
    return value.toLocaleString('en-US', { month: 'short', timeZone: 'UTC' });
}

export function weekLabel(value: Date): string {
    return value.toLocaleString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
}

export function reconstructStatusAt(tenant: TenantMetricRow, at: Date): AccountStatus | null {
    const created = parseTime(tenant.created_at);
    if (created == null || created > at.getTime() + 24 * 60 * 60 * 1000 - 1) {
        return null;
    }
    const deactivated = parseTime(tenant.deactivated_at);
    if (deactivated != null && deactivated <= at.getTime() + 24 * 60 * 60 * 1000 - 1) {
        return 'deactivated';
    }
    const current = normalizeAccountStatus(tenant.status);
    if (current === 'canceled') {
        const updated = parseTime(tenant.updated_at) ?? created;
        if (updated <= at.getTime() + 24 * 60 * 60 * 1000 - 1) {
            return 'canceled';
        }
    }
    const trialEnd = parseTime(tenant.trial_ends_at);
    if (trialEnd != null && trialEnd > at.getTime()) {
        return current === 'past_due' ? 'past_due' : 'trialing';
    }
    if (current === 'trialing' && trialEnd != null && trialEnd <= at.getTime()) {
        return 'trialing';
    }
    return current ?? 'trialing';
}

export function reconstructMrrAt(
    tenants: TenantMetricRow[],
    billingRows: BillingMetricRow[],
    at: Date,
    prices: Record<PlanKey, number> = FALLBACK_PLAN_CENTS,
): number {
    const billingByTenant = new Map(billingRows.map((row) => [row.tenant_id, row]));
    let total = 0;
    for (const tenant of tenants) {
        const status = reconstructStatusAt(tenant, at);
        if (status !== 'active' && status !== 'past_due') {
            continue;
        }
        total += prices[tenantPlan(tenant, billingByTenant.get(tenant.id))] ?? 0;
    }
    return total;
}

export function reconstructPastDueAt(tenants: TenantMetricRow[], at: Date): number {
    return tenants.filter((tenant) => reconstructStatusAt(tenant, at) === 'past_due').length;
}

export function churnedInWindow(tenants: TenantMetricRow[], from: Date, to: Date): number {
    const start = from.getTime();
    const end = to.getTime();
    return tenants.filter((tenant) => {
        const status = normalizeAccountStatus(tenant.status);
        if (status !== 'canceled' && status !== 'deactivated') {
            return false;
        }
        const when = parseTime(tenant.deactivated_at) ?? parseTime(tenant.updated_at) ?? parseTime(tenant.created_at);
        return when != null && when >= start && when <= end;
    }).length;
}

export function churnRatePct(churned: number, base: number): number {
    if (base <= 0) {
        return 0;
    }
    return Math.round((churned / base) * 1000) / 10;
}

export function buildMrrSeries(
    tenants: TenantMetricRow[],
    billingRows: BillingMetricRow[],
    snapshots: SnapshotRow[],
    period: '30d' | '3m' | '12m',
    now: Date,
    prices: Record<PlanKey, number> = FALLBACK_PLAN_CENTS,
): MrrPoint[] {
    const snapshotByDate = new Map(snapshots.map((row) => [row.snapshot_date, row]));
    if (period === '30d') {
        const points: MrrPoint[] = [];
        for (let i = 29; i >= 0; i -= 1) {
            const day = addUtcDays(startOfUtcDay(now), -i);
            const key = isoDate(day);
            const snap = snapshotByDate.get(key);
            points.push({
                label: weekLabel(day),
                date: key,
                mrr_cents: snap ? snap.mrr_cents : reconstructMrrAt(tenants, billingRows, day, prices),
            });
        }
        return points;
    }
    const months = period === '3m' ? 3 : 12;
    const points: MrrPoint[] = [];
    for (let i = months - 1; i >= 0; i -= 1) {
        const monthStart = addUtcMonths(startOfUtcDay(now), -i);
        const monthEnd = addUtcDays(addUtcMonths(monthStart, 1), -1);
        const asOf = monthEnd.getTime() > now.getTime() ? startOfUtcDay(now) : monthEnd;
        const key = isoDate(asOf);
        const snap = snapshotByDate.get(key);
        points.push({
            label: monthLabel(monthStart),
            date: key,
            mrr_cents: snap ? snap.mrr_cents : reconstructMrrAt(tenants, billingRows, asOf, prices),
        });
    }
    return points;
}

export function buildSignupSeries(tenants: TenantMetricRow[], weeks: 4 | 8 | 12, now: Date): SignupPoint[] {
    const today = startOfUtcDay(now);
    const weekday = today.getUTCDay();
    const thisWeekStart = addUtcDays(today, -((weekday + 6) % 7));
    const points: SignupPoint[] = [];
    for (let i = weeks - 1; i >= 0; i -= 1) {
        const start = addUtcDays(thisWeekStart, -7 * i);
        const end = addUtcDays(start, 7);
        const count = tenants.filter((tenant) => {
            const created = parseTime(tenant.created_at);
            return created != null && created >= start.getTime() && created < end.getTime();
        }).length;
        points.push({ label: weekLabel(start), week_start: isoDate(start), count });
    }
    return points;
}

export function buildStatusSlices(tenants: TenantMetricRow[], period: '30d' | '3m' | '12m', now: Date): { total: number; slices: StatusSlice[] } {
    const from = periodStart(period, now).getTime();
    const inPeriod = tenants.filter((tenant) => {
        const created = parseTime(tenant.created_at);
        return created != null && created >= from;
    });
    const source = period === '12m' ? tenants : inPeriod.length > 0 ? inPeriod : tenants;
    const counts: Record<AccountStatus, number> = {
        active: 0,
        trialing: 0,
        past_due: 0,
        canceled: 0,
        deactivated: 0,
    };
    for (const tenant of source) {
        const status = normalizeAccountStatus(tenant.status);
        if (status) {
            counts[status] += 1;
        }
    }
    const total = ACCOUNT_STATUSES.reduce((sum, status) => sum + counts[status], 0);
    return {
        total,
        slices: ACCOUNT_STATUSES.map((status) => ({
            status,
            label: STATUS_LABELS[status],
            count: counts[status],
            pct: total === 0 ? 0 : Math.round((counts[status] / total) * 100),
        })),
    };
}

export function tenantFinishedSetup(tenantId: string, checklist: ChecklistMetricRow[]): boolean {
    const rows = checklist.filter((row) => row.tenant_id === tenantId);
    if (rows.length === 0) {
        return true;
    }
    return rows.every((row) => row.status === 'done' || row.status === 'dismissed');
}

export function tenantStartedTrial(tenant: TenantMetricRow, billing: BillingMetricRow | undefined): boolean {
    if (billing?.trial_end || tenant.trial_ends_at) {
        return true;
    }
    const status = normalizeAccountStatus(tenant.status);
    return status === 'trialing' || status === 'active' || status === 'past_due' || status === 'canceled';
}

export function tenantPaid(tenant: TenantMetricRow, billing: BillingMetricRow | undefined): boolean {
    const tenantStatus = normalizeAccountStatus(tenant.status);
    if (tenantStatus === 'active' || tenantStatus === 'past_due') {
        return true;
    }
    return billing?.status === 'active' || billing?.status === 'past_due';
}

export function funnelPercent(part: number, whole: number): number {
    if (whole <= 0) {
        return 0;
    }
    return Math.min(100, Math.round((part / whole) * 100));
}

/**
 * Trial-to-paid funnel. Trials can start before setup is finished, so stages are:
 * Signed up → Started trial → Finished setup → Paid.
 * Each later stage is the subset of accounts that reached that stage and every earlier stage.
 */
export function buildFunnel(
    tenants: TenantMetricRow[],
    billingRows: BillingMetricRow[],
    drafts: DraftMetricRow[],
    checklist: ChecklistMetricRow[],
    period: '30d' | '3m' | '12m',
    now: Date,
): { steps: FunnelStep[]; converted: number; trials: number; conversion_pct: number } {
    const from = periodStart(period, now).getTime();
    const billingByTenant = new Map(billingRows.map((row) => [row.tenant_id, row]));
    const periodTenants = tenants.filter((tenant) => {
        const created = parseTime(tenant.created_at);
        return created != null && created >= from;
    });
    const periodDrafts = drafts.filter((draft) => {
        const created = parseTime(draft.created_at);
        return created != null && created >= from;
    });
    const signedUp = periodTenants.length + periodDrafts.length;
    const trialTenants = periodTenants.filter((tenant) => tenantStartedTrial(tenant, billingByTenant.get(tenant.id)));
    const finishedTenants = trialTenants.filter((tenant) => tenantFinishedSetup(tenant.id, checklist));
    const paidTenants = finishedTenants.filter((tenant) => tenantPaid(tenant, billingByTenant.get(tenant.id)));
    const trials = trialTenants.length;
    const finished = finishedTenants.length;
    const paid = paidTenants.length;
    const steps: FunnelStep[] = [
        { key: 'signed_up', label: 'Signed up', count: signedUp, pct_of_previous: null, pct_of_signed_up: signedUp === 0 ? 0 : 100 },
        {
            key: 'started_trial',
            label: 'Started trial',
            count: trials,
            pct_of_previous: funnelPercent(trials, signedUp),
            pct_of_signed_up: funnelPercent(trials, signedUp),
        },
        {
            key: 'finished_setup',
            label: 'Finished setup',
            count: finished,
            pct_of_previous: funnelPercent(finished, trials),
            pct_of_signed_up: funnelPercent(finished, signedUp),
        },
        {
            key: 'paid',
            label: 'Paid',
            count: paid,
            pct_of_previous: funnelPercent(paid, finished),
            pct_of_signed_up: funnelPercent(paid, signedUp),
        },
    ];
    return {
        steps,
        converted: paid,
        trials,
        conversion_pct: funnelPercent(paid, trials),
    };
}

export function buildChurnSeries(
    tenants: TenantMetricRow[],
    snapshots: SnapshotRow[],
    period: '30d' | '3m' | '12m',
    now: Date,
): ChurnPoint[] {
    const snapshotByDate = new Map(snapshots.map((row) => [row.snapshot_date, row]));
    const points: Array<{ date: Date; label: string }> = [];
    if (period === '30d') {
        for (let i = 29; i >= 0; i -= 1) {
            const day = addUtcDays(startOfUtcDay(now), -i);
            points.push({ date: day, label: weekLabel(day) });
        }
    } else {
        const months = period === '3m' ? 3 : 12;
        for (let i = months - 1; i >= 0; i -= 1) {
            const monthStart = addUtcMonths(startOfUtcDay(now), -i);
            const monthEnd = addUtcDays(addUtcMonths(monthStart, 1), -1);
            const asOf = monthEnd.getTime() > now.getTime() ? startOfUtcDay(now) : monthEnd;
            points.push({ date: asOf, label: monthLabel(monthStart) });
        }
    }
    return points.map(({ date, label }) => {
        const key = isoDate(date);
        const snap = snapshotByDate.get(key);
        if (snap) {
            return { label, date: key, churn_pct: Number(snap.churn_30d_pct) || 0, past_due: snap.past_due_count };
        }
        const windowStart = addUtcDays(date, -29);
        const churned = churnedInWindow(tenants, windowStart, addUtcDays(date, 1));
        const base = tenants.filter((tenant) => reconstructStatusAt(tenant, windowStart) != null).length;
        return {
            label,
            date: key,
            churn_pct: churnRatePct(churned, base),
            past_due: reconstructPastDueAt(tenants, date),
        };
    });
}

export function buildPlanMix(
    tenants: TenantMetricRow[],
    billingRows: BillingMetricRow[],
    period: '30d' | '3m' | '12m',
    now: Date,
    prices: Record<PlanKey, number> = FALLBACK_PLAN_CENTS,
): PlanMixRow[] {
    const from = periodStart(period, now).getTime();
    const billingByTenant = new Map(billingRows.map((row) => [row.tenant_id, row]));
    const source =
        period === '12m'
            ? tenants
            : tenants.filter((tenant) => {
                  const created = parseTime(tenant.created_at);
                  return created != null && created >= from;
              });
    const rows = PLAN_KEYS.map((plan) => ({
        plan,
        label: PLAN_LABELS[plan],
        accounts: 0,
        mrr_cents: 0,
        mrr_share_pct: 0,
        accounts_share_pct: 0,
    }));
    const byPlan = new Map(rows.map((row) => [row.plan, row]));
    for (const tenant of source) {
        const billing = billingByTenant.get(tenant.id);
        const plan = tenantPlan(tenant, billing);
        const row = byPlan.get(plan);
        if (!row) {
            continue;
        }
        row.accounts += 1;
        row.mrr_cents += tenantMrrCents(tenant, billing, prices);
    }
    const totalAccounts = rows.reduce((sum, row) => sum + row.accounts, 0);
    const totalMrr = rows.reduce((sum, row) => sum + row.mrr_cents, 0);
    for (const row of rows) {
        row.accounts_share_pct = totalAccounts === 0 ? 0 : Math.round((row.accounts / totalAccounts) * 100);
        row.mrr_share_pct = totalMrr === 0 ? 0 : Math.round((row.mrr_cents / totalMrr) * 100);
    }
    return rows;
}

export function previousMonthMrr(
    tenants: TenantMetricRow[],
    billingRows: BillingMetricRow[],
    snapshots: SnapshotRow[],
    now: Date,
    prices: Record<PlanKey, number> = FALLBACK_PLAN_CENTS,
): { cents: number; label: string } {
    const prevMonthEnd = addUtcDays(addUtcMonths(startOfUtcDay(now), 0), -1);
    const key = isoDate(prevMonthEnd);
    const snap = snapshots.find((row) => row.snapshot_date === key);
    return {
        cents: snap ? snap.mrr_cents : reconstructMrrAt(tenants, billingRows, prevMonthEnd, prices),
        label: monthLabel(prevMonthEnd),
    };
}

export function buildDashboardMetrics(input: {
    tenants: TenantMetricRow[];
    billing: BillingMetricRow[];
    drafts: DraftMetricRow[];
    checklist: ChecklistMetricRow[];
    snapshots: SnapshotRow[];
    plans: PlanPriceRow[];
    now?: Date;
}): DashboardMetricsPayload {
    const now = input.now ?? new Date();
    const prices = planPriceMap(input.plans);
    const current = currentMrrCents(input.tenants, input.billing, prices);
    const previous = previousMonthMrr(input.tenants, input.billing, input.snapshots, now, prices);
    return {
        generated_at: now.toISOString(),
        current_mrr_cents: current,
        previous_month_mrr_cents: previous.cents,
        mrr_change_pct: percentChange(current, previous.cents),
        previous_month_label: previous.label,
        has_history: input.tenants.length > 0 || input.snapshots.length > 0,
        mrr: {
            '30d': buildMrrSeries(input.tenants, input.billing, input.snapshots, '30d', now, prices),
            '3m': buildMrrSeries(input.tenants, input.billing, input.snapshots, '3m', now, prices),
            '12m': buildMrrSeries(input.tenants, input.billing, input.snapshots, '12m', now, prices),
        },
        signups: {
            '12w': buildSignupSeries(input.tenants, 12, now),
            '8w': buildSignupSeries(input.tenants, 8, now),
            '4w': buildSignupSeries(input.tenants, 4, now),
        },
        status: {
            '30d': buildStatusSlices(input.tenants, '30d', now),
            '3m': buildStatusSlices(input.tenants, '3m', now),
            '12m': buildStatusSlices(input.tenants, '12m', now),
        },
        funnel: {
            '30d': buildFunnel(input.tenants, input.billing, input.drafts, input.checklist, '30d', now),
            '3m': buildFunnel(input.tenants, input.billing, input.drafts, input.checklist, '3m', now),
            '12m': buildFunnel(input.tenants, input.billing, input.drafts, input.checklist, '12m', now),
        },
        churn: {
            '30d': buildChurnSeries(input.tenants, input.snapshots, '30d', now),
            '3m': buildChurnSeries(input.tenants, input.snapshots, '3m', now),
            '12m': buildChurnSeries(input.tenants, input.snapshots, '12m', now),
        },
        plan_mix: {
            '30d': buildPlanMix(input.tenants, input.billing, '30d', now, prices),
            '3m': buildPlanMix(input.tenants, input.billing, '3m', now, prices),
            '12m': buildPlanMix(input.tenants, input.billing, '12m', now, prices),
        },
    };
}

export function snapshotFromLive(input: {
    tenants: TenantMetricRow[];
    billing: BillingMetricRow[];
    plans: PlanPriceRow[];
    now?: Date;
}): SnapshotRow {
    const now = input.now ?? new Date();
    const prices = planPriceMap(input.plans);
    const status = buildStatusSlices(input.tenants, '12m', now);
    const windowStart = addUtcDays(startOfUtcDay(now), -29);
    const churned = churnedInWindow(input.tenants, windowStart, addUtcDays(startOfUtcDay(now), 1));
    const base = input.tenants.filter((tenant) => reconstructStatusAt(tenant, windowStart) != null).length;
    const count = (key: AccountStatus) => status.slices.find((slice) => slice.status === key)?.count ?? 0;
    return {
        snapshot_date: isoDate(startOfUtcDay(now)),
        mrr_cents: currentMrrCents(input.tenants, input.billing, prices),
        past_due_count: count('past_due'),
        churned_30d: churned,
        churn_30d_pct: churnRatePct(churned, base),
        active_count: count('active'),
        trialing_count: count('trialing'),
        canceled_count: count('canceled'),
        deactivated_count: count('deactivated'),
    };
}

export function backfillSnapshots(input: {
    tenants: TenantMetricRow[];
    billing: BillingMetricRow[];
    plans: PlanPriceRow[];
    now?: Date;
}): SnapshotRow[] {
    const now = input.now ?? new Date();
    if (input.tenants.length === 0) {
        return [];
    }
    const first = input.tenants.reduce((min, tenant) => {
        const created = parseTime(tenant.created_at);
        return created != null && created < min ? created : min;
    }, now.getTime());
    const prices = planPriceMap(input.plans);
    const rows: SnapshotRow[] = [];
    for (let day = startOfUtcDay(new Date(first)); day.getTime() <= startOfUtcDay(now).getTime(); day = addUtcDays(day, 1)) {
        const reconstructed = input.tenants.map((tenant) => ({
            ...tenant,
            status: reconstructStatusAt(tenant, day) ?? tenant.status,
        }));
        const live = snapshotFromLive({ tenants: reconstructed, billing: input.billing, plans: input.plans, now: day });
        live.mrr_cents = reconstructMrrAt(input.tenants, input.billing, day, prices);
        live.snapshot_date = isoDate(day);
        rows.push(live);
    }
    return rows;
}
