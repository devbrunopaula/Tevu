import type { AppRole } from '@/lib/auth/access';
import { canSeeCompanySettings } from '@/lib/account/company-settings';
import { canSeePaymentDetails } from '@/lib/account/settings';

/**
 * Customer-facing subscription copy and button rules.
 * Checkout always opens a new subscription session, so a tenant that already
 * has a subscription changes plans through the billing portal instead.
 */

export const SUBSCRIPTION_PLAN_TIERS = ['solo', 'fleet', 'enterprise'] as const;

export type SubscriptionPlanTier = (typeof SUBSCRIPTION_PLAN_TIERS)[number];

export const ACCOUNT_SETTINGS_TABS = ['personal', 'company', 'payment-details', 'subscription', 'preferences', 'audit-log', 'security'] as const;

export type AccountSettingsTabId = (typeof ACCOUNT_SETTINGS_TABS)[number];

export const SUBSCRIPTION_STATUSES = ['trialing', 'active', 'past_due', 'canceled', 'unpaid', 'incomplete', 'incomplete_expired', 'paused'] as const;

export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number];

export type SubscriptionPlan = {
    tier: SubscriptionPlanTier;
    name: string;
    priceLabel: string;
    monthlyLabel: string;
    checklistHeading: string;
    features: readonly string[];
    highlighted: boolean;
};

export const SUBSCRIPTION_PLANS: readonly SubscriptionPlan[] = [
    {
        tier: 'solo',
        name: 'Solo',
        priceLabel: '$9.99',
        monthlyLabel: '$9.99/mo',
        checklistHeading: "What's included",
        features: ['1 BCO truck & driver', 'Load & settlement import', 'Fuel & IFTA reports', 'Maintenance & DOT alerts'],
        highlighted: false,
    },
    {
        tier: 'fleet',
        name: 'Fleet',
        priceLabel: '$39.99',
        monthlyLabel: '$39.99/mo',
        checklistHeading: 'Everything in Solo plus',
        features: ['Up to 10 trucks & drivers', 'Office staff & dispatcher roles', 'Fleet-wide P&L & load board', 'Centralized document vault'],
        highlighted: true,
    },
    {
        tier: 'enterprise',
        name: 'Enterprise',
        priceLabel: '$99',
        monthlyLabel: '$99/mo',
        checklistHeading: 'Everything in Fleet plus',
        features: ['Unlimited trucks & drivers', 'Multi-office role permissions', 'Priority onboarding & support', 'Dedicated account review'],
        highlighted: false,
    },
];

const PLAN_RANK: Record<SubscriptionPlanTier, number> = {
    solo: 0,
    fleet: 1,
    enterprise: 2,
};

/** Statuses that already have a subscription. A second Checkout session would start another one. */
const MANAGED_STATUSES = new Set<SubscriptionStatus>(['trialing', 'active', 'past_due', 'unpaid', 'paused', 'incomplete']);

export type SubscriptionSnapshot = {
    tenantReady: boolean;
    planTier: SubscriptionPlanTier | null;
    status: SubscriptionStatus | null;
    trialEndsAt: string | null;
    currentPeriodEnd: string | null;
    cancelAtPeriodEnd: boolean;
    hasCustomer: boolean;
};

export const EMPTY_SUBSCRIPTION: SubscriptionSnapshot = {
    tenantReady: true,
    planTier: null,
    status: null,
    trialEndsAt: null,
    currentPeriodEnd: null,
    cancelAtPeriodEnd: false,
    hasCustomer: false,
};

export type BillingPriceIds = Record<SubscriptionPlanTier, string | null | undefined>;

export type BillingRowInput = {
    plan_tier?: string | null;
    stripe_customer_id?: string | null;
    stripe_price_id?: string | null;
    subscription_status?: string | null;
    trial_ends_at?: string | null;
    current_period_end?: string | null;
    cancel_at_period_end?: boolean | null;
};

export type PlanButtonAction = 'none' | 'checkout' | 'portal';

export type PlanButtonState = {
    label: string;
    disabled: boolean;
    action: PlanButtonAction;
    tone: 'current' | 'primary' | 'outline';
};

export type BillingAction = { kind: 'checkout'; planTier: SubscriptionPlanTier } | { kind: 'portal' };

export type BillingReturnNotice = {
    tone: 'success' | 'canceled';
    message: string;
};

export type StatusPill = {
    label: string;
    tone: 'success' | 'warning' | 'danger' | 'neutral';
};

const BILLING_DATE = new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
});

const STATUS_SET = new Set<string>(SUBSCRIPTION_STATUSES);

export function isSubscriptionPlanTier(value: unknown): value is SubscriptionPlanTier {
    return value === 'solo' || value === 'fleet' || value === 'enterprise';
}

export function isSubscriptionStatus(value: unknown): value is SubscriptionStatus {
    return typeof value === 'string' && STATUS_SET.has(value);
}

export function planByTier(tier: SubscriptionPlanTier): SubscriptionPlan {
    const plan = SUBSCRIPTION_PLANS.find((item) => item.tier === tier);
    if (!plan) {
        throw new Error(`Unknown plan tier: ${tier}`);
    }
    return plan;
}

