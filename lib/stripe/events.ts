import type Stripe from 'stripe';
import { billingTransitionNotifications, type NotificationDraft } from '@/lib/notifications/billing-copy';
import type { BillingStripeClient } from '@/lib/stripe/client';
import { BillingConfigError } from '@/lib/stripe/errors';
import { PLAN_PRICE_ENV } from '@/lib/stripe/server';
import type { TenantBillingRow, TenantBillingStore, TenantBillingUpdate } from '@/lib/stripe/store';

const SUBSCRIPTION_STATUSES = new Set(['trialing', 'active', 'past_due', 'canceled', 'unpaid', 'incomplete', 'incomplete_expired', 'paused']);

const TENANT_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type IdRef = string | { id: string } | null | undefined;

export type NotificationWriter = {
    insert(draft: NotificationDraft): Promise<void>;
};

export type BillingEventDeps = {
    stripe: Pick<BillingStripeClient, 'subscriptions' | 'invoices' | 'charges' | 'invoicePayments'>;
    store: TenantBillingStore;
    getNotifications?: () => NotificationWriter;
};

export function tenantIdFromMetadata(value: string | null | undefined): string | null {
    const trimmed = value?.trim() ?? '';
    return TENANT_UUID.test(trimmed) ? trimmed : null;
}

function idOf(value: IdRef): string | null {
    if (!value) {
        return null;
    }
    return typeof value === 'string' ? value : value.id;
}

function unixToIso(value: number | null | undefined): string | null {
    if (typeof value !== 'number') {
        return null;
    }
    return new Date(value * 1000).toISOString();
}

function configuredPriceIds(): string[] {
    return Object.values(PLAN_PRICE_ENV)
        .map((envName) => process.env[envName]?.trim() ?? '')
        .filter((priceId) => priceId.length > 0);
}

function priceIdFromSubscription(subscription: Stripe.Subscription): string | null {
    const priceIds = subscription.items?.data?.map((item) => item.price?.id).filter((priceId): priceId is string => Boolean(priceId)) ?? [];
    const configured = configuredPriceIds();
    return priceIds.find((priceId) => configured.includes(priceId)) ?? priceIds[0] ?? null;
}

function periodEndFromSubscription(subscription: Stripe.Subscription): string | null {
    const ends = subscription.items?.data?.map((item) => item.current_period_end).filter((value): value is number => typeof value === 'number') ?? [];
    if (ends.length === 0) {
        return null;
    }
    return unixToIso(Math.max(...ends));
}

function subscriptionStatus(status: string): string {
    if (!SUBSCRIPTION_STATUSES.has(status)) {
        throw new BillingConfigError(`Unexpected Stripe subscription status: ${status}.`);
    }
    return status;
}

/**
 * Customer and subscription ids on the Stripe object come first.
 * metadata.tenant_id is only used when neither id is already stored.
 */
export async function resolveBillingTenant(
    store: TenantBillingStore,
    hints: { customerId?: string | null; subscriptionId?: string | null; metadataTenantId?: string | null },
): Promise<TenantBillingRow | null> {
    if (hints.customerId) {
        const byCustomer = await store.findByCustomerId(hints.customerId);
        if (byCustomer) {
            return byCustomer;
        }
    }
    if (hints.subscriptionId) {
        const bySubscription = await store.findBySubscriptionId(hints.subscriptionId);
        if (bySubscription) {
            return bySubscription;
        }
    }
    const metadataTenantId = tenantIdFromMetadata(hints.metadataTenantId);
    if (metadataTenantId) {
        return store.findById(metadataTenantId);
    }
    return null;
}

