import Stripe from 'stripe';
import type { BillingStripeClient } from '@/lib/stripe/client';
import { BillingConfigError } from '@/lib/stripe/errors';

/** Latest Stripe API version shipped with stripe-node 23.4.0. */
export const STRIPE_API_VERSION = '2026-12-16.endive' as const;

export const TRIAL_PERIOD_DAYS = 14;

/** Profile page that hosts the subscription tab. */
export const BILLING_SETTINGS_PATH = '/users/profile';

export const PLAN_TIERS = ['solo', 'fleet', 'enterprise'] as const;

export type PlanTier = (typeof PLAN_TIERS)[number];

export const PLAN_PRICE_ENV = {
    solo: 'STRIPE_PRICE_SOLO',
    fleet: 'STRIPE_PRICE_FLEET',
    enterprise: 'STRIPE_PRICE_ENTERPRISE',
} as const satisfies Record<PlanTier, string>;

const TEST_KEY_PREFIXES = ['rk_test_', 'sk_test_'] as const;
const LIVE_KEY_PREFIXES = ['rk_live_', 'sk_live_'] as const;

/**
 * True when the key is a Stripe test-mode secret (`rk_test_` or `sk_test_`).
 * Does not read the environment. Live keys are never test keys.
 */
export function isStripeTestKey(key: string): boolean {
    const trimmed = key.trim();
    return TEST_KEY_PREFIXES.some((prefix) => trimmed.startsWith(prefix));
}

function isLiveSecretKey(key: string): boolean {
    return LIVE_KEY_PREFIXES.some((prefix) => key.startsWith(prefix));
}

/**
 * Test mode is the default so dev.tevu.app cannot charge live cards.
 * A live key is accepted only when STRIPE_ALLOW_LIVE_MODE is exactly "true".
 */
export function assertStripeSecretKey(key: string): void {
    const trimmed = key.trim();
    if (!trimmed) {
        throw new BillingConfigError('STRIPE_SECRET_KEY is not set.');
    }
    if (isStripeTestKey(trimmed)) {
        return;
    }
    if (isLiveSecretKey(trimmed) && process.env.STRIPE_ALLOW_LIVE_MODE === 'true') {
        return;
    }
    if (isLiveSecretKey(trimmed)) {
        throw new BillingConfigError(
            'Refusing a live Stripe key. STRIPE_SECRET_KEY must start with rk_test_ or sk_test_ unless STRIPE_ALLOW_LIVE_MODE is exactly "true". dev.tevu.app must stay in test mode.',
        );
    }
    throw new BillingConfigError('STRIPE_SECRET_KEY must be a Stripe restricted test key (rk_test_) or a test secret key (sk_test_).');
}

export function readStripeSecretKey(): string {
    const secretKey = process.env.STRIPE_SECRET_KEY?.trim() || process.env.TEVU_DEV_STRIPE_SECRET_KEY?.trim() || '';
    assertStripeSecretKey(secretKey);
    return secretKey;
}

export function readStripePublishableKey(): string {
    const key =
        process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY?.trim() ||
        process.env.TEVU_DEV_STRIPE_PUBLISHABLE_KEY?.trim() ||
        process.env.STRIPE_PUBLISHABLE_KEY?.trim() ||
        '';
    if (!key) {
        throw new BillingConfigError('Stripe publishable key is not set.');
    }
    if (key.startsWith('pk_live_') && process.env.STRIPE_ALLOW_LIVE_MODE !== 'true') {
        throw new BillingConfigError('Refusing a live Stripe publishable key. Use a pk_test_ key on this deployment.');
    }
    if (!key.startsWith('pk_test_') && !(key.startsWith('pk_live_') && process.env.STRIPE_ALLOW_LIVE_MODE === 'true')) {
        throw new BillingConfigError('Stripe publishable key must start with pk_test_.');
    }
    return key;
}

export function readWebhookSecret(): string {
    const secret = process.env.STRIPE_WEBHOOK_SECRET?.trim() ?? '';
    if (!secret) {
        throw new BillingConfigError('STRIPE_WEBHOOK_SECRET is not set.');
    }
    return secret;
}

