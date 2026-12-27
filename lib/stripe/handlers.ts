import Stripe from 'stripe';
import { canSeePaymentDetails } from '@/lib/account/settings';
import type { AppRole } from '@/lib/auth/access';
import type { BillingStripeClient } from '@/lib/stripe/client';
import { BillingConfigError, BillingHttpError } from '@/lib/stripe/errors';
import { applyStripeBillingEvent, type NotificationWriter } from '@/lib/stripe/events';
import { billingReturnUrls, buildCheckoutSessionParams, buildPortalSessionParams, isPlanTier, priceIdForPlan, type PlanTier } from '@/lib/stripe/server';
import type { TenantBillingStore } from '@/lib/stripe/store';

export type BillingActor = {
    user: { id: string; email: string } | null;
    role: AppRole | null;
    tenant: { id: string; name: string } | null;
};

export function billingAuthError(actor: BillingActor): BillingHttpError | null {
    if (!actor.user || !actor.role) {
        return new BillingHttpError(401, 'Authentication required.');
    }
    if (!canSeePaymentDetails(actor.role)) {
        return new BillingHttpError(403, 'Only a tenant owner or platform admin can manage billing.');
    }
    if (!actor.tenant) {
        return new BillingHttpError(400, 'No tenant is available for billing.');
    }
    return null;
}

export function billingFailureResponse(error: unknown): Response {
    if (error instanceof BillingHttpError) {
        return Response.json({ error: error.message }, { status: error.status });
    }
    if (error instanceof BillingConfigError) {
        return Response.json({ error: error.message }, { status: 500 });
    }
    if (error instanceof Stripe.errors.StripeError) {
        console.error(`Stripe billing request failed (${error.type}).`);
        return Response.json({ error: 'Stripe request failed.' }, { status: 502 });
    }
    console.error('Billing request failed.');
    return Response.json({ error: 'Billing request failed.' }, { status: 500 });
}

function readPlanTier(body: unknown): PlanTier {
    if (!body || typeof body !== 'object' || !('planTier' in body) || !isPlanTier((body as { planTier?: unknown }).planTier)) {
        throw new BillingHttpError(400, 'planTier must be solo, fleet, or enterprise.');
    }
    return (body as { planTier: PlanTier }).planTier;
}

async function ensureCustomer(input: {
    actor: BillingActor & { user: { id: string; email: string }; tenant: { id: string; name: string } };
    stripe: Pick<BillingStripeClient, 'customers'>;
    store: TenantBillingStore;
}): Promise<string> {
    const existing = await input.store.findById(input.actor.tenant.id);
    if (!existing) {
        throw new BillingHttpError(400, 'Tenant not found.');
    }
    if (existing.stripe_customer_id) {
        return existing.stripe_customer_id;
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
    await input.store.update(input.actor.tenant.id, { stripe_customer_id: customer.id });
    return customer.id;
}

export async function postCheckout(
    request: Request,
    deps: {
        actor: BillingActor;
        stripe: Pick<BillingStripeClient, 'customers' | 'checkout'>;
        store: TenantBillingStore;
    },
): Promise<Response> {
    const authError = billingAuthError(deps.actor);
    if (authError || !deps.actor.user || !deps.actor.tenant) {
        return billingFailureResponse(authError ?? new BillingHttpError(401, 'Authentication required.'));
    }

    try {
        let body: unknown;
        try {
            body = await request.json();
        } catch {
            throw new BillingHttpError(400, 'Request body must be JSON.');
        }
        const planTier = readPlanTier(body);
        const priceId = priceIdForPlan(planTier);
        const customerId = await ensureCustomer({
            actor: { ...deps.actor, user: deps.actor.user, tenant: deps.actor.tenant },
            stripe: deps.stripe,
            store: deps.store,
        });
        const urls = billingReturnUrls(new URL(request.url).origin);
        const session = await deps.stripe.checkout.sessions.create(
            buildCheckoutSessionParams({
                customerId,
                tenantId: deps.actor.tenant.id,
                planTier,
                priceId,
                successUrl: urls.successUrl,
                cancelUrl: urls.cancelUrl,
            }),
        );
        if (!session.url) {
            throw new BillingHttpError(502, 'Stripe did not return a Checkout URL.');
        }
        return Response.json({ url: session.url });
    } catch (error) {
        return billingFailureResponse(error);
    }
}

export async function postPortal(
    request: Request,
    deps: {
        actor: BillingActor;
        stripe: Pick<BillingStripeClient, 'billingPortal'>;
        store: TenantBillingStore;
    },
): Promise<Response> {
    const authError = billingAuthError(deps.actor);
    if (authError || !deps.actor.tenant) {
        return billingFailureResponse(authError ?? new BillingHttpError(401, 'Authentication required.'));
    }

    try {
        const tenant = await deps.store.findById(deps.actor.tenant.id);
        if (!tenant) {
            throw new BillingHttpError(400, 'Tenant not found.');
        }
        if (!tenant.stripe_customer_id) {
            throw new BillingHttpError(400, 'This tenant does not have a Stripe customer yet.');
        }
        const urls = billingReturnUrls(new URL(request.url).origin);
        const session = await deps.stripe.billingPortal.sessions.create(
            buildPortalSessionParams({
                customerId: tenant.stripe_customer_id,
                returnUrl: urls.portalReturnUrl,
            }),
        );
        if (!session.url) {
            throw new BillingHttpError(502, 'Stripe did not return a billing portal URL.');
        }
        return Response.json({ url: session.url });
    } catch (error) {
        return billingFailureResponse(error);
    }
}

export async function postWebhook(
    request: Request,
    deps: {
        stripe: BillingStripeClient;
        webhookSecret: string;
        getStore: () => TenantBillingStore;
        getNotifications?: () => NotificationWriter;
    },
): Promise<Response> {
    try {
        const payload = await request.text();
        const signature = request.headers.get('stripe-signature');
        if (!deps.webhookSecret.trim()) {
            throw new BillingConfigError('STRIPE_WEBHOOK_SECRET is not set.');
        }
        if (!signature) {
            throw new BillingHttpError(400, 'Missing Stripe signature.');
        }

        let event: Stripe.Event;
        try {
            event = deps.stripe.webhooks.constructEvent(payload, signature, deps.webhookSecret);
        } catch (error) {
            if (error instanceof BillingHttpError || error instanceof BillingConfigError) {
                throw error;
            }
            throw new BillingHttpError(400, 'Invalid Stripe signature.');
        }

        await applyStripeBillingEvent(event, {
            stripe: deps.stripe,
            store: deps.getStore(),
            getNotifications: deps.getNotifications,
        });
        return Response.json({ received: true });
    } catch (error) {
        return billingFailureResponse(error);
    }
}