export function planTierFromPriceId(priceId: string | null | undefined, prices: BillingPriceIds): SubscriptionPlanTier | null {
    const id = priceId?.trim() ?? '';
    if (!id) {
        return null;
    }
    for (const tier of SUBSCRIPTION_PLAN_TIERS) {
        const configured = prices[tier]?.trim() ?? '';
        if (configured && configured === id) {
            return tier;
        }
    }
    return null;
}

export function planTierFromBillingRow(row: BillingRowInput, prices: BillingPriceIds): SubscriptionPlanTier | null {
    const fromPrice = planTierFromPriceId(row.stripe_price_id, prices);
    if (fromPrice) {
        return fromPrice;
    }
    if (isSubscriptionPlanTier(row.plan_tier)) {
        return row.plan_tier;
    }
    return null;
}

export function snapshotFromBillingRow(row: BillingRowInput | null, prices: BillingPriceIds, tenantReady = true): SubscriptionSnapshot {
    if (!tenantReady) {
        return { ...EMPTY_SUBSCRIPTION, tenantReady: false };
    }
    if (!row) {
        return { ...EMPTY_SUBSCRIPTION };
    }
    return {
        tenantReady: true,
        planTier: planTierFromBillingRow(row, prices),
        status: isSubscriptionStatus(row.subscription_status) ? row.subscription_status : null,
        trialEndsAt: row.trial_ends_at ?? null,
        currentPeriodEnd: row.current_period_end ?? null,
        cancelAtPeriodEnd: row.cancel_at_period_end === true,
        hasCustomer: Boolean(row.stripe_customer_id?.trim()),
    };
}

export function visibleAccountSettingsTabs(role: AppRole): AccountSettingsTabId[] {
    const billing = canSeePaymentDetails(role);
    const company = canSeeCompanySettings(role);
    return ACCOUNT_SETTINGS_TABS.filter((tab) => {
        if (tab === 'security') {
            return false;
        }
        if (tab === 'payment-details' || tab === 'subscription') {
            return billing;
        }
        if (tab === 'company') {
            return company;
        }
        if (tab === 'audit-log') {
            return role === 'tenant_owner' || role === 'dispatcher' || role === 'platform_super_admin';
        }
        return true;
    });
}

export function resolveAccountSettingsTab(value: string | null | undefined, role: AppRole): AccountSettingsTabId {
    const raw = value?.trim() ?? '';
    const requested = raw === 'home' ? 'personal' : raw;
    const visible = visibleAccountSettingsTabs(role);
    if (visible.includes(requested as AccountSettingsTabId)) {
        return requested as AccountSettingsTabId;
    }
    return 'personal';
}

export function firstQueryValue(value: string | string[] | null | undefined): string | null {
    if (Array.isArray(value)) {
        return value[0]?.trim() || null;
    }
    const trimmed = value?.trim() ?? '';
    return trimmed || null;
}

/**
 * Checkout return hints are not subscription state. Webhooks write the plan.
 */
export function billingReturnNotice(billing: string | null | undefined, checkout: string | null | undefined): BillingReturnNotice | null {
    const value = (firstQueryValue(billing) ?? firstQueryValue(checkout) ?? '').toLowerCase();
    if (value === 'success') {
        return {
            tone: 'success',
            message: 'Checkout finished. Your plan updates here once billing is confirmed.',
        };
    }
    if (value === 'canceled') {
        return {
            tone: 'canceled',
            message: 'Checkout was canceled. No changes were made.',
        };
    }
    return null;
}

export function formatBillingDate(iso: string | null | undefined): string | null {
    if (!iso) {
        return null;
    }
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) {
        return null;
    }
    return BILLING_DATE.format(date);
}

function hasManagedSubscription(snapshot: SubscriptionSnapshot): boolean {
    return snapshot.status !== null && MANAGED_STATUSES.has(snapshot.status);
}

function cardOnFile(snapshot: SubscriptionSnapshot): boolean {
    if (!snapshot.hasCustomer || !snapshot.status) {
        return false;
    }
    return snapshot.status !== 'incomplete' && snapshot.status !== 'incomplete_expired';
}

export function subscriptionHeading(snapshot: SubscriptionSnapshot): string {
    if (!snapshot.planTier || !hasManagedSubscription(snapshot)) {
        return 'No Plan Selected';
    }
    const plan = planByTier(snapshot.planTier);
    return `${plan.name} Plan (${plan.monthlyLabel})`;
}

