import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import type Stripe from 'stripe';
import { decideAccess, type AppRole } from '../lib/auth/access';
import type { BillingStripeClient } from '../lib/stripe/client';
import { applyStripeBillingEvent } from '../lib/stripe/events';
import { postCheckout, postPortal, postWebhook, type BillingActor } from '../lib/stripe/handlers';
import { TRIAL_PERIOD_DAYS, assertStripeSecretKey, billingClientFromStripe, billingReturnUrls, buildCheckoutSessionParams, createStripeClient, isStripeTestKey } from '../lib/stripe/server';
import type { TenantBillingRow, TenantBillingStore, TenantBillingUpdate } from '../lib/stripe/store';

const root = process.cwd();
const tenantA = '00000000-0000-4000-8000-0000000000b1';
const tenantB = '00000000-0000-4000-8000-0000000000b2';

function key(kind: 'sk' | 'rk', mode: 'test' | 'live'): string {
    return [kind, mode, 'unit'].join('_');
}

function webhookSecret(): string {
    return ['whsec', 'unit'].join('_');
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

function readSql(relativePath: string) {
    return readFileSync(path.join(root, relativePath), 'utf8');
}

function actor(role: AppRole, tenant: { id: string; name: string } | null): BillingActor {
    return {
        user: role ? { id: 'user-1', email: 'owner@tevu.app' } : null,
        role,
        tenant,
    };
}

function billingRow(id: string, patch: Partial<TenantBillingRow> = {}): TenantBillingRow {
    return {
        id,
        stripe_customer_id: null,
        stripe_subscription_id: null,
        stripe_price_id: null,
        subscription_status: null,
        trial_ends_at: null,
        current_period_end: null,
        cancel_at_period_end: false,
        ...patch,
    };
}

function memoryStore(seed: TenantBillingRow[]): TenantBillingStore & { rows: TenantBillingRow[] } {
    const rows = seed.map((row) => ({ ...row }));
    const find = (predicate: (row: TenantBillingRow) => boolean) => rows.find(predicate) ?? null;
    return {
        rows,
        findById: async (id) => find((row) => row.id === id),
        findByCustomerId: async (customerId) => find((row) => row.stripe_customer_id === customerId),
        findBySubscriptionId: async (subscriptionId) => find((row) => row.stripe_subscription_id === subscriptionId),
        async update(id, patch: TenantBillingUpdate) {
            const row = rows.find((entry) => entry.id === id);
            if (!row) {
                throw new Error(`missing tenant ${id}`);
            }
            Object.assign(row, patch);
        },
    };
}

function checkoutRequest(planTier: unknown) {
    return new Request('https://dev.tevu.app/api/stripe/checkout', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ planTier }),
    });
}

function subscriptionFixture(input: {
    id?: string;
    customer?: string;
    status?: string;
    metadata?: Record<string, string>;
    priceId?: string;
    periodEnd?: number;
    trialEnd?: number | null;
    cancelAtPeriodEnd?: boolean;
}): Stripe.Subscription {
    return {
        id: input.id ?? 'sub_123',
        customer: input.customer ?? 'cus_123',
        status: input.status ?? 'trialing',
        metadata: input.metadata ?? { tenant_id: tenantA },
        trial_end: input.trialEnd === undefined ? 1_800_000_000 : input.trialEnd,
        cancel_at_period_end: input.cancelAtPeriodEnd ?? false,
        items: {
            object: 'list',
            data: [
                {
                    current_period_end: input.periodEnd ?? 1_800_000_000,
                    price: { id: input.priceId ?? 'price_solo' },
                },
            ],
            has_more: false,
            url: '/v1/subscription_items',
        },
    } as Stripe.Subscription;
}

function stripeEvent(type: string, object: Record<string, unknown>) {
    return {
        id: `evt_${type.replace(/[^a-z0-9]+/gi, '_')}`,
        object: 'event',
        api_version: '2026-12-16.endive',
        created: Math.floor(Date.now() / 1000),
        livemode: false,
        pending_webhooks: 1,
        request: { id: null, idempotency_key: null },
        type,
        data: { object },
    };
}

