import { apiError } from '@/lib/api/v1/errors';
import { completeGuarded, guardApiRequest } from '@/lib/api/v1-guard';
import type { ApiV1Store } from '@/lib/api/v1/store';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import { billingClientFromStripe, getStripe } from '@/lib/stripe/server';
import { createTenantBillingStore } from '@/lib/stripe/store';

async function guardedBilling(request: Request, store: ApiV1Store, run: (tenantId: string) => Promise<Response>): Promise<Response> {
    const auth = await guardApiRequest(request, store, 'billing:read');
    if (!auth.ok) {
        return auth.response;
    }
    const response = await run(auth.tenantId);
    return completeGuarded(request, store, auth, response);
}

async function billingRow(tenantId: string) {
    const supabase = createServiceRoleClient();
    const { data, error } = await supabase
        .from('tenant_billing')
        .select('plan, status, trial_end, current_period_end, cancel_at_period_end, stripe_customer_id, stripe_subscription_id, default_payment_method_brand, default_payment_method_last4')
        .eq('tenant_id', tenantId)
        .maybeSingle();
    if (error) {
        throw new Error('billing read failed');
    }
    return data as {
        plan: string | null;
        status: string | null;
        trial_end: string | null;
        current_period_end: string | null;
        cancel_at_period_end: boolean;
        stripe_customer_id: string | null;
        stripe_subscription_id: string | null;
        default_payment_method_brand: string | null;
        default_payment_method_last4: string | null;
    } | null;
}

export async function handleGetBillingSubscription(request: Request, store: ApiV1Store): Promise<Response> {
    return guardedBilling(request, store, async (tenantId) => {
        const row = await billingRow(tenantId);
        return Response.json({
            data: {
                plan: row?.plan ?? null,
                status: row?.status ?? null,
                trial_ends_at: row?.trial_end ?? null,
                current_period_end: row?.current_period_end ?? null,
                cancel_at_period_end: row?.cancel_at_period_end === true,
            },
        });
    });
}

export async function handleGetBillingInvoices(request: Request, store: ApiV1Store): Promise<Response> {
    return guardedBilling(request, store, async (tenantId) => {
        const row = await billingRow(tenantId);
        if (!row?.stripe_customer_id) {
            return Response.json({ data: [] });
        }
        try {
            const stripe = billingClientFromStripe(getStripe());
            const listed = stripe.invoices.list ? await stripe.invoices.list({ customer: row.stripe_customer_id, limit: 24 }) : { data: [] };
            return Response.json({
                data: listed.data.map((invoice) => ({
                    id: invoice.id,
                    number: invoice.number,
                    status: invoice.status,
                    amount_cents: invoice.amount_paid || invoice.amount_due || 0,
                    currency: invoice.currency,
                    created_at: invoice.created ? new Date(invoice.created * 1000).toISOString() : null,
                })),
            });
        } catch {
            return apiError(503, 'unavailable', 'Billing invoices are temporarily unavailable.');
        }
    });
}

export async function handleGetBillingPaymentMethods(request: Request, store: ApiV1Store): Promise<Response> {
    return guardedBilling(request, store, async (tenantId) => {
        const row = await billingRow(tenantId);
        if (!row?.stripe_customer_id) {
            return Response.json({ data: [] });
        }
        try {
            const stripe = billingClientFromStripe(getStripe());
            if (!stripe.paymentMethods?.list) {
                return Response.json({ data: [] });
            }
            const listed = await stripe.paymentMethods.list({ customer: row.stripe_customer_id, limit: 20 });
            return Response.json({
                data: listed.data.map((method) => ({
                    id: method.id,
                    brand: method.card?.brand ?? (method.us_bank_account ? 'ach' : method.type),
                    last4: method.card?.last4 ?? method.us_bank_account?.last4 ?? null,
                    exp_month: method.card?.exp_month ?? null,
                    exp_year: method.card?.exp_year ?? null,
                    is_default: Boolean(row.default_payment_method_last4 && (method.card?.last4 ?? method.us_bank_account?.last4) === row.default_payment_method_last4),
                })),
            });
        } catch {
            return apiError(503, 'unavailable', 'Payment methods are temporarily unavailable.');
        }
    });
}