async function syncSubscription(store: TenantBillingStore, subscription: Stripe.Subscription, fallbackTenantId?: string | null, getNotifications?: () => NotificationWriter): Promise<void> {
    const customerId = idOf(subscription.customer);
    const tenant = await resolveBillingTenant(store, {
        customerId,
        subscriptionId: subscription.id,
        metadataTenantId: tenantIdFromMetadata(subscription.metadata?.tenant_id) ?? fallbackTenantId,
    });
    if (!tenant) {
        throw new BillingConfigError('No tenant matches this Stripe subscription.');
    }

    const patch: TenantBillingUpdate = {
        stripe_subscription_id: subscription.id,
        subscription_status: subscriptionStatus(subscription.status),
        trial_ends_at: unixToIso(subscription.trial_end),
        cancel_at_period_end: subscription.cancel_at_period_end === true,
    };
    if (customerId) {
        patch.stripe_customer_id = customerId;
    }
    const priceId = priceIdFromSubscription(subscription);
    if (priceId) {
        patch.stripe_price_id = priceId;
    }
    const periodEnd = periodEndFromSubscription(subscription);
    if (periodEnd) {
        patch.current_period_end = periodEnd;
    }

    const drafts = billingTransitionNotifications({
        tenantId: tenant.id,
        subscriptionId: subscription.id,
        previous: {
            status: tenant.subscription_status,
            priceId: tenant.stripe_price_id,
            trialEndsAt: tenant.trial_ends_at,
            subscriptionId: tenant.stripe_subscription_id,
        },
        next: {
            status: patch.subscription_status ?? tenant.subscription_status,
            priceId: patch.stripe_price_id ?? tenant.stripe_price_id,
            trialEndsAt: patch.trial_ends_at === undefined ? tenant.trial_ends_at : patch.trial_ends_at,
            subscriptionId: patch.stripe_subscription_id ?? tenant.stripe_subscription_id,
        },
    });
    if (drafts.length > 0) {
        const writer = getNotifications?.();
        if (writer) {
            for (const draft of drafts) {
                await writer.insert(draft);
            }
        }
    }
    await store.update(tenant.id, patch);
}

function subscriptionIdFromInvoice(invoice: Stripe.Invoice): string | null {
    const parent = invoice.parent;
    if (!parent || parent.type !== 'subscription_details') {
        return null;
    }
    return idOf(parent.subscription_details?.subscription ?? null);
}

async function subscriptionIdsForPaymentIntent(stripe: BillingEventDeps['stripe'], paymentIntentId: string): Promise<string[]> {
    const subscriptionIds = new Set<string>();
    let startingAfter: string | undefined;

    for (;;) {
        const page = await stripe.invoicePayments.list({
            payment: { type: 'payment_intent', payment_intent: paymentIntentId },
            status: 'paid',
            limit: 100,
            ...(startingAfter ? { starting_after: startingAfter } : {}),
        });
        for (const payment of page.data) {
            const invoiceId = idOf(payment.invoice);
            if (!invoiceId) {
                continue;
            }
            const invoice = await stripe.invoices.retrieve(invoiceId);
            const subscriptionId = subscriptionIdFromInvoice(invoice);
            if (subscriptionId) {
                subscriptionIds.add(subscriptionId);
            }
        }
        if (!page.has_more || page.data.length === 0) {
            break;
        }
        const last = page.data[page.data.length - 1];
        if (!last?.id || last.id === startingAfter) {
            break;
        }
        startingAfter = last.id;
    }

    return Array.from(subscriptionIds);
}

async function paymentIntentIdForRiskEvent(event: Stripe.Event, stripe: BillingEventDeps['stripe']): Promise<string | null> {
    if (event.type === 'charge.refunded') {
        return idOf(event.data.object.payment_intent);
    }
    if (event.type === 'charge.dispute.created') {
        const direct = idOf(event.data.object.payment_intent);
        if (direct) {
            return direct;
        }
        const chargeId = idOf(event.data.object.charge);
        if (!chargeId) {
            return null;
        }
        const charge = await stripe.charges.retrieve(chargeId);
        return idOf(charge.payment_intent);
    }
    if (event.type === 'radar.early_fraud_warning.created') {
        const direct = idOf(event.data.object.payment_intent);
        if (direct) {
            return direct;
        }
        const chargeId = idOf(event.data.object.charge);
        if (!chargeId) {
            return null;
        }
        const charge = await stripe.charges.retrieve(chargeId);
        return idOf(charge.payment_intent);
    }
    return null;
}

async function syncRiskEvent(event: Stripe.Event, deps: BillingEventDeps): Promise<void> {
    const paymentIntentId = await paymentIntentIdForRiskEvent(event, deps.stripe);
    if (!paymentIntentId) {
        return;
    }
    const subscriptionIds = await subscriptionIdsForPaymentIntent(deps.stripe, paymentIntentId);
    if (subscriptionIds.length === 0) {
        return;
    }
    for (const subscriptionId of subscriptionIds) {
        const subscription = await deps.stripe.subscriptions.retrieve(subscriptionId);
        await syncSubscription(deps.store, subscription, null, deps.getNotifications);
    }
}

