import type Stripe from 'stripe';
import { canSeePaymentDetails } from '@/lib/account/settings';
import { logActivity } from '@/lib/activity/log';
import type { AppRole } from '@/lib/auth/access';
import { isSubscriptionPlanTier, planByTier, planTierFromPriceId, type SubscriptionPlanTier } from '@/lib/billing/subscription';
import type { BillingStripeClient } from '@/lib/stripe/client';
import { BillingHttpError } from '@/lib/stripe/errors';
import { billingFailureResponse, billingAuthError, type BillingActor } from '@/lib/stripe/handlers';
import { PLAN_PRICE_ENV, isPlanTier, priceIdForPlan, readStripePublishableKey, yearlyPriceIdForPlan, yearlyPricesExist } from '@/lib/stripe/server';
import type { TenantBillingRow, TenantBillingStore } from '@/lib/stripe/store';
import { createServiceRoleClient } from '@/lib/supabase/service-role';

export const PLAN_LIMITS: Record<SubscriptionPlanTier, { trucks: number | null; drivers: number | null }> = {
    solo: { trucks: 1, drivers: 1 },
    fleet: { trucks: 10, drivers: 10 },
    enterprise: { trucks: null, drivers: null },
};

const PLAN_AMOUNT_CENTS: Record<SubscriptionPlanTier, number> = {
    solo: 999,
    fleet: 3999,
    enterprise: 9900,
};

function trialStillOpen(row: { subscription_status?: string | null; trial_ends_at?: string | null }): boolean {
    if (!row.trial_ends_at) {
        return row.subscription_status === 'trialing';
    }
    const ends = new Date(row.trial_ends_at).getTime();
    return Number.isFinite(ends) && ends > Date.now();
}

async function paymentMethodForCharge(stripe: BillingStripeClient, customerId: string, subscriptionId: string | null): Promise<string> {
    const existing = await defaultPaymentMethodId(stripe, customerId, subscriptionId);
    if (existing) {
        return existing;
    }
    if (stripe.paymentMethods?.list) {
        const listed = await stripe.paymentMethods.list({ customer: customerId, limit: 1 });
        const first = listed.data[0]?.id;
        if (first) {
            return first;
        }
    }
    throw new BillingHttpError(400, 'Add a payment method before starting this plan.');
}

export type PaymentMethodSummary = {
    id: string;
    brand: string;
    last4: string;
    expMonth: number | null;
    expYear: number | null;
    isDefault: boolean;
    kind: 'card' | 'bank';
};

export type InvoiceSummary = {
    id: string;
    number: string | null;
    date: string | null;
    amountCents: number;
    status: string;
    currency: string;
};

export type BillingDetails = {
    company: string;
    email: string;
    address: string;
    taxId: string;
};

export type UsageSnapshot = {
    trucks: number;
    drivers: number;
    truckLimit: number | null;
    driverLimit: number | null;
};

function requireBillingActor(actor: BillingActor): asserts actor is BillingActor & { user: { id: string; email: string }; tenant: { id: string; name: string }; role: AppRole } {
    const error = billingAuthError(actor);
    if (error || !actor.user || !actor.tenant || !actor.role) {
        throw error ?? new BillingHttpError(401, 'Authentication required.');
    }
}

async function ensureCustomer(input: {
    actor: BillingActor & { user: { id: string; email: string }; tenant: { id: string; name: string } };
    stripe: BillingStripeClient;
    store: TenantBillingStore;
}): Promise<{ customerId: string; row: TenantBillingRow }> {
    const existing = await input.store.findById(input.actor.tenant.id);
    if (!existing) {
        throw new BillingHttpError(400, 'Tenant not found.');
    }
    if (existing.stripe_customer_id) {
        return { customerId: existing.stripe_customer_id, row: existing };
    }
    const params: Stripe.CustomerCreateParams = {
        name: input.actor.tenant.name,
        metadata: { tenant_id: input.actor.tenant.id },
    };
    if (input.actor.user.email.includes('@')) {
        params.email = input.actor.user.email;
    }
    const customer = await input.stripe.customers.create(params, {
        idempotencyKey: `tevu_tenant_customer_${input.actor.tenant.id}`,
    });
    await input.store.update(input.actor.tenant.id, { stripe_customer_id: customer.id, billing_company: input.actor.tenant.name, billing_email: params.email ?? null });
    const row = (await input.store.findById(input.actor.tenant.id)) ?? existing;
    return { customerId: customer.id, row };
}

