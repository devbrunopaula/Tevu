import { changePlan, previewPlanChange } from '@/lib/billing/in-app';
import { withBilling } from '@/lib/billing/route';
import { BillingHttpError } from '@/lib/stripe/errors';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
    return withBilling(async ({ actor, stripe, store }) => {
        const body = (await request.json().catch(() => null)) as { planTier?: unknown; preview?: unknown } | null;
        const planTier = typeof body?.planTier === 'string' ? body.planTier : '';
        if (!planTier) {
            throw new BillingHttpError(400, 'planTier must be solo, fleet, or enterprise.');
        }
        if (body?.preview === true) {
            return previewPlanChange(actor, stripe, store, planTier);
        }
        return changePlan(actor, stripe, store, planTier);
    });
}