async function fulfillCheckoutSession(session: Stripe.Checkout.Session, deps: BillingEventDeps, eventId: string): Promise<void> {
    if (session.mode && session.mode !== 'subscription') {
        return;
    }
    // Delayed payment methods fire checkout.session.completed while still unpaid.
    if (session.payment_status === 'unpaid') {
        return;
    }

    const fallbackTenantId = tenantIdFromMetadata(session.metadata?.tenant_id) ?? tenantIdFromMetadata(session.client_reference_id);
    const subscriptionId = idOf(session.subscription);
    if (subscriptionId) {
        const subscription = await deps.stripe.subscriptions.retrieve(subscriptionId);
        try {
            await syncSubscription(deps.store, subscription, fallbackTenantId, deps.getNotifications);
        } catch (error) {
            if (error instanceof BillingConfigError && error.message === 'No tenant matches this Stripe subscription.') {
                console.error(`Stripe event ${eventId} (checkout session) did not match a tenant.`);
            }
            throw error;
        }
        return;
    }

    const customerId = idOf(session.customer);
    const tenant = await resolveBillingTenant(deps.store, {
        customerId,
        metadataTenantId: fallbackTenantId,
    });
    if (!tenant) {
        console.error(`Stripe event ${eventId} (checkout session) did not match a tenant.`);
        throw new BillingConfigError('No tenant matches this Stripe Checkout session.');
    }
    if (!customerId || tenant.stripe_customer_id === customerId) {
        return;
    }
    if (tenant.stripe_customer_id) {
        return;
    }
    await deps.store.update(tenant.id, { stripe_customer_id: customerId });
}

/**
 * Applies one verified Stripe event to tenant billing columns.
 * Lifecycle events refresh the subscription from Stripe's object graph.
 * Risk events walk PaymentIntent -> paid InvoicePayments -> Invoice -> Subscription.
 */
export async function applyStripeBillingEvent(event: Stripe.Event, deps: BillingEventDeps): Promise<void> {
    switch (event.type) {
        case 'checkout.session.completed':
        case 'checkout.session.async_payment_succeeded':
            await fulfillCheckoutSession(event.data.object, deps, event.id);
            return;
        case 'customer.subscription.created':
        case 'customer.subscription.updated':
        case 'customer.subscription.deleted':
            await syncSubscription(deps.store, event.data.object, null, deps.getNotifications);
            return;
        case 'invoice.paid':
        case 'invoice.payment_failed': {
            const subscriptionId = subscriptionIdFromInvoice(event.data.object);
            if (!subscriptionId) {
                return;
            }
            const subscription = await deps.stripe.subscriptions.retrieve(subscriptionId);
            await syncSubscription(deps.store, subscription, tenantIdFromMetadata(event.data.object.parent?.subscription_details?.metadata?.tenant_id), deps.getNotifications);
            return;
        }
        case 'customer.updated': {
            const customer = event.data.object;
            const tenant = await resolveBillingTenant(deps.store, {
                customerId: customer.id,
                metadataTenantId: tenantIdFromMetadata(customer.metadata?.tenant_id),
            });
            if (!tenant) {
                return;
            }
            if (tenant.stripe_customer_id && tenant.stripe_customer_id !== customer.id) {
                return;
            }
            const address = customer.address
                ? [customer.address.line1, customer.address.city, customer.address.state, customer.address.postal_code].filter(Boolean).join(', ')
                : null;
            await deps.store.update(tenant.id, {
                stripe_customer_id: customer.id,
                billing_email: customer.email,
                billing_company: customer.name,
                billing_address: address,
                tax_id: customer.metadata?.tax_id ?? tenant.tax_id ?? null,
            });
            return;
        }
        case 'payment_method.attached':
        case 'payment_method.detached': {
            const method = event.data.object;
            const customerId = typeof method.customer === 'string' ? method.customer : method.customer?.id ?? null;
            const tenant = await resolveBillingTenant(deps.store, { customerId });
            if (!tenant) {
                return;
            }
            if (event.type === 'payment_method.detached') {
                if (tenant.default_payment_method_last4 && method.card?.last4 === tenant.default_payment_method_last4) {
                    await deps.store.update(tenant.id, {
                        default_payment_method_brand: null,
                        default_payment_method_last4: null,
                        default_payment_method_exp_month: null,
                        default_payment_method_exp_year: null,
                    });
                }
                return;
            }
            await deps.store.update(tenant.id, {
                default_payment_method_brand: method.card?.brand ?? (method.us_bank_account ? 'ach' : method.type),
                default_payment_method_last4: method.card?.last4 ?? method.us_bank_account?.last4 ?? null,
                default_payment_method_exp_month: method.card?.exp_month ?? null,
                default_payment_method_exp_year: method.card?.exp_year ?? null,
            });
            return;
        }
        case 'charge.dispute.created':
        case 'charge.refunded':
        case 'radar.early_fraud_warning.created':
            await syncRiskEvent(event, deps);
            return;
        default:
            return;
    }
}