export function subscriptionDetail(snapshot: SubscriptionSnapshot): string {
    if (!snapshot.tenantReady) {
        return 'Choose a company before starting a plan.';
    }
    const card = cardOnFile(snapshot) ? 'Card on file' : null;
    const join = (lead: string) => (card ? `${lead} · ${card}` : lead);

    if (snapshot.status === 'trialing') {
        const when = formatBillingDate(snapshot.trialEndsAt);
        return join(when ? `Trial ends ${when}` : 'Trial in progress');
    }
    if (snapshot.status === 'active') {
        const when = formatBillingDate(snapshot.currentPeriodEnd);
        if (snapshot.cancelAtPeriodEnd) {
            return join(when ? `Ends ${when}` : 'Ends at the close of this period');
        }
        return join(when ? `Renews ${when}` : 'Renews monthly');
    }
    if (snapshot.status === 'past_due') {
        return join('Payment past due');
    }
    if (snapshot.status === 'unpaid') {
        return join('Payment unpaid');
    }
    if (snapshot.status === 'paused') {
        return join('Plan is paused');
    }
    if (snapshot.status === 'canceled') {
        const when = formatBillingDate(snapshot.currentPeriodEnd);
        return join(when ? `Ended ${when}` : 'This plan has ended');
    }
    if (snapshot.status === 'incomplete') {
        return 'Checkout was not finished.';
    }
    return 'Choose a plan to start your 14-day free trial.';
}

export function subscriptionStatusPill(snapshot: SubscriptionSnapshot): StatusPill {
    if (snapshot.status === 'trialing') {
        return { label: '14-Day Free Trial · Active', tone: 'success' };
    }
    if (snapshot.status === 'active') {
        return { label: 'Active', tone: 'success' };
    }
    if (snapshot.status === 'past_due') {
        return { label: 'Past Due', tone: 'warning' };
    }
    if (snapshot.status === 'unpaid') {
        return { label: 'Unpaid', tone: 'danger' };
    }
    if (snapshot.status === 'paused') {
        return { label: 'Paused', tone: 'warning' };
    }
    if (snapshot.status === 'incomplete') {
        return { label: 'Checkout Incomplete', tone: 'warning' };
    }
    if (snapshot.status === 'canceled' || snapshot.status === 'incomplete_expired') {
        return { label: 'No Active Plan', tone: 'neutral' };
    }
    return { label: 'Start Your 14-Day Free Trial', tone: 'neutral' };
}

function changeLabel(current: SubscriptionPlanTier, target: SubscriptionPlanTier): string {
    const name = planByTier(target).name;
    if (PLAN_RANK[target] > PLAN_RANK[current]) {
        return `Upgrade to ${name}`;
    }
    return `Switch to ${name}`;
}

export function planButtonState(snapshot: SubscriptionSnapshot, tier: SubscriptionPlanTier): PlanButtonState {
    const tone = tier === 'fleet' ? 'primary' : 'outline';
    if (!snapshot.tenantReady) {
        return { label: 'Start 14-Day Trial', disabled: true, action: 'none', tone };
    }

    const managed = hasManagedSubscription(snapshot);
    if (managed && snapshot.planTier === tier) {
        return { label: 'Current Plan', disabled: true, action: 'none', tone: 'current' };
    }
    if (managed && snapshot.planTier) {
        return { label: changeLabel(snapshot.planTier, tier), disabled: false, action: 'portal', tone };
    }
    if (managed) {
        return { label: 'Manage Plan', disabled: false, action: 'portal', tone };
    }
    return { label: 'Start 14-Day Trial', disabled: false, action: 'checkout', tone };
}

export function billingActionForPlan(snapshot: SubscriptionSnapshot, tier: SubscriptionPlanTier): BillingAction | null {
    const state = planButtonState(snapshot, tier);
    if (state.action === 'checkout') {
        return { kind: 'checkout', planTier: tier };
    }
    if (state.action === 'portal') {
        return { kind: 'portal' };
    }
    return null;
}

/**
 * Rewrites provider names out of messages shown on the subscription tab.
 */
export function customerBillingError(status: number, serverMessage: string): string {
    const message = serverMessage.trim();
    if (/customer/i.test(message)) {
        return 'No billing profile exists yet. Start a plan before managing billing.';
    }
    if (/stripe/i.test(message) || status >= 500 || !message) {
        return 'Billing could not be opened. Try again in a moment.';
    }
    return message;
}

export async function openBillingSession(action: BillingAction, fetchImpl: typeof fetch = fetch): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
    const path = action.kind === 'checkout' ? '/api/stripe/checkout' : '/api/stripe/portal';
    let response: Response;
    try {
        response = await fetchImpl(path, {
            method: 'POST',
            headers: action.kind === 'checkout' ? { 'content-type': 'application/json' } : undefined,
            body: action.kind === 'checkout' ? JSON.stringify({ planTier: action.planTier }) : undefined,
        });
    } catch {
        return { ok: false, error: 'Billing could not be opened. Try again in a moment.' };
    }

    let payload: unknown = null;
    try {
        payload = await response.json();
    } catch {
        payload = null;
    }
    const record = payload && typeof payload === 'object' ? (payload as { url?: unknown; error?: unknown }) : {};
    if (!response.ok) {
        const message = typeof record.error === 'string' ? record.error : '';
        return { ok: false, error: customerBillingError(response.status, message) };
    }
    if (typeof record.url !== 'string' || !record.url.startsWith('https://')) {
        return { ok: false, error: 'Billing could not be opened. Try again in a moment.' };
    }
    return { ok: true, url: record.url };
}