function priceMap() {
    return {
        solo: process.env[PLAN_PRICE_ENV.solo] ?? null,
        fleet: process.env[PLAN_PRICE_ENV.fleet] ?? null,
        enterprise: process.env[PLAN_PRICE_ENV.enterprise] ?? null,
    };
}

function summarizePaymentMethod(method: Stripe.PaymentMethod, defaultId: string | null): PaymentMethodSummary | null {
    if (method.card) {
        return {
            id: method.id,
            brand: method.card.brand,
            last4: method.card.last4,
            expMonth: method.card.exp_month,
            expYear: method.card.exp_year,
            isDefault: method.id === defaultId,
            kind: 'card',
        };
    }
    if (method.us_bank_account) {
        return {
            id: method.id,
            brand: 'ach',
            last4: method.us_bank_account.last4 ?? '',
            expMonth: null,
            expYear: null,
            isDefault: method.id === defaultId,
            kind: 'bank',
        };
    }
    return null;
}

async function defaultPaymentMethodId(stripe: BillingStripeClient, customerId: string, subscriptionId: string | null): Promise<string | null> {
    if (subscriptionId && stripe.subscriptions.retrieve) {
        const subscription = await stripe.subscriptions.retrieve(subscriptionId);
        const fromSub = subscription.default_payment_method;
        if (typeof fromSub === 'string') {
            return fromSub;
        }
        if (fromSub && typeof fromSub === 'object' && 'id' in fromSub) {
            return fromSub.id;
        }
    }
    if (stripe.customers.retrieve) {
        const customer = await stripe.customers.retrieve(customerId);
        if (!('deleted' in customer && customer.deleted)) {
            const invoiceDefault = customer.invoice_settings?.default_payment_method;
            if (typeof invoiceDefault === 'string') {
                return invoiceDefault;
            }
            if (invoiceDefault && typeof invoiceDefault === 'object' && 'id' in invoiceDefault) {
                return invoiceDefault.id;
            }
        }
    }
    return null;
}

async function persistDefaultMethod(store: TenantBillingStore, tenantId: string, method: Stripe.PaymentMethod | null) {
    if (!method) {
        await store.update(tenantId, {
            default_payment_method_brand: null,
            default_payment_method_last4: null,
            default_payment_method_exp_month: null,
            default_payment_method_exp_year: null,
        });
        return;
    }
    await store.update(tenantId, {
        default_payment_method_brand: method.card?.brand ?? (method.us_bank_account ? 'ach' : method.type),
        default_payment_method_last4: method.card?.last4 ?? method.us_bank_account?.last4 ?? null,
        default_payment_method_exp_month: method.card?.exp_month ?? null,
        default_payment_method_exp_year: method.card?.exp_year ?? null,
    });
}

export async function loadUsage(tenantId: string, plan: SubscriptionPlanTier | null): Promise<UsageSnapshot> {
    const limits = plan ? PLAN_LIMITS[plan] : PLAN_LIMITS.solo;
    try {
        const supabase = createServiceRoleClient();
        const trucks = await supabase.from('equipment_units').select('id', { count: 'exact', head: true }).eq('tenant_id', tenantId);
        const drivers = await supabase.from('tenant_memberships').select('user_id', { count: 'exact', head: true }).eq('tenant_id', tenantId).eq('role', 'driver').eq('status', 'active');
        return {
            trucks: trucks.count ?? 0,
            drivers: drivers.count ?? 0,
            truckLimit: limits.trucks,
            driverLimit: limits.drivers,
        };
    } catch {
        return { trucks: 0, drivers: 0, truckLimit: limits.trucks, driverLimit: limits.drivers };
    }
}

