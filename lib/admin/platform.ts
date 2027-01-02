import { adminStripe, stripeBillingReadError } from '@/lib/billing/admin';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import { createClient } from '@/lib/supabase/server';

export type PlatformPlan = {
    plan: 'solo' | 'fleet' | 'enterprise';
    monthly_cents: number;
    yearly_cents: number | null;
    trial_days: number;
    truck_limit: number | null;
    user_limit: number | null;
    storage_gb: number | null;
    public_api: boolean;
    integrations: string;
    stripe_price_id: string | null;
    status: string;
};

export type PlatformSettings = {
    signup_approval_required: boolean;
    trial_end_behavior: string;
    default_trial_days: number;
    view_as_minutes: number;
    allow_extend_trial: boolean;
};

export async function fetchPlatformPlans(): Promise<PlatformPlan[]> {
    const supabase = createClient();
    const { data } = await supabase.from('platform_plans').select('*').order('monthly_cents');
    return (data ?? []) as PlatformPlan[];
}

export async function fetchPlatformCoupons() {
    const supabase = createClient();
    const { data } = await supabase.from('platform_coupons').select('id, code, discount_label, duration_label, active').order('code');
    return (data ?? []) as Array<{ id: string; code: string; discount_label: string; duration_label: string; active: boolean }>;
}

export async function fetchPlatformSettings(): Promise<PlatformSettings> {
    const supabase = createClient();
    const { data } = await supabase
        .from('platform_settings')
        .select('signup_approval_required, trial_end_behavior, default_trial_days, view_as_minutes, allow_extend_trial')
        .eq('id', true)
        .maybeSingle();
    const row = data as Partial<PlatformSettings> | null;
    return {
        signup_approval_required: Boolean(row?.signup_approval_required),
        trial_end_behavior: row?.trial_end_behavior ?? 'read_only',
        default_trial_days: row?.default_trial_days ?? 14,
        view_as_minutes: row?.view_as_minutes ?? 30,
        allow_extend_trial: row?.allow_extend_trial ?? true,
    };
}

export async function fetchPendingAccounts() {
    const service = createServiceRoleClient();
    const { data } = await service.from('tenants').select('id, name, created_at, signup_source').eq('status', 'pending').order('created_at', { ascending: false });
    return (data ?? []) as Array<{ id: string; name: string; created_at: string; signup_source: string }>;
}

export async function refreshAdminNotifications() {
    const service = createServiceRoleClient();
    const since = new Date(Date.now() - 7 * 86400000).toISOString();
    const [{ data: signups }, { data: pastDue }, { data: pending }, { data: errors }] = await Promise.all([
        service.from('tenants').select('id, name, created_at').gte('created_at', since).eq('signup_source', 'self_serve'),
        service.from('tenants').select('id, name').eq('status', 'past_due'),
        service.from('tenants').select('id, name').eq('status', 'pending'),
        service.from('app_error_log').select('id').gte('created_at', new Date(Date.now() - 3600000).toISOString()),
    ]);

    const rows: Array<{ kind: string; title: string; body: string; tenant_id: string | null; dedupe_key: string }> = [];
    for (const tenant of signups ?? []) {
        rows.push({
            kind: 'signup',
            title: `New signup · ${tenant.name}`,
            body: 'A self-serve account was created.',
            tenant_id: tenant.id,
            dedupe_key: `signup:${tenant.id}`,
        });
    }
    for (const tenant of pastDue ?? []) {
        rows.push({
            kind: 'failed_payment',
            title: `Failed payment · ${tenant.name}`,
            body: 'The subscription is past due.',
            tenant_id: tenant.id,
            dedupe_key: `failed_payment:${tenant.id}`,
        });
    }
    for (const tenant of pending ?? []) {
        rows.push({
            kind: 'pending_approval',
            title: `Signup pending approval · ${tenant.name}`,
            body: 'Approve the account before the owner can sign in.',
            tenant_id: tenant.id,
            dedupe_key: `pending:${tenant.id}`,
        });
    }
    if ((errors ?? []).length >= 10) {
        const hour = new Date().toISOString().slice(0, 13);
        rows.push({
            kind: 'error_spike',
            title: 'Error spike',
            body: `${errors?.length ?? 0} errors were recorded in the last hour.`,
            tenant_id: null,
            dedupe_key: `error_spike:${hour}`,
        });
    }
    if (rows.length > 0) {
        await service.from('admin_notifications').upsert(rows, { onConflict: 'dedupe_key', ignoreDuplicates: true });
    }
}

