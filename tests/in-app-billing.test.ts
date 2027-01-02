import assert from 'node:assert/strict';
import { test } from 'node:test';
import type Stripe from 'stripe';
import { changePlan, previewPlanChange } from '../lib/billing/in-app';
import type { BillingStripeClient } from '../lib/stripe/client';
import { postWebhook, type BillingActor } from '../lib/stripe/handlers';
import type { TenantBillingRow, TenantBillingStore, TenantBillingUpdate } from '../lib/stripe/store';
import { createStripeClient } from '../lib/stripe/server';

const tenantA = '00000000-0000-4000-8000-0000000000b1';

function actor(role: BillingActor['role']): BillingActor {
    return {
        user: role ? { id: 'user-1', email: 'owner@tevu.app' } : null,
        role,
        tenant: { id: tenantA, name: 'Demo Freight' },
    };
}

function billingRow(patch: Partial<TenantBillingRow> = {}): TenantBillingRow {
    return {
        id: tenantA,
        stripe_customer_id: 'cus_a',
        stripe_subscription_id: 'sub_a',
        stripe_price_id: 'price_solo',
        subscription_status: 'active',
        trial_ends_at: null,
        current_period_end: '2027-02-01T00:00:00.000Z',
        cancel_at_period_end: false,
        plan_tier: 'solo',
        ...patch,
    };
}

function memoryStore(seed: TenantBillingRow): TenantBillingStore & { rows: TenantBillingRow[]; claimed: string[] } {
    const rows = [{ ...seed }];
    const claimed: string[] = [];
    return {
        rows,
        claimed,
        findById: async (id) => rows.find((row) => row.id === id) ?? null,
        findByCustomerId: async (customerId) => rows.find((row) => row.stripe_customer_id === customerId) ?? null,
        findBySubscriptionId: async (subscriptionId) => rows.find((row) => row.stripe_subscription_id === subscriptionId) ?? null,
        async update(id, patch: TenantBillingUpdate) {
            const row = rows.find((entry) => entry.id === id);
            if (!row) {
                throw new Error(`missing tenant ${id}`);
            }
            Object.assign(row, patch);
        },
        async claimEvent(eventId) {
            if (claimed.includes(eventId)) {
                return false;
            }
            claimed.push(eventId);
            return true;
        },
    };
}

async function withEnv<T>(values: Record<string, string | undefined>, fn: () => Promise<T> | T): Promise<T> {
    const previous = new Map<string, string | undefined>();
    for (const [name, value] of Object.entries(values)) {
        previous.set(name, process.env[name]);
        if (value === undefined) {
            delete process.env[name];
        } else {
            process.env[name] = value;
        }
    }
    try {
        return await fn();
    } finally {
        previous.forEach((value, name) => {
            if (value === undefined) {
                delete process.env[name];
            } else {
                process.env[name] = value;
            }
        });
    }
}

test('non-billing roles cannot preview or change a plan', async () => {
    const store = memoryStore(billingRow());
    const stripe = {
        customers: { create: async () => ({ id: 'cus_a' }) as Stripe.Customer },
        subscriptions: {
            retrieve: async () => {
                throw new Error('should not retrieve');
            },
        },
        invoices: { retrieve: async () => ({}) as Stripe.Invoice },
        charges: { retrieve: async () => ({}) as Stripe.Charge },
        invoicePayments: { list: async () => ({ data: [] }) as unknown as Stripe.ApiList<Stripe.InvoicePayment> },
        webhooks: { constructEvent: () => ({}) as Stripe.Event },
    } as BillingStripeClient;

    await assert.rejects(() => previewPlanChange(actor('driver'), stripe, store, 'fleet'), /tenant owner|platform admin|manage billing/i);
    await assert.rejects(() => changePlan(actor('dispatcher'), stripe, store, 'fleet'), /tenant owner|platform admin|manage billing/i);
});

test('plan-change preview uses the upcoming invoice proration', async () => {
    const store = memoryStore(billingRow());
    const stripe = {
        customers: { create: async () => ({ id: 'cus_a' }) as Stripe.Customer },
        subscriptions: {
            retrieve: async () =>
                ({
                    id: 'sub_a',
                    items: { data: [{ id: 'si_a' }] },
                }) as Stripe.Subscription,
        },
        invoices: {
            retrieve: async () => ({}) as Stripe.Invoice,
            createPreview: async (params: Stripe.InvoiceCreatePreviewParams) => {
                assert.equal(params.customer, 'cus_a');
                assert.equal(params.subscription, 'sub_a');
                assert.equal(params.subscription_details?.proration_behavior, 'create_prorations');
                return {
                    amount_due: 2500,
                    lines: { data: [{ description: 'Unused time on Solo', amount: -500 }, { description: 'Fleet remainder', amount: 3000 }] },
                } as Stripe.Invoice;
            },
        },
        charges: { retrieve: async () => ({}) as Stripe.Charge },
        invoicePayments: { list: async () => ({ data: [] }) as unknown as Stripe.ApiList<Stripe.InvoicePayment> },
        webhooks: { constructEvent: () => ({}) as Stripe.Event },
    } as BillingStripeClient;

    await withEnv({ STRIPE_PRICE_SOLO: 'price_solo', STRIPE_PRICE_FLEET: 'price_fleet', STRIPE_PRICE_ENTERPRISE: 'price_enterprise' }, async () => {
        const preview = await previewPlanChange(actor('tenant_owner'), stripe, store, 'fleet');
        assert.equal(preview.toPlan, 'fleet');
        assert.equal(preview.amountDueCents, 2500);
        assert.equal(preview.lines.length, 2);
        assert.equal(preview.lines[0]?.amountCents, -500);
    });
});