export async function getBillingOverview(actor: BillingActor, stripe: BillingStripeClient, store: TenantBillingStore) {
    requireBillingActor(actor);
    const row = (await store.findById(actor.tenant.id)) ?? {
        id: actor.tenant.id,
        stripe_customer_id: null,
        stripe_subscription_id: null,
        stripe_price_id: null,
        subscription_status: null,
        trial_ends_at: null,
        current_period_end: null,
        cancel_at_period_end: false,
    };
    const plan = (isSubscriptionPlanTier(row.plan_tier) ? row.plan_tier : null) ?? planTierFromPriceId(row.stripe_price_id, priceMap());
    const usage = await loadUsage(actor.tenant.id, plan);
    let methods: PaymentMethodSummary[] = [];
    let invoices: InvoiceSummary[] = [];
    let details: BillingDetails = {
        company: row.billing_company ?? actor.tenant.name,
        email: row.billing_email ?? actor.user.email,
        address: row.billing_address ?? '',
        taxId: row.tax_id ?? '',
    };

    if (row.stripe_customer_id && stripe.paymentMethods?.list) {
        const defaultId = await defaultPaymentMethodId(stripe, row.stripe_customer_id, row.stripe_subscription_id);
        const listed = await stripe.paymentMethods.list({ customer: row.stripe_customer_id, limit: 20 });
        methods = listed.data.map((method) => summarizePaymentMethod(method, defaultId)).filter((item): item is PaymentMethodSummary => item !== null);
        if (stripe.customers.retrieve) {
            const customer = await stripe.customers.retrieve(row.stripe_customer_id);
            if (!('deleted' in customer && customer.deleted)) {
                details = {
                    company: customer.name ?? details.company,
                    email: customer.email ?? details.email,
                    address: formatAddress(customer.address) || details.address,
                    taxId: customer.metadata?.tax_id ?? details.taxId,
                };
            }
        }
    }

    if (row.stripe_customer_id && stripe.invoices.list) {
        const listed = await stripe.invoices.list({ customer: row.stripe_customer_id, limit: 24 });
        invoices = listed.data.map((invoice) => ({
            id: invoice.id,
            number: invoice.number,
            date: invoice.created ? new Date(invoice.created * 1000).toISOString() : null,
            amountCents: invoice.amount_paid || invoice.amount_due || 0,
            status: invoice.status ?? 'open',
            currency: invoice.currency,
        }));
    }

    return {
        publishableKey: safePublishableKey(),
        yearlyEnabled: yearlyPricesExist(),
        plan,
        status: row.subscription_status,
        trialEndsAt: row.trial_ends_at,
        currentPeriodEnd: row.current_period_end,
        cancelAtPeriodEnd: row.cancel_at_period_end,
        hasCustomer: Boolean(row.stripe_customer_id),
        usage,
        methods,
        invoices,
        details,
        defaultMethod: methods.find((method) => method.isDefault) ?? methods[0] ?? null,
    };
}

function safePublishableKey(): string | null {
    try {
        return readStripePublishableKey();
    } catch {
        return null;
    }
}

function formatAddress(address: Stripe.Address | null | undefined): string {
    if (!address) {
        return '';
    }
    return [address.line1, address.line2, address.city, address.state, address.postal_code].filter(Boolean).join(', ');
}

export async function createSetupIntent(actor: BillingActor, stripe: BillingStripeClient, store: TenantBillingStore) {
    requireBillingActor(actor);
    if (!stripe.setupIntents?.create) {
        throw new BillingHttpError(500, 'Billing is not available.');
    }
    const { customerId } = await ensureCustomer({ actor, stripe, store });
    const intent = await stripe.setupIntents.create({
        customer: customerId,
        usage: 'off_session',
        automatic_payment_methods: { enabled: true },
        metadata: { tenant_id: actor.tenant.id },
    });
    if (!intent.client_secret) {
        throw new BillingHttpError(502, 'Could not start payment method setup.');
    }
    return { clientSecret: intent.client_secret, publishableKey: readStripePublishableKey() };
}

