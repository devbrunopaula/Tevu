import { getBillingOverview } from '@/lib/billing/in-app';
import { withBilling } from '@/lib/billing/route';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
    return withBilling(({ actor, stripe, store }) => getBillingOverview(actor, stripe, store));
}
