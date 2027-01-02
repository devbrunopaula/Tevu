import { snapshotFromBillingRow, type BillingPriceIds, type BillingRowInput, type SubscriptionSnapshot } from '@/lib/billing/subscription';
import { createClient } from '@/lib/supabase/server';
import { cache } from '@/lib/react-cache';

const BILLING_COLUMNS =
    'plan_tier, stripe_customer_id, stripe_price_id, subscription_status, trial_ends_at, current_period_end, cancel_at_period_end, status, trial_end, plan';

function priceIds(): BillingPriceIds {
    return {
        solo: process.env.STRIPE_PRICE_SOLO ?? null,
        fleet: process.env.STRIPE_PRICE_FLEET ?? null,
        enterprise: process.env.STRIPE_PRICE_ENTERPRISE ?? null,
    };
}

/**
 * Reads the signed-in tenant through public.tenant_billing.
 * The user session is the caller, so the view's role check applies.
 * Price ids stay on the server; the page receives a plan tier only.
 */
async function loadTenantSubscriptionUncached(tenantId: string | null): Promise<SubscriptionSnapshot> {
    if (!tenantId) {
        return snapshotFromBillingRow(null, priceIds(), false);
    }
    try {
        const supabase = createClient();
        const { data, error } = await supabase.from('tenant_billing').select(BILLING_COLUMNS).eq('tenant_id', tenantId).maybeSingle();
        if (error) {
            console.error('Subscription status could not be read.');
            return snapshotFromBillingRow(null, priceIds());
        }
        return snapshotFromBillingRow((data as BillingRowInput | null) ?? null, priceIds());
    } catch {
        console.error('Subscription status could not be read.');
        return snapshotFromBillingRow(null, priceIds());
    }
}

export const loadTenantSubscription = cache(loadTenantSubscriptionUncached);