function signingClient(): Stripe {
    return createStripeClient(key('sk', 'test'));
}

test('test-mode guard rejects live keys by default and accepts test keys', async () => {
    const skTest = key('sk', 'test');
    const rkTest = key('rk', 'test');
    const skLive = key('sk', 'live');
    const rkLive = key('rk', 'live');

    assert.equal(isStripeTestKey(skTest), true);
    assert.equal(isStripeTestKey(rkTest), true);
    assert.equal(isStripeTestKey(`  ${rkTest}  `), true);
    assert.equal(isStripeTestKey(skLive), false);
    assert.equal(isStripeTestKey(rkLive), false);
    assert.equal(isStripeTestKey(''), false);

    await withEnv({ STRIPE_ALLOW_LIVE_MODE: undefined }, () => {
        assert.doesNotThrow(() => assertStripeSecretKey(skTest));
        assert.doesNotThrow(() => assertStripeSecretKey(rkTest));
        assert.throws(() => assertStripeSecretKey(skLive), /live Stripe key/);
        assert.throws(() => assertStripeSecretKey(rkLive), /live Stripe key/);
        assert.throws(() => assertStripeSecretKey(''), /STRIPE_SECRET_KEY is not set/);
    });

    await withEnv({ STRIPE_ALLOW_LIVE_MODE: 'TRUE' }, () => {
        assert.throws(() => assertStripeSecretKey(rkLive), /live Stripe key/);
    });

    await withEnv({ STRIPE_ALLOW_LIVE_MODE: 'true' }, () => {
        assert.doesNotThrow(() => assertStripeSecretKey(skLive));
        assert.doesNotThrow(() => assertStripeSecretKey(rkLive));
        assert.doesNotThrow(() => assertStripeSecretKey(rkTest));
    });
});

test('portal and checkout return URLs land on the profile subscription tab', () => {
    const urls = billingReturnUrls('https://dev.tevu.app');
    assert.equal(urls.portalReturnUrl, 'https://dev.tevu.app/users/profile?tab=subscription');
    assert.equal(urls.successUrl, 'https://dev.tevu.app/users/profile?tab=subscription&billing=success');
    assert.equal(urls.cancelUrl, 'https://dev.tevu.app/users/profile?tab=subscription&billing=canceled');
    assert.equal(urls.portalReturnUrl.includes('/users/user-account-settings'), false);
    assert.equal(urls.successUrl.includes('/users/user-account-settings'), false);
    assert.equal(urls.cancelUrl.includes('/users/user-account-settings'), false);
});

test('checkout payload collects a card, starts a 14-day trial, and omits payment_method_types', () => {
    const params = buildCheckoutSessionParams({
        customerId: 'cus_123',
        tenantId: tenantA,
        planTier: 'fleet',
        priceId: 'price_fleet',
        successUrl: 'https://dev.tevu.app/users/profile?tab=subscription&billing=success',
        cancelUrl: 'https://dev.tevu.app/users/profile?tab=subscription&billing=canceled',
    });

    assert.equal(params.mode, 'subscription');
    assert.equal(params.payment_method_collection, 'always');
    assert.equal(params.subscription_data?.trial_period_days, TRIAL_PERIOD_DAYS);
    assert.equal(params.subscription_data?.trial_period_days, 14);
    assert.deepEqual(params.line_items, [{ price: 'price_fleet', quantity: 1 }]);
    assert.equal(params.integration_identifier, 'tevu_saas_billing_k9m2p7qx');
    assert.equal(params.subscription_data?.metadata?.tenant_id, tenantA);
    assert.equal(params.subscription_data?.metadata?.plan_tier, 'fleet');
    assert.equal('payment_method_types' in params, false);
    assert.equal(JSON.stringify(params).includes('payment_method_types'), false);
});

