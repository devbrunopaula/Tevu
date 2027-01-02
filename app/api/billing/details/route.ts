import { saveBillingDetails } from '@/lib/billing/in-app';
import { withBilling } from '@/lib/billing/route';
import { BillingHttpError } from '@/lib/stripe/errors';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
    return withBilling(async ({ actor, stripe, store }) => {
        const body = (await request.json().catch(() => null)) as { company?: unknown; email?: unknown; address?: unknown; taxId?: unknown } | null;
        if (!body) {
            throw new BillingHttpError(400, 'Billing details are required.');
        }
        return saveBillingDetails(actor, stripe, store, {
            company: typeof body.company === 'string' ? body.company : '',
            email: typeof body.email === 'string' ? body.email : '',
            address: typeof body.address === 'string' ? body.address : '',
            taxId: typeof body.taxId === 'string' ? body.taxId : '',
        });
    });
}