export async function savePaymentMethod(
    actor: BillingActor,
    stripe: BillingStripeClient,
    store: TenantBillingStore,
    input: { paymentMethodId: string; setDefault: boolean },
) {
    requireBillingActor(actor);
    if (!stripe.paymentMethods?.retrieve) {
        throw new BillingHttpError(500, 'Billing is not available.');
    }
    const { customerId, row } = await ensureCustomer({ actor, stripe, store });
    const method = await stripe.paymentMethods.retrieve(input.paymentMethodId);
    const owner = typeof method.customer === 'string' ? method.customer : method.customer?.id;
    if (owner && owner !== customerId) {
        throw new BillingHttpError(403, 'That payment method does not belong to this company.');
    }
    if (!owner && stripe.paymentMethods.attach) {
        await stripe.paymentMethods.attach(method.id, { customer: customerId });
    }
    if (input.setDefault) {
        await setDefaultPaymentMethod(actor, stripe, store, method.id);
    } else if (!row.default_payment_method_last4) {
        await setDefaultPaymentMethod(actor, stripe, store, method.id);
    }
    await logActivity({
        tenantId: actor.tenant.id,
        actorId: actor.user.id,
        actorRole: actor.role,
        action: 'payment_method.added',
        summary: 'Added a payment method',
    });
    return { ok: true };
}

export async function setDefaultPaymentMethod(actor: BillingActor, stripe: BillingStripeClient, store: TenantBillingStore, paymentMethodId: string) {
    requireBillingActor(actor);
    const { customerId, row } = await ensureCustomer({ actor, stripe, store });
    if (!stripe.paymentMethods?.retrieve || !stripe.customers.update) {
        throw new BillingHttpError(500, 'Billing is not available.');
    }
    const method = await stripe.paymentMethods.retrieve(paymentMethodId);
    const owner = typeof method.customer === 'string' ? method.customer : method.customer?.id;
    if (owner !== customerId) {
        throw new BillingHttpError(403, 'That payment method does not belong to this company.');
    }
    await stripe.customers.update(customerId, { invoice_settings: { default_payment_method: paymentMethodId } });
    if (row.stripe_subscription_id && stripe.subscriptions.update) {
        await stripe.subscriptions.update(row.stripe_subscription_id, { default_payment_method: paymentMethodId });
    }
    await persistDefaultMethod(store, actor.tenant.id, method);
    await logActivity({
        tenantId: actor.tenant.id,
        actorId: actor.user.id,
        actorRole: actor.role,
        action: 'payment_method.default',
        summary: 'Changed the default payment method',
    });
    return { ok: true };
}

export async function removePaymentMethod(actor: BillingActor, stripe: BillingStripeClient, store: TenantBillingStore, paymentMethodId: string) {
    requireBillingActor(actor);
    const { customerId, row } = await ensureCustomer({ actor, stripe, store });
    if (!stripe.paymentMethods?.list || !stripe.paymentMethods.detach || !stripe.paymentMethods.retrieve) {
        throw new BillingHttpError(500, 'Billing is not available.');
    }
    const listed = await stripe.paymentMethods.list({ customer: customerId, limit: 20 });
    const method = await stripe.paymentMethods.retrieve(paymentMethodId);
    const owner = typeof method.customer === 'string' ? method.customer : method.customer?.id;
    if (owner !== customerId) {
        throw new BillingHttpError(403, 'That payment method does not belong to this company.');
    }
    const defaultId = await defaultPaymentMethodId(stripe, customerId, row.stripe_subscription_id);
    const active = row.subscription_status === 'active' || row.subscription_status === 'trialing' || row.subscription_status === 'past_due';
    if (listed.data.length <= 1 && active) {
        throw new BillingHttpError(400, 'Keep at least one payment method on an active subscription.');
    }
    if (paymentMethodId === defaultId && listed.data.length > 1) {
        throw new BillingHttpError(400, 'Choose another default payment method before removing this one.');
    }
    await stripe.paymentMethods.detach(paymentMethodId);
    if (paymentMethodId === defaultId) {
        await persistDefaultMethod(store, actor.tenant.id, null);
    }
    await logActivity({
        tenantId: actor.tenant.id,
        actorId: actor.user.id,
        actorRole: actor.role,
        action: 'payment_method.removed',
        summary: 'Removed a payment method',
    });
    return { ok: true };
}

