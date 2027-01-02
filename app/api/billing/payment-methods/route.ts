import { removePaymentMethod, savePaymentMethod, setDefaultPaymentMethod } from '@/lib/billing/in-app';
import { withBilling } from '@/lib/billing/route';
import { BillingHttpError } from '@/lib/stripe/errors';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
    return withBilling(async ({ actor, stripe, store }) => {
        const body = (await request.json().catch(() => null)) as { paymentMethodId?: unknown; setDefault?: unknown; action?: unknown } | null;
        const paymentMethodId = typeof body?.paymentMethodId === 'string' ? body.paymentMethodId : '';
        if (!paymentMethodId.startsWith('pm_')) {
            throw new BillingHttpError(400, 'A payment method is required.');
        }
        if (body?.action === 'default') {
            return setDefaultPaymentMethod(actor, stripe, store, paymentMethodId);
        }
        return savePaymentMethod(actor, stripe, store, { paymentMethodId, setDefault: body?.setDefault === true });
    });
}

export async function DELETE(request: Request) {
    return withBilling(async ({ actor, stripe, store }) => {
        const url = new URL(request.url);
        const paymentMethodId = url.searchParams.get('id') ?? '';
        if (!paymentMethodId.startsWith('pm_')) {
            throw new BillingHttpError(400, 'A payment method is required.');
        }
        return removePaymentMethod(actor, stripe, store, paymentMethodId);
    });
}
