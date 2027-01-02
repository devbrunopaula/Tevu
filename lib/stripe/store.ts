import { BillingConfigError } from '@/lib/stripe/errors';
import { createServiceRoleClient } from '@/lib/supabase/service-role';

export type TenantBillingRow = {
    id: string;
    stripe_customer_id: string | null;
    stripe_subscription_id: string | null;
    stripe_price_id: string | null;
    subscription_status: string | null;
    trial_ends_at: string | null;
    current_period_end: string | null;
    cancel_at_period_end: boolean;
    plan_tier?: string | null;
    default_payment_method_brand?: string | null;
    default_payment_method_last4?: string | null;
    default_payment_method_exp_month?: number | null;
    default_payment_method_exp_year?: number | null;
    billing_email?: string | null;
    billing_company?: string | null;
    billing_address?: string | null;
    tax_id?: string | null;
};

export type TenantBillingUpdate = {
    stripe_customer_id?: string;
    stripe_subscription_id?: string | null;
    stripe_price_id?: string | null;
    subscription_status?: string;
    trial_ends_at?: string | null;
    current_period_end?: string | null;
    cancel_at_period_end?: boolean;
    plan_tier?: string | null;
    default_payment_method_brand?: string | null;
    default_payment_method_last4?: string | null;
    default_payment_method_exp_month?: number | null;
    default_payment_method_exp_year?: number | null;
    billing_email?: string | null;
    billing_company?: string | null;
    billing_address?: string | null;
    billing_address_line1?: string | null;
    billing_address_city?: string | null;
    billing_address_state?: string | null;
    billing_address_postal?: string | null;
    billing_address_country?: string | null;
    tax_id?: string | null;
};

export type TenantBillingStore = {
    findById(id: string): Promise<TenantBillingRow | null>;
    findByCustomerId(customerId: string): Promise<TenantBillingRow | null>;
    findBySubscriptionId(subscriptionId: string): Promise<TenantBillingRow | null>;
    update(id: string, patch: TenantBillingUpdate): Promise<void>;
    claimEvent?(eventId: string, eventType: string): Promise<boolean>;
};

const BILLING_COLUMNS =
    'tenant_id, stripe_customer_id, stripe_subscription_id, stripe_price_id, status, trial_end, current_period_end, cancel_at_period_end, plan, default_payment_method_brand, default_payment_method_last4, default_payment_method_exp_month, default_payment_method_exp_year, billing_email, billing_company, billing_address, tax_id';

function asRow(value: unknown): TenantBillingRow | null {
    if (!value || typeof value !== 'object') {
        return null;
    }
    const row = value as Record<string, unknown>;
    const id = typeof row.tenant_id === 'string' ? row.tenant_id : typeof row.id === 'string' ? row.id : null;
    if (!id) {
        return null;
    }
    return {
        id,
        stripe_customer_id: typeof row.stripe_customer_id === 'string' ? row.stripe_customer_id : null,
        stripe_subscription_id: typeof row.stripe_subscription_id === 'string' ? row.stripe_subscription_id : null,
        stripe_price_id: typeof row.stripe_price_id === 'string' ? row.stripe_price_id : null,
        subscription_status: typeof row.status === 'string' ? row.status : typeof row.subscription_status === 'string' ? row.subscription_status : null,
        trial_ends_at: typeof row.trial_end === 'string' ? row.trial_end : typeof row.trial_ends_at === 'string' ? row.trial_ends_at : null,
        current_period_end: typeof row.current_period_end === 'string' ? row.current_period_end : null,
        cancel_at_period_end: row.cancel_at_period_end === true,
        plan_tier: typeof row.plan === 'string' ? row.plan : typeof row.plan_tier === 'string' ? row.plan_tier : null,
        default_payment_method_brand: typeof row.default_payment_method_brand === 'string' ? row.default_payment_method_brand : null,
        default_payment_method_last4: typeof row.default_payment_method_last4 === 'string' ? row.default_payment_method_last4 : null,
        default_payment_method_exp_month: typeof row.default_payment_method_exp_month === 'number' ? row.default_payment_method_exp_month : null,
        default_payment_method_exp_year: typeof row.default_payment_method_exp_year === 'number' ? row.default_payment_method_exp_year : null,
        billing_email: typeof row.billing_email === 'string' ? row.billing_email : null,
        billing_company: typeof row.billing_company === 'string' ? row.billing_company : null,
        billing_address: typeof row.billing_address === 'string' ? row.billing_address : null,
        tax_id: typeof row.tax_id === 'string' ? row.tax_id : null,
    };
}