test('driver is rejected from checkout and an owner can start a subscription session', async () => {
    const store = memoryStore([billingRow(tenantA)]);
    const customers: Array<{ params: Stripe.CustomerCreateParams; options?: Stripe.RequestOptions }> = [];
    const sessions: Stripe.Checkout.SessionCreateParams[] = [];
    const stripe: Pick<BillingStripeClient, 'customers' | 'checkout'> = {
        customers: {
            async create(params, options) {
                customers.push({ params, options });
                return { id: 'cus_created' } as Stripe.Customer;
            },
        },
        checkout: {
            sessions: {
                async create(params) {
                    sessions.push(params);
                    return { url: 'https://checkout.stripe.test/c/pay/cs_test_123' } as Stripe.Checkout.Session;
                },
            },
        },
    };

    await withEnv({ STRIPE_PRICE_SOLO: 'price_solo', STRIPE_PRICE_FLEET: 'price_fleet', STRIPE_PORTAL_CONFIGURATION_ID: undefined }, async () => {
        const driver = await postCheckout(checkoutRequest('solo'), {
            actor: actor('driver', { id: tenantA, name: 'Demo Freight' }),
            stripe,
            store,
        });
        assert.equal(driver.status, 403);
        assert.deepEqual(await driver.json(), { error: 'Only a tenant owner or platform admin can manage billing.' });
        assert.equal(customers.length, 0);
        assert.equal(sessions.length, 0);

        const dispatcher = await postCheckout(checkoutRequest('solo'), {
            actor: actor('dispatcher', { id: tenantA, name: 'Demo Freight' }),
            stripe,
            store,
        });
        assert.equal(dispatcher.status, 403);

        const anonymous = await postCheckout(checkoutRequest('solo'), {
            actor: { user: null, role: null, tenant: { id: tenantA, name: 'Demo Freight' } },
            stripe,
            store,
        });
        assert.equal(anonymous.status, 401);

        const owner = await postCheckout(checkoutRequest('solo'), {
            actor: actor('tenant_owner', { id: tenantA, name: 'Demo Freight' }),
            stripe,
            store,
        });
        assert.equal(owner.status, 200);
        assert.deepEqual(await owner.json(), { url: 'https://checkout.stripe.test/c/pay/cs_test_123' });
        assert.equal(customers.length, 1);
        assert.equal(customers[0]?.params.email, 'owner@tevu.app');
        const customerMetadata = customers[0]?.params.metadata;
        assert.ok(customerMetadata && typeof customerMetadata !== 'string');
        assert.equal(customerMetadata.tenant_id, tenantA);
        assert.equal(customers[0]?.options?.idempotencyKey, `tevu_tenant_customer_${tenantA}`);
        assert.equal(store.rows[0]?.stripe_customer_id, 'cus_created');

        const params = sessions[0];
        assert.ok(params);
        assert.equal(params.mode, 'subscription');
        assert.equal(params.customer, 'cus_created');
        assert.equal(params.payment_method_collection, 'always');
        assert.equal(params.subscription_data?.trial_period_days, 14);
        assert.deepEqual(params.line_items, [{ price: 'price_solo', quantity: 1 }]);
        assert.equal(params.integration_identifier, 'tevu_saas_billing_k9m2p7qx');
        assert.equal(params.success_url, 'https://dev.tevu.app/users/profile?tab=subscription&billing=success');
        assert.equal(params.cancel_url, 'https://dev.tevu.app/users/profile?tab=subscription&billing=canceled');
        assert.equal('payment_method_types' in params, false);
        assert.equal(JSON.stringify(params).includes('payment_method_types'), false);

        const again = await postCheckout(checkoutRequest('fleet'), {
            actor: actor('tenant_owner', { id: tenantA, name: 'Demo Freight' }),
            stripe,
            store,
        });
        assert.equal(again.status, 200);
        assert.equal(customers.length, 1);
        assert.equal(sessions[1]?.customer, 'cus_created');
        assert.deepEqual(sessions[1]?.line_items, [{ price: 'price_fleet', quantity: 1 }]);

        const admin = await postCheckout(checkoutRequest('solo'), {
            actor: actor('platform_super_admin', null),
            stripe,
            store,
        });
        assert.equal(admin.status, 400);
        assert.equal(customers.length, 1);
    });
});