export async function saveBillingDetails(actor: BillingActor, stripe: BillingStripeClient, store: TenantBillingStore, details: BillingDetails) {
    requireBillingActor(actor);
    const { customerId } = await ensureCustomer({ actor, stripe, store });
    if (!stripe.customers.update) {
        throw new BillingHttpError(500, 'Billing is not available.');
    }
    const parsed = parseAddress(details.address);
    await stripe.customers.update(customerId, {
        name: details.company.trim() || actor.tenant.name,
        email: details.email.trim() || undefined,
        address: parsed,
        metadata: { tenant_id: actor.tenant.id, tax_id: details.taxId.trim() },
    });
    await store.update(actor.tenant.id, {
        billing_company: details.company.trim(),
        billing_email: details.email.trim(),
        billing_address: details.address.trim(),
        billing_address_line1: parsed.line1 ?? null,
        billing_address_city: parsed.city ?? null,
        billing_address_state: parsed.state ?? null,
        billing_address_postal: parsed.postal_code ?? null,
        billing_address_country: parsed.country ?? null,
        tax_id: details.taxId.trim() || null,
    });
    await logActivity({
        tenantId: actor.tenant.id,
        actorId: actor.user.id,
        actorRole: actor.role,
        action: 'billing_details.saved',
        summary: 'Saved billing details',
    });
    return { ok: true };
}

function parseAddress(value: string): Stripe.AddressParam {
    const parts = value
        .split(',')
        .map((part) => part.trim())
        .filter(Boolean);
    if (parts.length === 0) {
        return { country: 'US' };
    }
    const line1 = parts[0] ?? '';
    const city = parts[1] ?? '';
    const stateZip = parts[2] ?? '';
    const match = /^([A-Za-z]{2})\s+(\d{5}(?:-\d{4})?)$/.exec(stateZip);
    return {
        line1,
        city: city || undefined,
        state: match?.[1] ?? (stateZip || undefined),
        postal_code: match?.[2],
        country: 'US',
    };
}

export async function previewPlanChange(actor: BillingActor, stripe: BillingStripeClient, store: TenantBillingStore, planTier: string) {
    requireBillingActor(actor);
    if (!isPlanTier(planTier)) {
        throw new BillingHttpError(400, 'planTier must be solo, fleet, or enterprise.');
    }
    const { customerId, row } = await ensureCustomer({ actor, stripe, store });
    const priceId = priceIdForPlan(planTier);
    if (!row.stripe_subscription_id) {
        const plan = planByTier(planTier);
        if (trialStillOpen(row)) {
            return {
                fromPlan: row.plan_tier ?? null,
                toPlan: planTier,
                amountDueCents: 0,
                lines: [{ description: `${plan.name} continues the current trial`, amountCents: 0 }],
                nextChargeLabel: plan.monthlyLabel,
            };
        }
        const amountDueCents = PLAN_AMOUNT_CENTS[planTier];
        return {
            fromPlan: row.plan_tier ?? null,
            toPlan: planTier,
            amountDueCents,
            lines: [{ description: `${plan.name} monthly`, amountCents: amountDueCents }],
            nextChargeLabel: plan.monthlyLabel,
        };
    }
    if (!stripe.subscriptions.retrieve || !stripe.invoices.createPreview) {
        throw new BillingHttpError(500, 'Billing is not available.');
    }
    const subscription = await stripe.subscriptions.retrieve(row.stripe_subscription_id);
    const itemId = subscription.items.data[0]?.id;
    if (!itemId) {
        throw new BillingHttpError(400, 'This subscription cannot change plans yet.');
    }
    const preview = await stripe.invoices.createPreview({
        customer: customerId,
        subscription: subscription.id,
        subscription_details: {
            items: [{ id: itemId, price: priceId }],
            proration_behavior: 'create_prorations',
        },
    });
    const lines = (preview.lines?.data ?? []).map((line) => ({
        description: line.description ?? 'Plan change',
        amountCents: line.amount,
    }));
    return {
        fromPlan: planTierFromPriceId(row.stripe_price_id, priceMap()),
        toPlan: planTier,
        amountDueCents: preview.amount_due ?? 0,
        lines,
        nextChargeLabel: planByTier(planTier).monthlyLabel,
    };
}

