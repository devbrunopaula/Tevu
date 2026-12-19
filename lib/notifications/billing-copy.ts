import { formatBillingDate, planByTier, planTierFromPriceId, type BillingPriceIds, type SubscriptionPlanTier } from '@/lib/billing/subscription';
import { TRIAL_PERIOD_DAYS } from '@/lib/stripe/server';
import { SUBSCRIPTION_HREF, trialDaysRemaining, trialEndingIsDue, type NotificationType } from '@/lib/notifications/presentation';

export type NotificationDraft = {
    tenantId: string;
    type: NotificationType;
    title: string;
    body: string;
    href: string | null;
    dedupeKey: string;
    userId?: string | null;
    senderId?: string | null;
};

export type BillingSnapshot = {
    status: string | null;
    priceId: string | null;
    trialEndsAt: string | null;
    subscriptionId: string | null;
};

const PLAN_RANK: Record<SubscriptionPlanTier, number> = {
    solo: 0,
    fleet: 1,
    enterprise: 2,
};

function customerCopy(title: string, body: string): { title: string; body: string } {
    if (/stripe/i.test(title) || /stripe/i.test(body)) {
        throw new Error('Notification copy is not customer-safe.');
    }
    return { title, body };
}

export function configuredPlanPrices(): BillingPriceIds {
    return {
        solo: process.env.STRIPE_PRICE_SOLO,
        fleet: process.env.STRIPE_PRICE_FLEET,
        enterprise: process.env.STRIPE_PRICE_ENTERPRISE,
    };
}

export function trialEndingDraft(input: {
    tenantId: string;
    subscriptionId: string | null;
    priceId: string | null;
    trialEndsAt: string;
    now: number;
    prices?: BillingPriceIds;
}): NotificationDraft | null {
    if (!trialEndingIsDue('trialing', input.trialEndsAt, input.now)) {
        return null;
    }
    const days = trialDaysRemaining(input.trialEndsAt, input.now);
    const title = days <= 0 ? 'Free trial ends today' : days === 1 ? 'Free trial ends in 1 day' : `Free trial ends in ${days} days`;
    const tier = planTierFromPriceId(input.priceId, input.prices ?? configuredPlanPrices());
    const planName = tier ? planByTier(tier).name : null;
    const when = formatBillingDate(input.trialEndsAt);
    const body = planName
        ? `Your ${planName} free trial ends on ${when ?? 'the end date'}. Upgrade now to keep your account active.`
        : `Your free trial ends on ${when ?? 'the end date'}. Upgrade now to keep your account active.`;
    const copy = customerCopy(title, body);
    const subscriptionKey = input.subscriptionId?.trim() || input.tenantId;
    return {
        tenantId: input.tenantId,
        type: 'trial_ending',
        title: copy.title,
        body: copy.body,
        href: SUBSCRIPTION_HREF,
        dedupeKey: `trial-ending:${subscriptionKey}:${input.trialEndsAt}`,
    };
}

export function billingTransitionNotifications(input: { tenantId: string; subscriptionId: string; previous: BillingSnapshot; next: BillingSnapshot; prices?: BillingPriceIds }): NotificationDraft[] {
    const prices = input.prices ?? configuredPlanPrices();
    const drafts: NotificationDraft[] = [];
    const nextTrial = input.next.trialEndsAt;
    const startedTrial = input.next.status === 'trialing' && Boolean(nextTrial) && (input.previous.status !== 'trialing' || input.previous.trialEndsAt !== nextTrial);

    if (startedTrial && nextTrial) {
        const when = formatBillingDate(nextTrial);
        const copy = customerCopy(`${TRIAL_PERIOD_DAYS}-day free trial started`, when ? `Welcome to Tevu! Your free trial runs through ${when}.` : 'Welcome to Tevu! Your free trial is active.');
        drafts.push({
            tenantId: input.tenantId,
            type: 'trial_started',
            title: copy.title,
            body: copy.body,
            href: null,
            dedupeKey: `trial-started:${input.subscriptionId}:${nextTrial}`,
        });
    }

    const previousPrice = input.previous.priceId;
    const nextPrice = input.next.priceId;
    if (!previousPrice || !nextPrice || previousPrice === nextPrice) {
        return drafts;
    }
    const from = planTierFromPriceId(previousPrice, prices);
    const to = planTierFromPriceId(nextPrice, prices);
    if (!from || !to || from === to) {
        return drafts;
    }

    const fromPlan = planByTier(from);
    const toPlan = planByTier(to);
    if (PLAN_RANK[to] > PLAN_RANK[from]) {
        const copy = customerCopy(`Plan upgraded to ${toPlan.name}`, `Your subscription is now active on ${toPlan.name} (${toPlan.monthlyLabel}).`);
        drafts.push({
            tenantId: input.tenantId,
            type: 'plan_upgraded',
            title: copy.title,
            body: copy.body,
            href: SUBSCRIPTION_HREF,
            dedupeKey: `plan-upgraded:${input.subscriptionId}:${previousPrice}:${nextPrice}`,
        });
        return drafts;
    }

    const copy = customerCopy(`Plan switched to ${toPlan.name} (${toPlan.monthlyLabel})`, `Your subscription changed from ${fromPlan.name} to ${toPlan.name}. Your new plan is active now.`);
    drafts.push({
        tenantId: input.tenantId,
        type: 'plan_switched',
        title: copy.title,
        body: copy.body,
        href: SUBSCRIPTION_HREF,
        dedupeKey: `plan-switched:${input.subscriptionId}:${previousPrice}:${nextPrice}`,
    });
    return drafts;
}