function toTablePatch(patch: TenantBillingUpdate): Record<string, unknown> {
    const next: Record<string, unknown> = {};
    if (patch.stripe_customer_id !== undefined) next.stripe_customer_id = patch.stripe_customer_id;
    if (patch.stripe_subscription_id !== undefined) next.stripe_subscription_id = patch.stripe_subscription_id;
    if (patch.stripe_price_id !== undefined) next.stripe_price_id = patch.stripe_price_id;
    if (patch.subscription_status !== undefined) next.status = patch.subscription_status;
    if (patch.trial_ends_at !== undefined) next.trial_end = patch.trial_ends_at;
    if (patch.current_period_end !== undefined) next.current_period_end = patch.current_period_end;
    if (patch.cancel_at_period_end !== undefined) next.cancel_at_period_end = patch.cancel_at_period_end;
    if (patch.plan_tier !== undefined) next.plan = patch.plan_tier;
    if (patch.default_payment_method_brand !== undefined) next.default_payment_method_brand = patch.default_payment_method_brand;
    if (patch.default_payment_method_last4 !== undefined) next.default_payment_method_last4 = patch.default_payment_method_last4;
    if (patch.default_payment_method_exp_month !== undefined) next.default_payment_method_exp_month = patch.default_payment_method_exp_month;
    if (patch.default_payment_method_exp_year !== undefined) next.default_payment_method_exp_year = patch.default_payment_method_exp_year;
    if (patch.billing_email !== undefined) next.billing_email = patch.billing_email;
    if (patch.billing_company !== undefined) next.billing_company = patch.billing_company;
    if (patch.billing_address !== undefined) next.billing_address = patch.billing_address;
    if (patch.billing_address_line1 !== undefined) next.billing_address_line1 = patch.billing_address_line1;
    if (patch.billing_address_city !== undefined) next.billing_address_city = patch.billing_address_city;
    if (patch.billing_address_state !== undefined) next.billing_address_state = patch.billing_address_state;
    if (patch.billing_address_postal !== undefined) next.billing_address_postal = patch.billing_address_postal;
    if (patch.billing_address_country !== undefined) next.billing_address_country = patch.billing_address_country;
    if (patch.tax_id !== undefined) next.tax_id = patch.tax_id;
    return next;
}

export function createTenantBillingStore(): TenantBillingStore {
    const supabase = createServiceRoleClient();

    async function findOne(column: 'tenant_id' | 'stripe_customer_id' | 'stripe_subscription_id', value: string): Promise<TenantBillingRow | null> {
        const { data, error } = await supabase.from('tenant_billing').select(BILLING_COLUMNS).eq(column, value).maybeSingle();
        if (error) {
            console.error(`Tenant billing lookup failed (${column}).`);
            throw new BillingConfigError('Could not read tenant billing.');
        }
        return asRow(data);
    }

    return {
        findById: (id) => findOne('tenant_id', id),
        findByCustomerId: (customerId) => findOne('stripe_customer_id', customerId),
        findBySubscriptionId: (subscriptionId) => findOne('stripe_subscription_id', subscriptionId),
        async update(id, patch) {
            const tablePatch = toTablePatch(patch);
            const existing = await findOne('tenant_id', id);
            if (!existing) {
                const { error } = await supabase.from('tenant_billing').insert({ tenant_id: id, ...tablePatch });
                if (error) {
                    console.error('Tenant billing insert failed.');
                    throw new BillingConfigError('Could not save tenant billing.');
                }
                return;
            }
            const { error } = await supabase.from('tenant_billing').update(tablePatch).eq('tenant_id', id);
            if (error) {
                console.error('Tenant billing update failed.');
                throw new BillingConfigError('Could not save tenant billing.');
            }
        },
        async claimEvent(eventId, eventType) {
            const { error } = await supabase.from('processed_events').insert({ event_id: eventId, event_type: eventType });
            if (!error) {
                return true;
            }
            if (error.code === '23505') {
                return false;
            }
            console.error('Could not record a processed Stripe event.');
            throw new BillingConfigError('Could not record billing event.');
        },
    };
}
