import type { TranslateVars } from '@/i18n';
import { translateKnown } from '@/lib/i18n/known-copy';
import { formatBillingDate, planButtonState, planByTier, subscriptionHeading, subscriptionStatusPill, type SubscriptionPlanTier, type SubscriptionSnapshot } from '@/lib/billing/subscription';

export type CopyFn = (key: string, vars?: TranslateVars) => string;

const DATE_LOCALE: Record<string, string> = {
    pt: 'pt-BR',
    es: 'es',
};

function cardOnFile(snapshot: SubscriptionSnapshot): boolean {
    if (!snapshot.hasCustomer || !snapshot.status) {
        return false;
    }
    return snapshot.status !== 'incomplete' && snapshot.status !== 'incomplete_expired';
}

export function localizedBillingDate(iso: string | null | undefined, locale: string): string | null {
    if (!DATE_LOCALE[locale]) {
        return formatBillingDate(iso);
    }
    if (!iso) {
        return null;
    }
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) {
        return null;
    }
    return new Intl.DateTimeFormat(DATE_LOCALE[locale], {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        timeZone: 'UTC',
    }).format(date);
}

export function localizedSubscriptionHeading(snapshot: SubscriptionSnapshot, t: CopyFn): string {
    if (subscriptionHeading(snapshot) === 'No Plan Selected' || !snapshot.planTier) {
        return t('subscription_no_plan');
    }
    const plan = planByTier(snapshot.planTier);
    return t('subscription_plan_heading', { plan: t(`plan_name_${plan.tier}`), price: plan.priceLabel });
}

export function localizedSubscriptionDetail(snapshot: SubscriptionSnapshot, t: CopyFn, locale: string): string {
    if (!snapshot.tenantReady) {
        return t('subscription_choose_company');
    }
    const withCard = (lead: string) => (cardOnFile(snapshot) ? t('subscription_detail_card', { lead }) : lead);
    const when = (iso: string | null) => localizedBillingDate(iso, locale);

    if (snapshot.status === 'trialing') {
        const date = when(snapshot.trialEndsAt);
        return withCard(date ? t('subscription_trial_ends', { date }) : t('subscription_trial_in_progress'));
    }
    if (snapshot.status === 'active') {
        const date = when(snapshot.currentPeriodEnd);
        if (snapshot.cancelAtPeriodEnd) {
            return withCard(date ? t('subscription_ends', { date }) : t('subscription_ends_period'));
        }
        return withCard(date ? t('subscription_renews', { date }) : t('subscription_renews_monthly'));
    }
    if (snapshot.status === 'past_due') {
        return withCard(t('subscription_past_due'));
    }
    if (snapshot.status === 'unpaid') {
        return withCard(t('subscription_unpaid'));
    }
    if (snapshot.status === 'paused') {
        return withCard(t('subscription_paused'));
    }
    if (snapshot.status === 'canceled') {
        const date = when(snapshot.currentPeriodEnd);
        return withCard(date ? t('subscription_ended', { date }) : t('subscription_plan_ended'));
    }
    if (snapshot.status === 'incomplete') {
        return t('subscription_checkout_unfinished');
    }
    return t('subscription_choose_plan');
}

export function localizedStatusLabel(snapshot: SubscriptionSnapshot, t: CopyFn): string {
    return translateKnown(t, subscriptionStatusPill(snapshot).label);
}

export function localizedPlanButtonLabel(snapshot: SubscriptionSnapshot, tier: SubscriptionPlanTier, t: CopyFn, opening: boolean): string {
    if (opening) {
        return t('billing_opening');
    }
    return translateKnown(t, planButtonState(snapshot, tier).label);
}

export function localizedBillingMessage(message: string, t: CopyFn): string {
    return translateKnown(t, message);
}
