import { reactivateSubscription } from '@/lib/billing/in-app';
import { withBilling } from '@/lib/billing/route';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST() {
    return withBilling(({ actor, stripe, store }) => reactivateSubscription(actor, stripe, store));
}