test('starting a plan after the trial requires a payment method', async () => {
    const store = memoryStore(
        billingRow({
            stripe_subscription_id: null,
            stripe_price_id: null,
            subscription_status: 'trialing',
            trial_ends_at: '2026-01-01T00:00:00.000Z',
            plan_tier: 'solo',
        }),
    );
    const stripe = {
        customers: {
            create: async () => ({ id: 'cus_a' }) as Stripe.Customer,
            retrieve: async () => ({ id: 'cus_a', invoice_settings: {} }) as Stripe.Customer,
        },
        subscriptions: {
            retrieve: async () => {
                throw new Error('should not retrieve');
            },
            create: async () => {
                throw new Error('should not create a subscription without a payment method');
            },
        },
        invoices: { retrieve: async () => ({}) as Stripe.Invoice },
        paymentMethods: {
            list: async () => ({ data: [] }) as unknown as Stripe.ApiList<Stripe.PaymentMethod>,
            retrieve: async () => ({}) as Stripe.PaymentMethod,
            detach: async () => ({}) as Stripe.PaymentMethod,
        },
        charges: { retrieve: async () => ({}) as Stripe.Charge },
        invoicePayments: { list: async () => ({ data: [] }) as unknown as Stripe.ApiList<Stripe.InvoicePayment> },
        webhooks: { constructEvent: () => ({}) as Stripe.Event },
    } as BillingStripeClient;

    await withEnv({ STRIPE_PRICE_SOLO: 'price_solo', STRIPE_PRICE_FLEET: 'price_fleet', STRIPE_PRICE_ENTERPRISE: 'price_enterprise' }, async () => {
        await assert.rejects(() => changePlan(actor('tenant_owner'), stripe, store, 'fleet'), /payment method/i);
        const preview = await previewPlanChange(actor('tenant_owner'), stripe, store, 'fleet');
        assert.equal(preview.amountDueCents, 3999);
    });
});

test('webhook idempotency skips a repeated Stripe event id', async () => {
    const secret = 'whsec_unit';
    const stripeSdk = createStripeClient('sk_test_unit');
    const store = memoryStore(billingRow({ stripe_subscription_id: null, subscription_status: null }));
    let applied = 0;
    const payload = JSON.stringify({
        id: 'evt_repeat',
        object: 'event',
        type: 'customer.subscription.updated',
        data: {
            object: {
                id: 'sub_a',
                object: 'subscription',
                customer: 'cus_a',
                status: 'active',
                metadata: { tenant_id: tenantA, plan_tier: 'solo' },
                items: { data: [{ price: { id: 'price_solo' }, current_period_end: 1_800_000_000 }] },
                trial_end: null,
                cancel_at_period_end: false,
            },
        },
    });
    const header = stripeSdk.webhooks.generateTestHeaderString({ payload, secret });
    const request = () =>
        new Request('https://dev.tevu.app/api/webhooks/stripe', {
            method: 'POST',
            headers: { 'stripe-signature': header },
            body: payload,
        });

    const first = await postWebhook(request(), {
        stripe: {
            customers: { create: async () => ({ id: 'cus_a' }) as Stripe.Customer },
            subscriptions: { retrieve: async () => ({}) as Stripe.Subscription },
            invoices: { retrieve: async () => ({}) as Stripe.Invoice },
            charges: { retrieve: async () => ({}) as Stripe.Charge },
            invoicePayments: { list: async () => ({ data: [] }) as unknown as Stripe.ApiList<Stripe.InvoicePayment> },
            webhooks: { constructEvent: (body, signature, webhookSecret) => stripeSdk.webhooks.constructEvent(body, signature, webhookSecret) },
        },
        webhookSecret: secret,
        getStore: () => {
            applied += 1;
            return store;
        },
    });
    assert.equal(first.status, 200);
    assert.deepEqual(await first.json(), { received: true });

    const second = await postWebhook(request(), {
        stripe: {
            customers: { create: async () => ({ id: 'cus_a' }) as Stripe.Customer },
            subscriptions: { retrieve: async () => ({}) as Stripe.Subscription },
            invoices: { retrieve: async () => ({}) as Stripe.Invoice },
            charges: { retrieve: async () => ({}) as Stripe.Charge },
            invoicePayments: { list: async () => ({ data: [] }) as unknown as Stripe.ApiList<Stripe.InvoicePayment> },
            webhooks: { constructEvent: (body, signature, webhookSecret) => stripeSdk.webhooks.constructEvent(body, signature, webhookSecret) },
        },
        webhookSecret: secret,
        getStore: () => store,
    });
    assert.equal(second.status, 200);
    assert.deepEqual(await second.json(), { received: true, duplicate: true });
    assert.equal(store.claimed.length, 1);
    void applied;
});