export async function fetchAdminNotifications() {
    await refreshAdminNotifications();
    const supabase = createClient();
    const { data } = await supabase.from('admin_notifications').select('id, kind, title, body, tenant_id, created_at, read_at').order('created_at', { ascending: false }).limit(50);
    return (data ?? []) as Array<{ id: string; kind: string; title: string; body: string; tenant_id: string | null; created_at: string; read_at: string | null }>;
}

export async function fetchBillingRevenue() {
    const service = createServiceRoleClient();
    const { data: tenants } = await service
        .from('tenants')
        .select('id, name, plan_tier, status, subscription_status, trial_ends_at, current_period_end, stripe_customer_id')
        .order('name');
    const accounts = (tenants ?? []) as Array<{
        id: string;
        name: string;
        plan_tier: string;
        status: string;
        subscription_status: string | null;
        trial_ends_at: string | null;
        current_period_end: string | null;
        stripe_customer_id: string | null;
    }>;
    const prices: Record<string, number> = { solo: 999, fleet: 3999, enterprise: 9900 };
    const active = accounts.filter((row) => row.status === 'active');
    const mrr = active.reduce((sum, row) => sum + (prices[row.plan_tier] ?? 0), 0);
    const stripe = adminStripe();
    let invoices: Array<{ id: string; number: string | null; customer: string | null; amount: number; status: string | null; pdf: string | null }> = [];
    let failed: Array<{ id: string; customer: string | null; amount: number; reason: string }> = [];
    let stripeError: string | null = null;
    if (stripe) {
        try {
            const listed = await stripe.invoices.list({ limit: 20 });
            invoices = listed.data.map((invoice) => ({
                id: invoice.id,
                number: invoice.number,
                customer: typeof invoice.customer === 'string' ? invoice.customer : invoice.customer?.id ?? null,
                amount: invoice.amount_due,
                status: invoice.status,
                pdf: invoice.invoice_pdf ?? null,
            }));
            failed = listed.data
                .filter((invoice) => invoice.status === 'open' && invoice.attempted)
                .map((invoice) => ({
                    id: invoice.id,
                    customer: typeof invoice.customer === 'string' ? invoice.customer : invoice.customer?.id ?? null,
                    amount: invoice.amount_due,
                    reason: invoice.last_finalization_error?.message ?? 'Payment failed',
                }));
        } catch (error) {
            stripeError = stripeBillingReadError(error);
        }
    }
    const customerNames = new Map(accounts.filter((row) => row.stripe_customer_id).map((row) => [row.stripe_customer_id as string, row.name]));
    return {
        mrr,
        active: active.length,
        trialing: accounts.filter((row) => row.status === 'trialing').length,
        pastDue: accounts.filter((row) => row.status === 'past_due').length,
        accounts,
        invoices: invoices.map((invoice) => ({ ...invoice, account: invoice.customer ? customerNames.get(invoice.customer) ?? 'Stripe customer' : '—' })),
        failed: failed.map((row) => ({ ...row, account: row.customer ? customerNames.get(row.customer) ?? 'Stripe customer' : '—' })),
        stripeReady: Boolean(stripe),
        stripeError,
    };
}

export async function fetchPlatformHealth() {
    const service = createServiceRoleClient();
    const started = Date.now();
    const db = await service.from('tenants').select('id', { count: 'exact', head: true });
    const dbMs = Date.now() - started;
    const authStarted = Date.now();
    const auth = await service.auth.admin.listUsers({ page: 1, perPage: 1 });
    const authMs = Date.now() - authStarted;
    const storage = await service.storage.listBuckets();
    const since = new Date(Date.now() - 86400000).toISOString();
    const { count: errorCount } = await service.from('app_error_log').select('id', { count: 'exact', head: true }).gte('created_at', since);
    const { data: recentErrors } = await service.from('app_error_log').select('created_at, route, message, status').gte('created_at', since).order('created_at', { ascending: false }).limit(8);
    return {
        dbOk: !db.error,
        dbMs,
        authOk: !auth.error,
        authMs,
        storageOk: !storage.error,
        bucketCount: storage.data?.length ?? 0,
        errorCount: errorCount ?? 0,
        recentErrors: (recentErrors ?? []) as Array<{ created_at: string; route: string | null; message: string | null; status: number | null }>,
        webhookConfigured: Boolean(process.env.STRIPE_WEBHOOK_SECRET?.trim()),
    };
}
