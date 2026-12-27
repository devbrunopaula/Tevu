import { getAccessContext } from '@/lib/auth/session';
import { billingFailureResponse, postCheckout } from '@/lib/stripe/handlers';
import { billingClientFromStripe, getStripe } from '@/lib/stripe/server';
import { createTenantBillingStore } from '@/lib/stripe/store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
    try {
        const access = await getAccessContext();
        return await postCheckout(request, {
            actor: access,
            stripe: billingClientFromStripe(getStripe()),
            store: createTenantBillingStore(),
        });
    } catch (error) {
        return billingFailureResponse(error);
    }
}
