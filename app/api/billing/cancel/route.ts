import { cancelSubscription } from '@/lib/billing/in-app';
import { withBilling } from '@/lib/billing/route';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
    return withBilling(async ({ actor, stripe, store }) => {
        const body = (await request.json().catch(() => null)) as { reason?: unknown } | null;
        const reason = typeof body?.reason === 'string' ? body.reason : 'Not specified';
        return cancelSubscription(actor, stripe, store, reason);
    });
}
