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
};

export type TenantBillingUpdate = {
    stripe_customer_id?: string;
    stripe_subscription_id?: string;
    stripe_price_id?: string | null;
    subscription_status?: string;
    trial_ends_at?: string | null;
    current_period_end?: string | null;
    cancel_at_period_end?: boolean;
};

export type TenantBillingStore = {
    findById(id: string): Promise<TenantBillingRow | null>;
    findByCustomerId(customerId: string): Promise<TenantBillingRow | null>;
    findBySubscriptionId(subscriptionId: string): Promise<TenantBillingRow | null>;
    update(id: string, patch: TenantBillingUpdate): Promise<void>;
};

const BILLING_COLUMNS = 'id, stripe_customer_id, stripe_subscription_id, stripe_price_id, subscription_status, trial_ends_at, current_period_end, cancel_at_period_end';

function asRow(value: unknown): TenantBillingRow | null {
    if (!value || typeof value !== 'object') {
        return null;
    }
    const row = value as Partial<TenantBillingRow>;
    if (typeof row.id !== 'string') {
        return null;
    }
    return {
        id: row.id,
        stripe_customer_id: row.stripe_customer_id ?? null,
        stripe_subscription_id: row.stripe_subscription_id ?? null,
        stripe_price_id: row.stripe_price_id ?? null,
        subscription_status: row.subscription_status ?? null,
        trial_ends_at: row.trial_ends_at ?? null,
        current_period_end: row.current_period_end ?? null,
        cancel_at_period_end: row.cancel_at_period_end === true,
    };
}

export function createTenantBillingStore(): TenantBillingStore {
    const supabase = createServiceRoleClient();

    async function findOne(column: 'id' | 'stripe_customer_id' | 'stripe_subscription_id', value: string): Promise<TenantBillingRow | null> {
        const { data, error } = await supabase.from('tenants').select(BILLING_COLUMNS).eq(column, value).maybeSingle();
        if (error) {
            console.error(`Tenant billing lookup failed (${column}).`);
            throw new BillingConfigError('Could not read tenant billing.');
        }
        return asRow(data);
    }

    return {
        findById: (id) => findOne('id', id),
        findByCustomerId: (customerId) => findOne('stripe_customer_id', customerId),
        findBySubscriptionId: (subscriptionId) => findOne('stripe_subscription_id', subscriptionId),
        async update(id, patch) {
            const { error } = await supabase.from('tenants').update(patch).eq('id', id);
            if (error) {
                console.error('Tenant billing update failed.');
                throw new BillingConfigError('Could not save tenant billing.');
            }
        },
    };
}
