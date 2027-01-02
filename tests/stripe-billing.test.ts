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
import { postWebhook, type BillingActor } from '../lib/stripe/handlers';
import { assertStripeSecretKey, billingClientFromStripe, billingReturnUrls, createStripeClient, isStripeTestKey } from '../lib/stripe/server';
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

test('billing settings URLs land on the profile subscription and payment tabs', () => {
    const urls = billingReturnUrls('https://dev.tevu.app');
    assert.equal(urls.subscriptionUrl, 'https://dev.tevu.app/users/profile?tab=subscription');
    assert.equal(urls.paymentDetailsUrl, 'https://dev.tevu.app/users/profile?tab=payment-details');
    assert.equal(urls.successUrl, 'https://dev.tevu.app/users/profile?tab=subscription&billing=success');
    assert.equal(urls.cancelUrl, 'https://dev.tevu.app/users/profile?tab=subscription&billing=canceled');
    assert.equal(urls.subscriptionUrl.includes('/users/user-account-settings'), false);
});

test('hosted checkout and the customer portal routes are removed', () => {
    assert.equal(statSync(path.join(root, 'app/api/stripe/checkout/route.ts'), { throwIfNoEntry: false }), undefined);
    assert.equal(statSync(path.join(root, 'app/api/stripe/portal/route.ts'), { throwIfNoEntry: false }), undefined);
    const handlers = readFileSync(path.join(root, 'lib/stripe/handlers.ts'), 'utf8');
    assert.equal(handlers.includes('postCheckout'), false);
    assert.equal(handlers.includes('postPortal'), false);
    assert.equal(handlers.includes('billingPortal'), false);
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

test('webhook routes stay public and billing overview stays behind sign-in', () => {
    assert.equal(decideAccess({ authenticated: false, role: null, pathname: '/api/stripe/webhook' }).allow, true);
    assert.equal(decideAccess({ authenticated: false, role: null, pathname: '/api/webhooks/stripe' }).allow, true);
    const overview = decideAccess({ authenticated: false, role: null, pathname: '/api/billing/overview' });
    assert.equal(overview.allow, false);
    if (!overview.allow) {
        assert.match(overview.redirectTo, /^\/auth\/login/);
    }
    assert.equal(decideAccess({ authenticated: true, role: 'tenant_owner', pathname: '/api/billing/overview' }).allow, true);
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
        await db.exec(readSql('supabase/migrations/20270103180000_in_app_tenant_billing.sql'));
        await db.exec(readSql('supabase/tests/rls_billing.sql'));

        const tenants = await db.query<{ n: number }>('SELECT count(*)::int AS n FROM public.tenants');
        assert.equal(tenants.rows[0]?.n, 0);
    } finally {
        await db.close();
    }
});

test('billing migration adds billing:read without recreating the scopes check', async () => {
    const db = new PGlite({ extensions: { pgcrypto } });
    try {
        await db.exec(readSql('supabase/tests/bootstrap_auth_stub.sql'));
        await db.exec(readSql('supabase/migrations/20261217183000_create_tenants.sql'));
        await db.exec(readSql('supabase/migrations/20261218043000_create_user_access.sql'));
        await db.exec(readSql('supabase/migrations/20261219040000_tenant_stripe_billing.sql'));
        await db.exec(`
            CREATE TABLE public.api_keys (
              id integer PRIMARY KEY,
              scopes text[] NOT NULL,
              CONSTRAINT api_keys_scopes_check CHECK (
                cardinality(scopes) BETWEEN 1 AND 3
                AND scopes <@ ARRAY['loads:read', 'audit:read', 'contacts:write']::text[]
              )
            );
            INSERT INTO public.api_keys (id, scopes) VALUES (1, ARRAY['contacts:write']);
        `);
        await db.exec(readSql('supabase/migrations/20270103180000_in_app_tenant_billing.sql'));

        const scopes = await db.query<{ scope: string }>('SELECT scope FROM public.api_scopes ORDER BY scope');
        const allowed = scopes.rows.map((row) => row.scope);
        assert.ok(allowed.includes('audit:read'));
        assert.ok(allowed.includes('contacts:write'));
        assert.ok(allowed.includes('billing:read'));
        assert.ok(allowed.includes('loads:read'));

        const checks = await db.query<{ n: number }>(
            "SELECT count(*)::int AS n FROM pg_constraint WHERE conname = 'api_keys_scopes_check'",
        );
        assert.equal(checks.rows[0]?.n, 0);

        await db.exec("INSERT INTO public.api_keys (id, scopes) VALUES (2, ARRAY['billing:read', 'contacts:write', 'audit:read'])");
        await assert.rejects(() => db.exec("INSERT INTO public.api_keys (id, scopes) VALUES (3, ARRAY['billing:write'])"));
    } finally {
        await db.close();
    }
});

test('billing migration inserts billing:read when api_scopes already exists', async () => {
    const db = new PGlite({ extensions: { pgcrypto } });
    try {
        await db.exec(readSql('supabase/tests/bootstrap_auth_stub.sql'));
        await db.exec(readSql('supabase/migrations/20261217183000_create_tenants.sql'));
        await db.exec(readSql('supabase/migrations/20261218043000_create_user_access.sql'));
        await db.exec(readSql('supabase/migrations/20261219040000_tenant_stripe_billing.sql'));
        await db.exec(`
            CREATE TABLE public.api_scopes (
              scope text PRIMARY KEY CHECK (char_length(scope) BETWEEN 3 AND 64),
              description text
            );
            INSERT INTO public.api_scopes (scope, description)
            VALUES ('contacts:read', 'Read company contacts'), ('contacts:write', 'Delete company contacts');
            CREATE TABLE public.api_keys (
              id integer PRIMARY KEY,
              scopes text[] NOT NULL
            );
            CREATE FUNCTION public.validate_api_key_scopes()
            RETURNS trigger
            LANGUAGE plpgsql
            SET search_path = ''
            AS $$
            BEGIN
              RETURN NEW;
            END;
            $$;
            CREATE TRIGGER trg_api_keys_validate_scopes
              BEFORE INSERT OR UPDATE OF scopes ON public.api_keys
              FOR EACH ROW
              EXECUTE FUNCTION public.validate_api_key_scopes();
        `);
        await db.exec(readSql('supabase/migrations/20270103180000_in_app_tenant_billing.sql'));

        const scopes = await db.query<{ scope: string }>('SELECT scope FROM public.api_scopes ORDER BY scope');
        const allowed = scopes.rows.map((row) => row.scope);
        assert.ok(allowed.includes('billing:read'));
        assert.ok(allowed.includes('contacts:read'));
        assert.ok(allowed.includes('contacts:write'));

        const checks = await db.query<{ n: number }>(
            "SELECT count(*)::int AS n FROM pg_constraint WHERE conname = 'api_keys_scopes_check'",
        );
        assert.equal(checks.rows[0]?.n, 0);

        await db.exec("INSERT INTO public.api_keys (id, scopes) VALUES (1, ARRAY['billing:read', 'contacts:write'])");
        await assert.rejects(() => db.exec("INSERT INTO public.api_keys (id, scopes) VALUES (2, ARRAY['billing:write'])"));
    } finally {
        await db.close();
    }
});