export function isPlanTier(value: unknown): value is PlanTier {
    return value === 'solo' || value === 'fleet' || value === 'enterprise';
}

export function priceIdForPlan(planTier: PlanTier): string {
    const envName = PLAN_PRICE_ENV[planTier];
    const priceId = process.env[envName]?.trim() ?? '';
    if (!priceId) {
        throw new BillingConfigError(`${envName} is not set.`);
    }
    return priceId;
}

export function billingReturnUrls(origin: string): { successUrl: string; cancelUrl: string; subscriptionUrl: string; paymentDetailsUrl: string } {
    const subscription = new URL(BILLING_SETTINGS_PATH, origin);
    subscription.searchParams.set('tab', 'subscription');
    const success = new URL(subscription.toString());
    success.searchParams.set('billing', 'success');
    const cancel = new URL(subscription.toString());
    cancel.searchParams.set('billing', 'canceled');
    const payment = new URL(BILLING_SETTINGS_PATH, origin);
    payment.searchParams.set('tab', 'payment-details');
    return {
        successUrl: success.toString(),
        cancelUrl: cancel.toString(),
        subscriptionUrl: subscription.toString(),
        paymentDetailsUrl: payment.toString(),
    };
}

export function yearlyPriceIdForPlan(planTier: PlanTier): string | null {
    const envName = `${PLAN_PRICE_ENV[planTier]}_YEARLY`;
    const priceId = process.env[envName]?.trim() ?? '';
    return priceId || null;
}

export function yearlyPricesExist(): boolean {
    return PLAN_TIERS.every((tier) => Boolean(yearlyPriceIdForPlan(tier)));
}

/**
 * A client instance. Never assigns a global API key.
 * Call this with a key that has already passed assertStripeSecretKey, or let it check.
 */
export function createStripeClient(secretKey: string): Stripe {
    assertStripeSecretKey(secretKey);
    return new Stripe(secretKey, {
        apiVersion: STRIPE_API_VERSION,
    });
}

let cachedClient: Stripe | undefined;
let cachedKey: string | undefined;

export function getStripe(): Stripe {
    const secretKey = readStripeSecretKey();
    if (!cachedClient || cachedKey !== secretKey) {
        cachedClient = createStripeClient(secretKey);
        cachedKey = secretKey;
    }
    return cachedClient;
}

export function billingClientFromStripe(stripe: Stripe): BillingStripeClient {
    return {
        customers: {
            create: (params, options) => stripe.customers.create(params, options),
            retrieve: (id, params, options) => stripe.customers.retrieve(id, params, options),
            update: (id, params, options) => stripe.customers.update(id, params, options),
        },
        webhooks: {
            constructEvent: (payload, header, secret) => stripe.webhooks.constructEvent(payload, header, secret),
        },
        subscriptions: {
            retrieve: (id, params, options) => stripe.subscriptions.retrieve(id, params, options),
            create: (params, options) => stripe.subscriptions.create(params, options),
            update: (id, params, options) => stripe.subscriptions.update(id, params, options),
        },
        invoices: {
            retrieve: (id, params, options) => stripe.invoices.retrieve(id, params, options),
            list: (params, options) => stripe.invoices.list(params, options),
            createPreview: (params, options) => stripe.invoices.createPreview(params, options),
        },
        setupIntents: {
            create: (params, options) => stripe.setupIntents.create(params, options),
        },
        paymentMethods: {
            list: (params, options) => stripe.paymentMethods.list(params, options),
            retrieve: (id, params, options) => stripe.paymentMethods.retrieve(id, params, options),
            detach: (id, params, options) => stripe.paymentMethods.detach(id, params, options),
            attach: (id, params, options) => stripe.paymentMethods.attach(id, params, options),
        },
        charges: {
            retrieve: (id, params, options) => stripe.charges.retrieve(id, params, options),
        },
        invoicePayments: {
            list: (params, options) => stripe.invoicePayments.list(params, options),
        },
    };
}
