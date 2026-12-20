import type { SubscriptionPlanTier } from '@/lib/billing/subscription';

export type OnboardingPlanCard = {
    tier: SubscriptionPlanTier;
    name: string;
    price: string;
    period: string;
    features: readonly string[];
    highlighted: boolean;
    badge?: string;
};

/** User-facing onboarding plan copy (no internal jargon). */
export const ONBOARDING_PLAN_CARDS: readonly OnboardingPlanCard[] = [
    {
        tier: 'solo',
        name: 'Solo',
        price: '$9.99',
        period: '/monthly',
        features: ['1 truck · Full TMS & IFTA', 'Rate-con & POD capture'],
        highlighted: false,
    },
    {
        tier: 'fleet',
        name: 'Fleet',
        price: '$39.99',
        period: '/monthly',
        badge: 'Most popular',
        features: ['Unlimited trucks & team roles', 'Dispatch, Accounting & Driver views'],
        highlighted: true,
    },
    {
        tier: 'enterprise',
        name: 'Enterprise',
        price: '$99.00',
        period: '/monthly',
        features: ['Multi-company workspace switching', 'Priority support & custom limits'],
        highlighted: false,
    },
];

export const ONBOARDING_PLAN_CTA = 'Start 14-Day Free Trial';
export const ONBOARDING_BILLING_CAPTION = 'No charge today. Billing starts after 14 days unless you cancel.';