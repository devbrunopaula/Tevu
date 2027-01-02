import { logActivity } from '@/lib/activity/log';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import { isStripeTestKey } from '@/lib/stripe/server';
import Stripe from 'stripe';

export type AdminPlan = 'solo' | 'fleet' | 'enterprise';

const FALLBACK_CENTS: Record<AdminPlan, number> = { solo: 999, fleet: 3999, enterprise: 9900 };

export function adminStripeSecret(): string | null {
    const preferred = process.env.TEVU_DEV_STRIPE_SECRET_KEY?.trim() || process.env.STRIPE_SECRET_KEY?.trim() || '';
    if (!preferred || !isStripeTestKey(preferred)) {
        return null;
    }
    return preferred;
}

export function adminStripe(): Stripe | null {
    const secret = adminStripeSecret();
    return secret ? new Stripe(secret) : null;
}

export async function planPriceId(plan: AdminPlan): Promise<string | null> {
    const service = createServiceRoleClient();
    const { data } = await service.from('platform_plans').select('stripe_price_id').eq('plan', plan).maybeSingle();
    const stored = (data as { stripe_price_id?: string | null } | null)?.stripe_price_id?.trim();
    if (stored) {
        return stored;
    }
    const envName = plan === 'fleet' ? 'STRIPE_PRICE_FLEET' : plan === 'enterprise' ? 'STRIPE_PRICE_ENTERPRISE' : 'STRIPE_PRICE_SOLO';
    return process.env[envName]?.trim() || null;
}

export async function loadTenantBilling(tenantId: string) {
    const service = createServiceRoleClient();
    const { data } = await service.from('tenant_billing').select('*').eq('tenant_id', tenantId).maybeSingle();
    return (data ?? null) as Record<string, unknown> | null;
}

async function writeBilling(tenantId: string, patch: Record<string, unknown>) {
    const service = createServiceRoleClient();
    const tenantPatch: Record<string, unknown> = {};
    for (const key of ['stripe_customer_id', 'stripe_subscription_id', 'stripe_price_id', 'plan_tier', 'subscription_status', 'current_period_end', 'trial_ends_at', 'cancel_at_period_end', 'status']) {
        if (key in patch) {
            tenantPatch[key] = patch[key];
        }
    }
    if (Object.keys(tenantPatch).length > 0) {
        await service.from('tenants').update(tenantPatch).eq('id', tenantId);
    }
    const billingPatch: Record<string, unknown> = { tenant_id: tenantId, updated_at: new Date().toISOString() };
    if ('stripe_customer_id' in patch) billingPatch.stripe_customer_id = patch.stripe_customer_id;
    if ('stripe_subscription_id' in patch) billingPatch.stripe_subscription_id = patch.stripe_subscription_id;
    if ('stripe_price_id' in patch) billingPatch.stripe_price_id = patch.stripe_price_id;
    if ('plan_tier' in patch) billingPatch.plan = patch.plan_tier;
    if ('subscription_status' in patch) billingPatch.status = patch.subscription_status;
    if ('current_period_end' in patch) billingPatch.current_period_end = patch.current_period_end;
    if ('trial_ends_at' in patch) billingPatch.trial_end = patch.trial_ends_at;
    if ('cancel_at_period_end' in patch) billingPatch.cancel_at_period_end = patch.cancel_at_period_end;
    if ('default_payment_method_brand' in patch) billingPatch.default_payment_method_brand = patch.default_payment_method_brand;
    if ('default_payment_method_last4' in patch) billingPatch.default_payment_method_last4 = patch.default_payment_method_last4;
    await service.from('tenant_billing').upsert(billingPatch);
}

export async function recordBillingActivity(tenantId: string, action: string, summary: string, tenantVisible: boolean) {
    await logActivity({
        tenantId,
        visibility: 'platform_only',
        area: 'billing',
        action,
        summary,
        entityType: 'tenant',
        entityId: tenantId,
    });
    if (tenantVisible) {
        await logActivity({
            tenantId,
            visibility: 'tenant',
            area: 'billing',
            action,
            summary,
            entityType: 'tenant',
            entityId: tenantId,
        });
    }
}

export async function ensureStripeCustomer(tenantId: string, name: string, email: string | null) {
    const stripe = adminStripe();
    const billing = await loadTenantBilling(tenantId);
    const existing = typeof billing?.stripe_customer_id === 'string' ? billing.stripe_customer_id : null;
    if (!stripe) {
        return existing;
    }
    if (existing) {
        return existing;
    }
    const customer = await stripe.customers.create({ name, email: email ?? undefined, metadata: { tenant_id: tenantId } });
    await writeBilling(tenantId, { stripe_customer_id: customer.id, plan_tier: billing?.plan ?? 'solo' });
    return customer.id;
}

