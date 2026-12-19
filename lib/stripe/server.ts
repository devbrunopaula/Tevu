import Stripe from 'stripe';
import type { BillingStripeClient } from '@/lib/stripe/client';
import { BillingConfigError } from '@/lib/stripe/errors';

/** Latest Stripe API version shipped with stripe-node 23.4.0. */
export const STRIPE_API_VERSION = '2026-12-16.endive' as const;

export const TRIAL_PERIOD_DAYS = 14;

/** Dashboard label for this Checkout flow. The suffix is 8 letters. */
export const CHECKOUT_INTEGRATION_IDENTIFIER = 'tevu_saas_billing_k9m2p7qx';

/** Profile page that hosts the subscription tab. Portal and Checkout send users back here. */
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
    const secretKey = process.env.STRIPE_SECRET_KEY?.trim() ?? '';
    assertStripeSecretKey(secretKey);
    return secretKey;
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

/** Empty when the account default portal configuration should be used. */
export function portalConfigurationId(): string | null {
    const configurationId = process.env.STRIPE_PORTAL_CONFIGURATION_ID?.trim() ?? '';
    return configurationId || null;
}

export function billingReturnUrls(origin: string): { successUrl: string; cancelUrl: string; portalReturnUrl: string } {
    const portal = new URL(BILLING_SETTINGS_PATH, origin);
    portal.searchParams.set('tab', 'subscription');
    const success = new URL(portal.toString());
    success.searchParams.set('billing', 'success');
    const cancel = new URL(portal.toString());
    cancel.searchParams.set('billing', 'canceled');
    return {
        successUrl: success.toString(),
        cancelUrl: cancel.toString(),
        portalReturnUrl: portal.toString(),
    };
}

export function buildCheckoutSessionParams(input: {
    customerId: string;
    tenantId: string;
    planTier: PlanTier;
    priceId: string;
    successUrl: string;
    cancelUrl: string;
}): Stripe.Checkout.SessionCreateParams {
    return {
        mode: 'subscription',
        customer: input.customerId,
        client_reference_id: input.tenantId,
        payment_method_collection: 'always',
        line_items: [{ price: input.priceId, quantity: 1 }],
        subscription_data: {
            trial_period_days: TRIAL_PERIOD_DAYS,
            metadata: {
                tenant_id: input.tenantId,
                plan_tier: input.planTier,
            },
        },
        metadata: {
            tenant_id: input.tenantId,
            plan_tier: input.planTier,
        },
        success_url: input.successUrl,
        cancel_url: input.cancelUrl,
        integration_identifier: CHECKOUT_INTEGRATION_IDENTIFIER,
    };
}

export function buildPortalSessionParams(input: { customerId: string; returnUrl: string }): Stripe.BillingPortal.SessionCreateParams {
    const params: Stripe.BillingPortal.SessionCreateParams = {
        customer: input.customerId,
        return_url: input.returnUrl,
    };
    const configuration = portalConfigurationId();
    if (configuration) {
        params.configuration = configuration;
    }
    return params;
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
        },
        checkout: {
            sessions: {
                create: (params, options) => stripe.checkout.sessions.create(params, options),
            },
        },
        billingPortal: {
            sessions: {
                create: (params, options) => stripe.billingPortal.sessions.create(params, options),
            },
        },
        webhooks: {
            constructEvent: (payload, header, secret) => stripe.webhooks.constructEvent(payload, header, secret),
        },
        subscriptions: {
            retrieve: (id, params, options) => stripe.subscriptions.retrieve(id, params, options),
        },
        invoices: {
            retrieve: (id, params, options) => stripe.invoices.retrieve(id, params, options),
        },
        charges: {
            retrieve: (id, params, options) => stripe.charges.retrieve(id, params, options),
        },
        invoicePayments: {
            list: (params, options) => stripe.invoicePayments.list(params, options),
        },
    };
}
