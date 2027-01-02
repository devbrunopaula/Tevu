import Stripe from 'stripe';
import { canSeePaymentDetails } from '@/lib/account/settings';
import type { AppRole } from '@/lib/auth/access';
import type { BillingStripeClient } from '@/lib/stripe/client';
import { BillingConfigError, BillingHttpError } from '@/lib/stripe/errors';
import { applyStripeBillingEvent, type NotificationWriter } from '@/lib/stripe/events';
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
        return Response.json({ error: 'Billing request failed.' }, { status: 502 });
    }
    console.error('Billing request failed.');
    return Response.json({ error: 'Billing request failed.' }, { status: 500 });
}

/** Hosted Checkout is no longer used. Plans start and change inside Tevu. */
export async function postCheckout(): Promise<Response> {
    return Response.json({ error: 'Start or change a plan from Settings → Subscription.' }, { status: 410 });
}

/** Hosted Customer Portal is not used. */
export async function postPortal(): Promise<Response> {
    return Response.json({ error: 'Manage billing from Settings → Subscription or Payment Details.' }, { status: 410 });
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

        const store = deps.getStore();
        if (store.claimEvent) {
            const claimed = await store.claimEvent(event.id, event.type);
            if (!claimed) {
                return Response.json({ received: true, duplicate: true });
            }
        }

        await applyStripeBillingEvent(event, {
            stripe: deps.stripe,
            store,
            getNotifications: deps.getNotifications,
        });
        return Response.json({ received: true });
    } catch (error) {
        return billingFailureResponse(error);
    }
}