test('billing portal requires a Stripe customer and passes the portal configuration when set', async () => {
    const store = memoryStore([billingRow(tenantA)]);
    const sessions: Stripe.BillingPortal.SessionCreateParams[] = [];
    const stripe: Pick<BillingStripeClient, 'billingPortal'> = {
        billingPortal: {
            sessions: {
                async create(params) {
                    sessions.push(params);
                    return { url: 'https://billing.stripe.test/p/session/test' } as Stripe.BillingPortal.Session;
                },
            },
        },
    };
    const owner = actor('tenant_owner', { id: tenantA, name: 'Demo Freight' });
    const request = new Request('https://dev.tevu.app/api/stripe/portal', { method: 'POST' });

    const missing = await postPortal(request, { actor: owner, stripe, store });
    assert.equal(missing.status, 400);
    assert.deepEqual(await missing.json(), { error: 'This tenant does not have a Stripe customer yet.' });
    assert.equal(sessions.length, 0);

    const driver = await postPortal(request, {
        actor: actor('driver', { id: tenantA, name: 'Demo Freight' }),
        stripe,
        store: memoryStore([billingRow(tenantA, { stripe_customer_id: 'cus_ready' })]),
    });
    assert.equal(driver.status, 403);

    store.rows[0]!.stripe_customer_id = 'cus_ready';
    await withEnv({ STRIPE_PORTAL_CONFIGURATION_ID: 'bpc_test_config' }, async () => {
        const opened = await postPortal(request, { actor: owner, stripe, store });
        assert.equal(opened.status, 200);
        assert.deepEqual(await opened.json(), { url: 'https://billing.stripe.test/p/session/test' });
    });
    assert.equal(sessions[0]?.customer, 'cus_ready');
    assert.equal(sessions[0]?.configuration, 'bpc_test_config');
    assert.equal(sessions[0]?.return_url, 'https://dev.tevu.app/users/profile?tab=subscription');

    await withEnv({ STRIPE_PORTAL_CONFIGURATION_ID: undefined }, async () => {
        const opened = await postPortal(request, { actor: owner, stripe, store });
        assert.equal(opened.status, 200);
    });
    assert.equal('configuration' in (sessions[1] ?? {}), false);
});

test('webhook signature rejects a tampered body and subscription events update the customer tenant', async () => {
    const stripe = signingClient();
    const secret = webhookSecret();
    const store = memoryStore([billingRow(tenantA, { stripe_customer_id: 'cus_a' }), billingRow(tenantB)]);
    const client = billingClientFromStripe(stripe);
    client.subscriptions.retrieve = async () => {
        throw new Error('subscription.updated should use the event object');
    };

    const event = stripeEvent('customer.subscription.updated', {
        ...subscriptionFixture({
            id: 'sub_a',
            customer: 'cus_a',
            status: 'trialing',
            metadata: { tenant_id: tenantB, plan_tier: 'solo' },
            priceId: 'price_solo',
            periodEnd: 1_800_000_000,
            trialEnd: 1_735_689_600,
            cancelAtPeriodEnd: true,
        }),
        object: 'subscription',
    });
    const payload = JSON.stringify(event);
    const signature = stripe.webhooks.generateTestHeaderString({ payload, secret });

    const tampered = await postWebhook(
        new Request('https://dev.tevu.app/api/stripe/webhook', {
            method: 'POST',
            headers: { 'stripe-signature': signature },
            body: `${payload} `,
        }),
        { stripe: client, webhookSecret: secret, getStore: () => store },
    );
    assert.equal(tampered.status, 400);
    assert.deepEqual(await tampered.json(), { error: 'Invalid Stripe signature.' });
    assert.equal(store.rows[0]?.stripe_subscription_id, null);

    const missing = await postWebhook(new Request('https://dev.tevu.app/api/stripe/webhook', { method: 'POST', body: payload }), { stripe: client, webhookSecret: secret, getStore: () => store });
    assert.equal(missing.status, 400);

    const accepted = await postWebhook(
        new Request('https://dev.tevu.app/api/stripe/webhook', {
            method: 'POST',
            headers: { 'stripe-signature': signature },
            body: payload,
        }),
        { stripe: client, webhookSecret: secret, getStore: () => store },
    );
    assert.equal(accepted.status, 200);
    assert.deepEqual(await accepted.json(), { received: true });
    assert.equal(store.rows[0]?.stripe_subscription_id, 'sub_a');
    assert.equal(store.rows[0]?.stripe_customer_id, 'cus_a');
    assert.equal(store.rows[0]?.subscription_status, 'trialing');
    assert.equal(store.rows[0]?.stripe_price_id, 'price_solo');
    assert.equal(store.rows[0]?.cancel_at_period_end, true);
    assert.equal(store.rows[0]?.trial_ends_at, new Date(1_735_689_600 * 1000).toISOString());
    assert.equal(store.rows[0]?.current_period_end, new Date(1_800_000_000 * 1000).toISOString());
    assert.equal(store.rows[1]?.stripe_subscription_id, null);
});

