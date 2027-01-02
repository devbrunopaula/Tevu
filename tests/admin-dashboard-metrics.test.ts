import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import {
    buildDashboardMetrics,
    buildFunnel,
    buildPlanMix,
    buildSignupSeries,
    churnRatePct,
    currentMrrCents,
    funnelPercent,
    percentChange,
    tenantMrrCents,
    type BillingMetricRow,
    type ChecklistMetricRow,
    type DraftMetricRow,
    type TenantMetricRow,
} from '../lib/admin/metrics';

const root = process.cwd();

function read(relativePath: string) {
    return readFileSync(path.join(root, relativePath), 'utf8');
}

const now = new Date('2027-01-02T12:00:00.000Z');

const tenants: TenantMetricRow[] = [
    {
        id: 't-active',
        status: 'active',
        plan_tier: 'fleet',
        created_at: '2026-12-18T20:54:17.000Z',
        trial_ends_at: '2027-01-02T04:38:43.000Z',
        deactivated_at: null,
        updated_at: '2027-01-02T02:21:26.000Z',
    },
    {
        id: 't-trial-fleet',
        status: 'trialing',
        plan_tier: 'fleet',
        created_at: '2026-12-20T07:44:52.000Z',
        trial_ends_at: '2027-01-03T07:44:52.000Z',
        deactivated_at: null,
        updated_at: '2027-01-02T04:23:35.000Z',
    },
    {
        id: 't-trial-solo',
        status: 'trialing',
        plan_tier: 'solo',
        created_at: '2027-01-01T23:38:55.000Z',
        trial_ends_at: '2027-01-15T23:38:55.000Z',
        deactivated_at: null,
        updated_at: '2027-01-02T04:07:11.000Z',
    },
    {
        id: 't-churned',
        status: 'canceled',
        plan_tier: 'solo',
        created_at: '2026-11-01T00:00:00.000Z',
        trial_ends_at: '2026-11-15T00:00:00.000Z',
        deactivated_at: null,
        updated_at: '2026-12-20T00:00:00.000Z',
    },
];

const billing: BillingMetricRow[] = [
    { tenant_id: 't-active', plan: 'fleet', status: 'trialing', trial_end: '2027-01-02T04:38:43.000Z', current_period_end: null, updated_at: '2027-01-02T00:09:04.000Z' },
    { tenant_id: 't-trial-fleet', plan: 'fleet', status: 'trialing', trial_end: '2027-01-03T07:44:52.000Z', current_period_end: null, updated_at: '2027-01-02T00:09:04.000Z' },
    { tenant_id: 't-trial-solo', plan: 'solo', status: 'trialing', trial_end: '2027-01-15T23:38:55.000Z', current_period_end: null, updated_at: '2027-01-02T00:09:04.000Z' },
    { tenant_id: 't-churned', plan: 'solo', status: 'canceled', trial_end: '2026-11-15T00:00:00.000Z', current_period_end: null, updated_at: '2026-12-20T00:00:00.000Z' },
];

const drafts: DraftMetricRow[] = [{ user_id: 'u-draft', created_at: '2027-01-01T10:00:00.000Z' }];
const checklist: ChecklistMetricRow[] = [
    { tenant_id: 't-trial-solo', item: 'company_address', status: 'done' },
    { tenant_id: 't-trial-solo', item: 'mc_dot', status: 'pending' },
];

test('MRR uses the tenant actual plan and only paying statuses', () => {
    assert.equal(tenantMrrCents(tenants[0], billing[0]), 3999);
    assert.equal(tenantMrrCents(tenants[1], billing[1]), 0);
    assert.equal(tenantMrrCents({ ...tenants[2], status: 'past_due' }, billing[2]), 999);
    assert.equal(currentMrrCents(tenants, billing), 3999);
    assert.equal(percentChange(3999, 3999), 0);
    assert.equal(percentChange(3999, 0), 100);
});

test('plan mix attributes MRR to the billed plan, not a default bucket', () => {
    const mix = buildPlanMix(tenants, billing, '12m', now);
    const fleet = mix.find((row) => row.plan === 'fleet');
    const solo = mix.find((row) => row.plan === 'solo');
    const enterprise = mix.find((row) => row.plan === 'enterprise');
    assert.equal(fleet?.accounts, 2);
    assert.equal(fleet?.mrr_cents, 3999);
    assert.equal(fleet?.mrr_share_pct, 100);
    assert.equal(solo?.accounts, 2);
    assert.equal(solo?.mrr_cents, 0);
    assert.equal(enterprise?.accounts, 0);
    assert.equal(enterprise?.mrr_cents, 0);
});

