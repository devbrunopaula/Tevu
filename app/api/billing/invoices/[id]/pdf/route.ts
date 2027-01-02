import { invoicePdfUrl } from '@/lib/billing/in-app';
import { withBilling } from '@/lib/billing/route';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(_request: Request, { params }: { params: { id: string } }) {
    return withBilling(async ({ actor, stripe, store }) => {
        const url = await invoicePdfUrl(actor, stripe, store, params.id);
        return { url };
    });
}