test('checkout fulfillment waits for payment_status and dispute resolution uses the invoice graph', async () => {
    const stripe = signingClient();
    const secret = webhookSecret();
    const store = memoryStore([billingRow(tenantA, { stripe_customer_id: 'cus_a' })]);
    let retrieved: string | null = null;
    const listParams: Stripe.InvoicePaymentListParams[] = [];
    const client = billingClientFromStripe(stripe);
    client.subscriptions.retrieve = async (id) => {
        retrieved = id;
        return subscriptionFixture({ id, customer: 'cus_a', status: 'active', priceId: 'price_fleet', trialEnd: null, cancelAtPeriodEnd: false });
    };
    client.charges.retrieve = async () => {
        throw new Error('dispute with a payment intent should not retrieve the charge');
    };

    const unpaid = stripeEvent('checkout.session.completed', {
        id: 'cs_unpaid',
        object: 'checkout.session',
        mode: 'subscription',
        payment_status: 'unpaid',
        customer: 'cus_a',
        subscription: 'sub_unpaid',
        metadata: { tenant_id: tenantA },
    });
    const unpaidPayload = JSON.stringify(unpaid);
    const unpaidResponse = await postWebhook(
        new Request('https://dev.tevu.app/api/stripe/webhook', {
            method: 'POST',
            headers: { 'stripe-signature': stripe.webhooks.generateTestHeaderString({ payload: unpaidPayload, secret }) },
            body: unpaidPayload,
        }),
        { stripe: client, webhookSecret: secret, getStore: () => store },
    );
    assert.equal(unpaidResponse.status, 200);
    assert.equal(retrieved, null);
    assert.equal(store.rows[0]?.subscription_status, null);

    const paid = stripeEvent('checkout.session.async_payment_succeeded', {
        id: 'cs_paid',
        object: 'checkout.session',
        mode: 'subscription',
        payment_status: 'paid',
        customer: 'cus_a',
        subscription: 'sub_paid',
        metadata: { tenant_id: tenantB },
        client_reference_id: tenantB,
    });
    const paidPayload = JSON.stringify(paid);
    const paidResponse = await postWebhook(
        new Request('https://dev.tevu.app/api/stripe/webhook', {
            method: 'POST',
            headers: { 'stripe-signature': stripe.webhooks.generateTestHeaderString({ payload: paidPayload, secret }) },
            body: paidPayload,
        }),
        { stripe: client, webhookSecret: secret, getStore: () => store },
    );
    assert.equal(paidResponse.status, 200);
    assert.equal(retrieved, 'sub_paid');
    assert.equal(store.rows[0]?.subscription_status, 'active');
    assert.equal(store.rows[0]?.stripe_subscription_id, 'sub_paid');
    assert.equal(store.rows[0]?.stripe_price_id, 'price_fleet');
    assert.equal(store.rows[0]?.trial_ends_at, null);

    client.invoicePayments.list = async (params) => {
        listParams.push(params);
        return {
            object: 'list',
            data: [{ id: 'inpay_1', invoice: 'in_1' }],
            has_more: false,
            url: '/v1/invoice_payments',
        } as Stripe.ApiList<Stripe.InvoicePayment>;
    };
    client.invoices.retrieve = async () =>
        ({
            id: 'in_1',
            parent: {
                type: 'subscription_details',
                subscription_details: { subscription: 'sub_dispute', metadata: { tenant_id: tenantB } },
            },
        }) as unknown as Stripe.Invoice;

    const dispute = stripeEvent('charge.dispute.created', {
        id: 'dp_1',
        object: 'dispute',
        payment_intent: 'pi_dispute',
        charge: 'ch_dispute',
    });
    await applyStripeBillingEvent(stripe.webhooks.constructEvent(JSON.stringify(dispute), stripe.webhooks.generateTestHeaderString({ payload: JSON.stringify(dispute), secret }), secret), {
        stripe: client,
        store,
    });
    assert.equal(listParams[0]?.payment?.type, 'payment_intent');
    assert.equal(listParams[0]?.payment?.payment_intent, 'pi_dispute');
    assert.equal(listParams[0]?.status, 'paid');
    assert.equal(store.rows[0]?.stripe_subscription_id, 'sub_dispute');
    assert.equal(store.rows[0]?.subscription_status, 'active');
});