test('funnel counts drafts, setup, trials, and paid conversions', () => {
    const funnel = buildFunnel(tenants, billing, drafts, checklist, '12m', now);
    assert.deepEqual(
        funnel.steps.map((step) => step.key),
        ['signed_up', 'started_trial', 'finished_setup', 'paid'],
    );
    assert.equal(funnel.steps[0]?.count, 5);
    assert.equal(funnel.steps[1]?.count, 4);
    assert.equal(funnel.steps[2]?.count, 3);
    assert.equal(funnel.steps[3]?.count, 1);
    assert.equal(funnel.converted, 1);
    assert.equal(funnel.trials, 4);
    assert.equal(funnel.conversion_pct, 25);
    for (let i = 1; i < funnel.steps.length; i += 1) {
        assert.ok((funnel.steps[i]?.count ?? 0) <= (funnel.steps[i - 1]?.count ?? 0));
        assert.ok((funnel.steps[i]?.pct_of_previous ?? 0) <= 100);
        assert.ok((funnel.steps[i]?.pct_of_signed_up ?? 0) <= 100);
    }
    assert.equal(funnel.steps[1]?.pct_of_previous, 80);
    assert.equal(funnel.steps[1]?.pct_of_signed_up, 80);
    assert.equal(funnel.steps[2]?.pct_of_previous, 75);
    assert.equal(funnel.steps[2]?.pct_of_signed_up, 60);
    assert.equal(funnel.steps[3]?.pct_of_previous, 33);
    assert.equal(funnel.steps[3]?.pct_of_signed_up, 20);
    assert.equal(funnelPercent(7, 4), 100);
});

test('churn rate and weekly signups use real timestamps', () => {
    assert.equal(churnRatePct(1, 4), 25);
    assert.equal(churnRatePct(0, 0), 0);
    const weeks = buildSignupSeries(tenants, 12, now);
    assert.equal(weeks.length, 12);
    assert.ok(weeks.some((week) => week.count > 0));
});

test('dashboard payload includes all chart periods from live-shaped rows', () => {
    const payload = buildDashboardMetrics({
        tenants,
        billing,
        drafts,
        checklist,
        snapshots: [],
        plans: [
            { plan: 'solo', monthly_cents: 999 },
            { plan: 'fleet', monthly_cents: 3999 },
            { plan: 'enterprise', monthly_cents: 9900 },
        ],
        now,
    });
    assert.equal(payload.current_mrr_cents, 3999);
    assert.equal(payload.mrr['12m'].length, 12);
    assert.equal(payload.signups['12w'].length, 12);
    assert.equal(payload.status['12m'].total, 4);
    assert.equal(payload.plan_mix['12m'].find((row) => row.plan === 'fleet')?.mrr_cents, 3999);
    assert.equal(payload.has_history, true);
});

test('admin dashboard rename, docs, and migration wiring', () => {
    assert.match(read('app/(admin)/admin/page.tsx'), /Admin Dashboard/);
    assert.doesNotMatch(read('app/(admin)/admin/page.tsx'), /Admin Overview/);
    assert.match(read('components/admin/admin-shell.tsx'), /label: 'Dashboard'/);
    assert.match(read('lib/app-version.ts'), /1\.13\.0/);
    assert.match(read('lib/api/v1/openapi-paths.ts'), /\/admin\/metrics/);
    assert.match(read('lib/api/v1/docs-content.ts'), /\/admin\/metrics/);
    assert.match(read('supabase/migrations/20270104101000_api_scopes_metrics_read.sql'), /metrics:read/);
    assert.match(read('supabase/migrations/20270104101000_api_scopes_metrics_read.sql'), /ON CONFLICT \(scope\) DO NOTHING/);
    assert.match(read('vercel.json'), /\/api\/cron\/platform-metrics/);
    assert.doesNotMatch(read('components/admin/admin-dashboard-charts.tsx'), /style=\{\{/);
    assert.doesNotMatch(read('app/(admin)/admin/page.tsx'), /Landstar|BCODash/);
});
