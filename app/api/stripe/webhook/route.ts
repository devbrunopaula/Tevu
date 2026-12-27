import { createNotificationWriter } from '@/lib/notifications/repository';
import { billingFailureResponse, postWebhook } from '@/lib/stripe/handlers';
import { billingClientFromStripe, getStripe, readWebhookSecret } from '@/lib/stripe/server';
import { createTenantBillingStore } from '@/lib/stripe/store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Stripe sends the raw body. Signature verification uses request.text() and
 * STRIPE_WEBHOOK_SECRET. Do not parse the body as JSON before constructEvent.
 */
export async function POST(request: Request) {
    try {
        return await postWebhook(request, {
            stripe: billingClientFromStripe(getStripe()),
            webhookSecret: readWebhookSecret(),
            getStore: () => createTenantBillingStore(),
            getNotifications: () => createNotificationWriter(),
        });
    } catch (error) {
        return billingFailureResponse(error);
    }
}