export async function changePlan(actor: BillingActor, stripe: BillingStripeClient, store: TenantBillingStore, planTier: string) {
    requireBillingActor(actor);
    if (!isPlanTier(planTier)) {
        throw new BillingHttpError(400, 'planTier must be solo, fleet, or enterprise.');
    }
    const { customerId, row } = await ensureCustomer({ actor, stripe, store });
    const priceId = priceIdForPlan(planTier);
    if (!row.stripe_subscription_id && trialStillOpen(row)) {
        await store.update(actor.tenant.id, {
            plan_tier: planTier,
            subscription_status: row.subscription_status ?? 'trialing',
            trial_ends_at: row.trial_ends_at,
        });
        try {
            const supabase = createServiceRoleClient();
            await supabase.from('tenants').update({ plan_tier: planTier }).eq('id', actor.tenant.id);
        } catch {
            // Plan display still comes from tenant_billing.
        }
        await logActivity({
            tenantId: actor.tenant.id,
            actorId: actor.user.id,
            actorRole: actor.role,
            action: 'subscription.plan_changed',
            summary: `Changed trial plan to ${planByTier(planTier).name}`,
        });
        return { ok: true, status: row.subscription_status ?? 'trialing' };
    }
    if (!row.stripe_subscription_id || row.subscription_status === 'canceled' || row.subscription_status === 'incomplete_expired') {
        if (!stripe.subscriptions.create) {
            throw new BillingHttpError(500, 'Billing is not available.');
        }
        const paymentMethodId = await paymentMethodForCharge(stripe, customerId, row.stripe_subscription_id);
        const created = await stripe.subscriptions.create({
            customer: customerId,
            items: [{ price: priceId }],
            default_payment_method: paymentMethodId,
            payment_behavior: 'error_if_incomplete',
            payment_settings: { save_default_payment_method: 'on_subscription' },
            metadata: { tenant_id: actor.tenant.id, plan_tier: planTier },
        });
        await store.update(actor.tenant.id, {
            stripe_subscription_id: created.id,
            stripe_price_id: priceId,
            subscription_status: created.status,
            trial_ends_at: created.trial_end ? new Date(created.trial_end * 1000).toISOString() : null,
            cancel_at_period_end: created.cancel_at_period_end === true,
            plan_tier: planTier,
        });
        await logActivity({
            tenantId: actor.tenant.id,
            actorId: actor.user.id,
            actorRole: actor.role,
            action: 'subscription.started',
            summary: `Started the ${planByTier(planTier).name} plan`,
        });
        return { ok: true, status: created.status };
    }
    if (!stripe.subscriptions.retrieve || !stripe.subscriptions.update) {
        throw new BillingHttpError(500, 'Billing is not available.');
    }
    const subscription = await stripe.subscriptions.retrieve(row.stripe_subscription_id);
    const itemId = subscription.items.data[0]?.id;
    if (!itemId) {
        throw new BillingHttpError(400, 'This subscription cannot change plans yet.');
    }
    const updated = await stripe.subscriptions.update(subscription.id, {
        items: [{ id: itemId, price: priceId }],
        proration_behavior: 'create_prorations',
        metadata: { tenant_id: actor.tenant.id, plan_tier: planTier },
    });
    await store.update(actor.tenant.id, {
        stripe_price_id: priceId,
        subscription_status: updated.status,
        cancel_at_period_end: updated.cancel_at_period_end === true,
        plan_tier: planTier,
    });
    try {
        const supabase = createServiceRoleClient();
        await supabase.from('tenants').update({ plan_tier: planTier }).eq('id', actor.tenant.id);
    } catch {
        // Plan display still comes from tenant_billing.
    }
    await logActivity({
        tenantId: actor.tenant.id,
        actorId: actor.user.id,
        actorRole: actor.role,
        action: 'subscription.plan_changed',
        summary: `Changed plan to ${planByTier(planTier).name}`,
    });
    return { ok: true, status: updated.status };
}