export async function startTenantSubscription(input: { tenantId: string; name: string; email: string | null; plan: AdminPlan; trialDays: number; paid: boolean }) {
    const stripe = adminStripe();
    const customerId = await ensureStripeCustomer(input.tenantId, input.name, input.email);
    const price = await planPriceId(input.plan);
    if (!stripe || !customerId || !price) {
        return { started: false, message: 'Account saved. Stripe test billing was not started because the test key or price is missing.' };
    }
    const subscription = await stripe.subscriptions.create({
        customer: customerId,
        items: [{ price }],
        trial_period_days: input.paid ? undefined : input.trialDays,
        payment_behavior: 'default_incomplete',
        metadata: { tenant_id: input.tenantId },
    });
    await writeBilling(input.tenantId, {
        stripe_customer_id: customerId,
        stripe_subscription_id: subscription.id,
        stripe_price_id: price,
        plan_tier: input.plan,
        subscription_status: subscription.status,
        trial_ends_at: subscription.trial_end ? new Date(subscription.trial_end * 1000).toISOString() : null,
        current_period_end: subscription.items.data[0]?.current_period_end ? new Date(subscription.items.data[0].current_period_end * 1000).toISOString() : null,
        cancel_at_period_end: subscription.cancel_at_period_end,
    });
    return { started: true, message: input.paid ? 'Stripe test subscription started.' : 'Stripe test trial started.' };
}

export async function previewPlanChange(tenantId: string, plan: AdminPlan) {
    const stripe = adminStripe();
    const billing = await loadTenantBilling(tenantId);
    const subscriptionId = typeof billing?.stripe_subscription_id === 'string' ? billing.stripe_subscription_id : null;
    const price = await planPriceId(plan);
    if (!stripe || !subscriptionId || !price) {
        return { amountDueCents: FALLBACK_CENTS[plan], note: 'Preview uses the plan price. No Stripe subscription is on file.' };
    }
    const subscription = await stripe.subscriptions.retrieve(subscriptionId);
    const itemId = subscription.items.data[0]?.id;
    if (!itemId) {
        return { amountDueCents: FALLBACK_CENTS[plan], note: 'The subscription has no price item to preview.' };
    }
    const preview = await stripe.invoices.createPreview({
        subscription: subscriptionId,
        subscription_details: { items: [{ id: itemId, price }] },
    });
    return { amountDueCents: preview.amount_due, note: 'Proration preview from Stripe test mode.' };
}

export async function changeTenantPlan(tenantId: string, plan: AdminPlan) {
    const stripe = adminStripe();
    const billing = await loadTenantBilling(tenantId);
    const subscriptionId = typeof billing?.stripe_subscription_id === 'string' ? billing.stripe_subscription_id : null;
    const price = await planPriceId(plan);
    if (stripe && subscriptionId && price) {
        const subscription = await stripe.subscriptions.retrieve(subscriptionId);
        const itemId = subscription.items.data[0]?.id;
        if (itemId) {
            await stripe.subscriptions.update(subscriptionId, { items: [{ id: itemId, price }], proration_behavior: 'create_prorations' });
        }
    }
    await writeBilling(tenantId, { plan_tier: plan, stripe_price_id: price });
    await recordBillingActivity(tenantId, 'billing.plan_changed', `Plan changed to ${plan}.`, true);
}

export async function extendTenantTrial(tenantId: string, days: number) {
    const stripe = adminStripe();
    const billing = await loadTenantBilling(tenantId);
    const subscriptionId = typeof billing?.stripe_subscription_id === 'string' ? billing.stripe_subscription_id : null;
    const trialEnd = new Date(Date.now() + days * 86400000);
    if (stripe && subscriptionId) {
        await stripe.subscriptions.update(subscriptionId, { trial_end: Math.floor(trialEnd.getTime() / 1000) });
    }
    await writeBilling(tenantId, { trial_ends_at: trialEnd.toISOString(), subscription_status: 'trialing', status: 'trialing' });
    await recordBillingActivity(tenantId, 'billing.trial_extended', `Trial extended by ${days} days.`, true);
}

export async function cancelTenantSubscription(tenantId: string, immediately: boolean, reason: string) {
    const stripe = adminStripe();
    const billing = await loadTenantBilling(tenantId);
    const subscriptionId = typeof billing?.stripe_subscription_id === 'string' ? billing.stripe_subscription_id : null;
    if (stripe && subscriptionId) {
        if (immediately) {
            await stripe.subscriptions.cancel(subscriptionId);
        } else {
            await stripe.subscriptions.update(subscriptionId, { cancel_at_period_end: true });
        }
    }
    await writeBilling(tenantId, immediately ? { subscription_status: 'canceled', cancel_at_period_end: false } : { cancel_at_period_end: true });
    await recordBillingActivity(tenantId, 'billing.subscription_canceled', `Subscription canceled. ${reason}`, true);
}

export async function reactivateTenantSubscription(tenantId: string) {
    const stripe = adminStripe();
    const billing = await loadTenantBilling(tenantId);
    const subscriptionId = typeof billing?.stripe_subscription_id === 'string' ? billing.stripe_subscription_id : null;
    if (stripe && subscriptionId) {
        await stripe.subscriptions.update(subscriptionId, { cancel_at_period_end: false });
    }
    await writeBilling(tenantId, { cancel_at_period_end: false, subscription_status: 'active' });
    await recordBillingActivity(tenantId, 'billing.subscription_reactivated', 'Subscription reactivated.', true);
}

