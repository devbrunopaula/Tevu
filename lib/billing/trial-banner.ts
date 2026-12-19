import type { AppRole } from '@/lib/auth/access';
import { planByTier, type SubscriptionPlanTier, type SubscriptionSnapshot, type SubscriptionStatus } from '@/lib/billing/subscription';

/** Profile → Subscription. Customer copy never names the payment provider. */
export const TRIAL_BANNER_UPGRADE_HREF = '/users/profile?tab=subscription';

/** Ending-soon treatment starts when this many days, or fewer, remain. */
export const TRIAL_ENDING_SOON_DAYS = 3;

const DAY_MS = 86_400_000;

export type TrialBannerSurface = 'desktop' | 'mobile';

export type TrialBannerModel = {
    planName: string | null;
    daysLeft: number | null;
    urgent: boolean;
    desktopLabel: string;
    mobileLabel: string;
    upgradeHref: typeof TRIAL_BANNER_UPGRADE_HREF;
};

/** BCO tenant owners and platform super admins. Company drivers and office staff stay hidden. */
export function canSeeTrialBanner(role: AppRole): boolean {
    return role === 'tenant_owner' || role === 'platform_super_admin';
}

/**
 * Whole days remaining until trial_ends_at.
 * A partial day still counts as a day left. A date already passed stays at 0
 * while the tenant is still trialing, so the last day reads "0 days left".
 */
export function trialDaysRemaining(trialEndsAt: string | null | undefined, now: Date = new Date()): number | null {
    if (!trialEndsAt) {
        return null;
    }
    const end = new Date(trialEndsAt);
    if (Number.isNaN(end.getTime())) {
        return null;
    }
    const remaining = end.getTime() - now.getTime();
    if (remaining <= 0) {
        return 0;
    }
    return Math.ceil(remaining / DAY_MS);
}

function dayCount(days: number): string {
    return `${days} ${days === 1 ? 'day' : 'days'}`;
}

export function trialBannerLabel(input: { planName: string | null; daysLeft: number | null; urgent: boolean; surface: TrialBannerSurface }): string {
    const plan = input.planName?.trim() || null;
    if (input.daysLeft === null) {
        return plan ? `${plan} Trial` : 'Trial';
    }
    const count = dayCount(input.daysLeft);
    if (input.surface === 'mobile' && input.urgent) {
        return plan ? `${plan} trial ends in ${count}` : `Trial ends in ${count}`;
    }
    return plan ? `${plan} Trial · ${count} left` : `Trial · ${count} left`;
}

/**
 * Visible only while the tenant subscription is trialing, and only for a
 * BCO tenant owner or a platform super admin.
 */
export function trialBannerModel(input: { role: AppRole; status: SubscriptionStatus | null; planTier: SubscriptionPlanTier | null; trialEndsAt: string | null; now?: Date }): TrialBannerModel | null {
    if (input.status !== 'trialing' || !canSeeTrialBanner(input.role)) {
        return null;
    }
    const planName = input.planTier ? planByTier(input.planTier).name : null;
    const daysLeft = trialDaysRemaining(input.trialEndsAt, input.now);
    const urgent = daysLeft !== null && daysLeft <= TRIAL_ENDING_SOON_DAYS;
    return {
        planName,
        daysLeft,
        urgent,
        desktopLabel: trialBannerLabel({ planName, daysLeft, urgent, surface: 'desktop' }),
        mobileLabel: trialBannerLabel({ planName, daysLeft, urgent, surface: 'mobile' }),
        upgradeHref: TRIAL_BANNER_UPGRADE_HREF,
    };
}

export function trialBannerFromSnapshot(role: AppRole, snapshot: SubscriptionSnapshot, now?: Date): TrialBannerModel | null {
    return trialBannerModel({
        role,
        status: snapshot.status,
        planTier: snapshot.planTier,
        trialEndsAt: snapshot.trialEndsAt,
        now,
    });
}
