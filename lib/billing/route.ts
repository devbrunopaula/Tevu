import { getAccessContext } from '@/lib/auth/session';
import { handleBillingJson } from '@/lib/billing/in-app';
import { billingClientFromStripe, getStripe } from '@/lib/stripe/server';
import { createTenantBillingStore } from '@/lib/stripe/store';

export async function withBilling<T>(work: (deps: { actor: Awaited<ReturnType<typeof getAccessContext>>; stripe: ReturnType<typeof billingClientFromStripe>; store: ReturnType<typeof createTenantBillingStore> }) => Promise<T>) {
    return handleBillingJson(async () => {
        const actor = await getAccessContext();
        return work({
            actor,
            stripe: billingClientFromStripe(getStripe()),
            store: createTenantBillingStore(),
        });
    });
}