test('metadata is only a fallback, and risk events walk a missing payment intent back to the charge', async () => {
    const store = memoryStore([billingRow(tenantA), billingRow(tenantB)]);
    const stripe = signingClient();
    const client = billingClientFromStripe(stripe);
    client.subscriptions.retrieve = async (id) => subscriptionFixture({ id, customer: 'cus_unknown', status: 'past_due', metadata: {}, priceId: 'price_enterprise' });
    let chargeLookups = 0;
    client.charges.retrieve = async (id) => {
        chargeLookups += 1;
        assert.equal(id, 'ch_efw');
        return { id, payment_intent: 'pi_efw' } as Stripe.Charge;
    };
    client.invoicePayments.list = async (params) => {
        assert.equal(params.payment?.payment_intent, 'pi_efw');
        return {
            object: 'list',
            data: [{ id: 'inpay_efw', invoice: 'in_efw' }],
            has_more: false,
            url: '/v1/invoice_payments',
        } as Stripe.ApiList<Stripe.InvoicePayment>;
    };
    client.invoices.retrieve = async () =>
        ({
            id: 'in_efw',
            parent: {
                type: 'subscription_details',
                subscription_details: { subscription: 'sub_efw', metadata: null },
            },
        }) as unknown as Stripe.Invoice;

    await applyStripeBillingEvent(
        {
            id: 'evt_metadata',
            type: 'customer.subscription.created',
            data: {
                object: subscriptionFixture({
                    id: 'sub_meta',
                    customer: 'cus_unknown',
                    status: 'trialing',
                    metadata: { tenant_id: tenantB },
                }),
            },
        } as unknown as Stripe.Event,
        { stripe: client, store },
    );
    assert.equal(store.rows[0]?.stripe_subscription_id, null);
    assert.equal(store.rows[1]?.id, tenantB);
    assert.equal(store.rows[1]?.stripe_customer_id, 'cus_unknown');
    assert.equal(store.rows[1]?.stripe_subscription_id, 'sub_meta');

    await applyStripeBillingEvent(
        {
            id: 'evt_customer',
            type: 'customer.updated',
            data: { object: { id: 'cus_linked', object: 'customer', metadata: { tenant_id: tenantA } } },
        } as unknown as Stripe.Event,
        { stripe: client, store },
    );
    assert.equal(store.rows[0]?.stripe_customer_id, 'cus_linked');

    await applyStripeBillingEvent(
        {
            id: 'evt_efw',
            type: 'radar.early_fraud_warning.created',
            data: { object: { id: 'efw_1', object: 'radar.early_fraud_warning', charge: 'ch_efw' } },
        } as unknown as Stripe.Event,
        { stripe: client, store },
    );
    assert.equal(chargeLookups, 1);
    assert.equal(store.rows[1]?.stripe_subscription_id, 'sub_efw');
    assert.equal(store.rows[1]?.subscription_status, 'past_due');
    assert.equal(store.rows[1]?.stripe_customer_id, 'cus_unknown');
});