export async function cancelSubscription(actor: BillingActor, stripe: BillingStripeClient, store: TenantBillingStore, reason: string) {
    requireBillingActor(actor);
    const row = await store.findById(actor.tenant.id);
    if (!row?.stripe_subscription_id || !stripe.subscriptions.update) {
        throw new BillingHttpError(400, 'There is no subscription to cancel.');
    }
    const updated = await stripe.subscriptions.update(row.stripe_subscription_id, {
        cancel_at_period_end: true,
        metadata: { tenant_id: actor.tenant.id, cancel_reason: reason.slice(0, 200) },
    });
    await store.update(actor.tenant.id, {
        cancel_at_period_end: true,
        subscription_status: updated.status,
        current_period_end: periodEndIso(updated) ?? row.current_period_end,
    });
    await logActivity({
        tenantId: actor.tenant.id,
        actorId: actor.user.id,
        actorRole: actor.role,
        action: 'subscription.canceled',
        summary: 'Scheduled subscription cancellation at period end',
        reason,
    });
    return { ok: true };
}

export async function reactivateSubscription(actor: BillingActor, stripe: BillingStripeClient, store: TenantBillingStore) {
    requireBillingActor(actor);
    const row = await store.findById(actor.tenant.id);
    if (!row?.stripe_subscription_id || !stripe.subscriptions.update) {
        throw new BillingHttpError(400, 'There is no subscription to reactivate.');
    }
    const updated = await stripe.subscriptions.update(row.stripe_subscription_id, { cancel_at_period_end: false });
    await store.update(actor.tenant.id, {
        cancel_at_period_end: false,
        subscription_status: updated.status,
    });
    await logActivity({
        tenantId: actor.tenant.id,
        actorId: actor.user.id,
        actorRole: actor.role,
        action: 'subscription.reactivated',
        summary: 'Reactivated the subscription',
    });
    return { ok: true };
}

export async function invoicePdfUrl(actor: BillingActor, stripe: BillingStripeClient, store: TenantBillingStore, invoiceId: string) {
    requireBillingActor(actor);
    const row = await store.findById(actor.tenant.id);
    if (!row?.stripe_customer_id) {
        throw new BillingHttpError(404, 'Invoice not found.');
    }
    const invoice = await stripe.invoices.retrieve(invoiceId);
    const customerId = typeof invoice.customer === 'string' ? invoice.customer : invoice.customer?.id;
    if (customerId !== row.stripe_customer_id) {
        throw new BillingHttpError(404, 'Invoice not found.');
    }
    if (!invoice.invoice_pdf) {
        throw new BillingHttpError(404, 'Invoice PDF is not ready yet.');
    }
    return invoice.invoice_pdf;
}

function periodEndIso(subscription: Stripe.Subscription): string | null {
    const ends = subscription.items?.data?.map((item) => item.current_period_end).filter((value): value is number => typeof value === 'number') ?? [];
    if (ends.length === 0) {
        return null;
    }
    return new Date(Math.max(...ends) * 1000).toISOString();
}

export async function handleBillingJson(work: () => Promise<unknown>): Promise<Response> {
    try {
        return Response.json(await work());
    } catch (error) {
        return billingFailureResponse(error);
    }
}

export function billingRoleAllowed(role: AppRole | null): boolean {
    return Boolean(role && canSeePaymentDetails(role));
}

export { yearlyPriceIdForPlan };