export function stripeBillingReadError(error: unknown): string {
    const message = error instanceof Error ? error.message : '';
    if (message.includes('invoice_read') || message.includes('Invoices Read')) {
        return 'The Stripe test key cannot read invoices. Enable Invoices Read on the restricted key.';
    }
    return 'Stripe test mode could not load billing data.';
}

export async function listTenantInvoices(tenantId: string) {
    const stripe = adminStripe();
    const billing = await loadTenantBilling(tenantId);
    const customerId = typeof billing?.stripe_customer_id === 'string' ? billing.stripe_customer_id : null;
    if (!stripe || !customerId) {
        return { invoices: [], error: null as string | null };
    }
    try {
        const invoices = await stripe.invoices.list({ customer: customerId, limit: 12 });
        return {
            invoices: invoices.data.map((invoice) => ({
                id: invoice.id,
                number: invoice.number,
                status: invoice.status,
                amountDue: invoice.amount_due,
                amountPaid: invoice.amount_paid,
                pdf: invoice.invoice_pdf ?? null,
                created: invoice.created,
            })),
            error: null as string | null,
        };
    } catch (error) {
        return { invoices: [], error: stripeBillingReadError(error) };
    }
}

export async function refundTenantInvoice(tenantId: string, invoiceId: string, amountCents: number | null, reason: string) {
    const stripe = adminStripe();
    if (!stripe) {
        throw new Error('Stripe test key is not configured.');
    }
    const payments = await stripe.invoicePayments.list({ invoice: invoiceId, limit: 10 });
    const paid = payments.data.find((payment) => payment.status === 'paid');
    const paymentIntent = typeof paid?.payment.payment_intent === 'string' ? paid.payment.payment_intent : paid?.payment.payment_intent?.id;
    if (!paymentIntent) {
        throw new Error('That invoice has no payment to refund.');
    }
    await stripe.refunds.create({
        payment_intent: paymentIntent,
        amount: amountCents ?? undefined,
        reason: 'requested_by_customer',
        metadata: { tenant_id: tenantId, staff_reason: reason },
    });
    await recordBillingActivity(tenantId, 'billing.refund_issued', `Refund issued. ${reason}`, true);
}

export async function creditTenant(tenantId: string, amountCents: number, reason: string) {
    const stripe = adminStripe();
    const billing = await loadTenantBilling(tenantId);
    const customerId = typeof billing?.stripe_customer_id === 'string' ? billing.stripe_customer_id : null;
    if (!stripe || !customerId) {
        throw new Error('This account has no Stripe test customer.');
    }
    await stripe.customers.createBalanceTransaction(customerId, {
        amount: -Math.abs(amountCents),
        currency: 'usd',
        description: reason,
    });
    await recordBillingActivity(tenantId, 'billing.credit_issued', `Account credit issued. ${reason}`, true);
}

export async function createSetupIntent(tenantId: string) {
    const stripe = adminStripe();
    const billing = await loadTenantBilling(tenantId);
    const customerId = typeof billing?.stripe_customer_id === 'string' ? billing.stripe_customer_id : null;
    if (!stripe || !customerId) {
        throw new Error('This account has no Stripe test customer.');
    }
    const intent = await stripe.setupIntents.create({ customer: customerId, automatic_payment_methods: { enabled: true } });
    return intent.client_secret;
}

export async function saveDefaultPaymentMethod(tenantId: string, paymentMethodId: string) {
    const stripe = adminStripe();
    const billing = await loadTenantBilling(tenantId);
    const customerId = typeof billing?.stripe_customer_id === 'string' ? billing.stripe_customer_id : null;
    if (!stripe || !customerId) {
        throw new Error('This account has no Stripe test customer.');
    }
    const method = await stripe.paymentMethods.retrieve(paymentMethodId);
    await stripe.customers.update(customerId, { invoice_settings: { default_payment_method: paymentMethodId } });
    const service = createServiceRoleClient();
    await service
        .from('tenant_billing')
        .update({
            default_payment_method_brand: method.card?.brand ?? null,
            default_payment_method_last4: method.card?.last4 ?? null,
            updated_at: new Date().toISOString(),
        })
        .eq('tenant_id', tenantId);
    await recordBillingActivity(tenantId, 'billing.payment_method_saved', 'Default payment method updated.', true);
}

export async function removePaymentMethod(tenantId: string) {
    const stripe = adminStripe();
    const billing = await loadTenantBilling(tenantId);
    const customerId = typeof billing?.stripe_customer_id === 'string' ? billing.stripe_customer_id : null;
    if (stripe && customerId) {
        const customer = await stripe.customers.retrieve(customerId);
        const methodId = !customer.deleted ? customer.invoice_settings.default_payment_method : null;
        if (typeof methodId === 'string') {
            await stripe.paymentMethods.detach(methodId);
        }
    }
    const service = createServiceRoleClient();
    await service.from('tenant_billing').update({ default_payment_method_brand: null, default_payment_method_last4: null }).eq('tenant_id', tenantId);
    await recordBillingActivity(tenantId, 'billing.payment_method_removed', 'Default payment method removed.', true);
}