test('invoice.payment_failed refreshes the subscription and a refund uses the charge payment intent', async () => {
    const store = memoryStore([billingRow(tenantA, { stripe_customer_id: 'cus_a', stripe_subscription_id: 'sub_a' })]);
    const stripe = signingClient();
    const client = billingClientFromStripe(stripe);
    const retrieved: string[] = [];
    client.subscriptions.retrieve = async (id) => {
        retrieved.push(id);
        return subscriptionFixture({ id, customer: 'cus_a', status: 'past_due', metadata: { tenant_id: tenantA } });
    };
    client.charges.retrieve = async () => {
        throw new Error('charge.refunded already carries payment_intent');
    };
    client.invoicePayments.list = async (params) => {
        assert.equal(params.payment?.payment_intent, 'pi_refund');
        return { object: 'list', data: [], has_more: false, url: '/v1/invoice_payments' } as Stripe.ApiList<Stripe.InvoicePayment>;
    };

    await applyStripeBillingEvent(
        {
            id: 'evt_invoice',
            type: 'invoice.payment_failed',
            data: {
                object: {
                    id: 'in_failed',
                    parent: {
                        type: 'subscription_details',
                        subscription_details: { subscription: 'sub_a', metadata: { tenant_id: tenantB } },
                    },
                },
            },
        } as unknown as Stripe.Event,
        { stripe: client, store },
    );
    assert.deepEqual(retrieved, ['sub_a']);
    assert.equal(store.rows[0]?.subscription_status, 'past_due');

    await applyStripeBillingEvent(
        {
            id: 'evt_refund',
            type: 'charge.refunded',
            data: { object: { id: 'ch_refund', object: 'charge', payment_intent: 'pi_refund' } },
        } as unknown as Stripe.Event,
        { stripe: client, store },
    );
    assert.equal(store.rows[0]?.subscription_status, 'past_due');
});

test('webhook route stays public and checkout stays behind sign-in', () => {
    assert.equal(decideAccess({ authenticated: false, role: null, pathname: '/api/stripe/webhook' }).allow, true);
    const checkout = decideAccess({ authenticated: false, role: null, pathname: '/api/stripe/checkout' });
    assert.equal(checkout.allow, false);
    if (!checkout.allow) {
        assert.match(checkout.redirectTo, /^\/auth\/login/);
    }
    assert.equal(decideAccess({ authenticated: true, role: 'driver', pathname: '/api/stripe/checkout' }).allow, true);
    assert.equal(decideAccess({ authenticated: true, role: 'tenant_owner', pathname: '/api/stripe/portal' }).allow, true);
});

test('source does not contain a live Stripe key', () => {
    const liveKey = /[sr]k_live_[0-9A-Za-z]/;
    const files: string[] = [];
    const walk = (dir: string) => {
        for (const entry of readdirSync(dir)) {
            if (entry === 'node_modules' || entry === '.next' || entry === '.git') {
                continue;
            }
            const full = path.join(dir, entry);
            if (statSync(full).isDirectory()) {
                walk(full);
                continue;
            }
            if (/\.(ts|tsx|js|jsx|sql|md|json|example)$/.test(entry) || entry.startsWith('.env')) {
                files.push(full);
            }
        }
    };
    walk(root);
    const offenders = files.filter((file) => liveKey.test(readFileSync(file, 'utf8')));
    assert.deepEqual(offenders, []);
});

test('billing migration lets owners read billing and only the service role write it', async () => {
    const db = new PGlite({ extensions: { pgcrypto } });
    try {
        await db.exec(readSql('supabase/tests/bootstrap_auth_stub.sql'));
        await db.exec(readSql('supabase/migrations/20261217183000_create_tenants.sql'));
        await db.exec(readSql('supabase/migrations/20261218043000_create_user_access.sql'));
        await db.exec(readSql('supabase/migrations/20261219040000_tenant_stripe_billing.sql'));
        await db.exec(readSql('supabase/tests/rls_billing.sql'));

        const tenants = await db.query<{ n: number }>('SELECT count(*)::int AS n FROM public.tenants');
        assert.equal(tenants.rows[0]?.n, 0);
    } finally {
        await db.close();
    }
});
