/**
 * Resume signup / onboarding at the first incomplete step (never back to account credentials).
 */

import { type AppRole, canAccessPath, homeForRole, safeNextPath } from '@/lib/auth/access';
import { confirmEmailRedirect } from '@/lib/auth/verified-email';
import { firstIncompleteOnboardingPath, type OnboardingDraftAnswers } from '@/lib/onboarding/draft';

export const EMAIL_CONFIRMED_QUERY = 'emailConfirmed';
export const EMAIL_CONFIRMED_QUERY_VALUE = '1';

export const SIGNUP_CONFIRM_ERROR_QUERY = 'error';
export const SIGNUP_CONFIRM_ERROR_EXPIRED = 'expired_link';

/** Paths allowed as `next` on /auth/callback for signup email confirmation. */
export const EMAIL_CONFIRM_CALLBACK_NEXT_PREFIXES = ['/onboarding', '/auth/signup/confirm-email'] as const;

export type OnboardingResumeInput = {
    role: AppRole;
    emailVerified: boolean;
    /** When false for tenant_owner, user still owes launch onboarding. */
    onboardingLaunchCompleted: boolean;
    userEmail?: string | null;
    /** Pre-tenant draft from onboarding_drafts; used when role is unassigned. */
    onboardingDraft?: { answers: OnboardingDraftAnswers; currentStep?: 'workspace' | 'setup' | 'launch' } | null;
};

export function isAllowlistedEmailConfirmNext(path: string): boolean {
    const safe = safeNextPath(path, '');
    if (!safe) {
        return false;
    }
    return EMAIL_CONFIRM_CALLBACK_NEXT_PREFIXES.some((prefix) => safe === prefix || safe.startsWith(`${prefix}?`) || safe.startsWith(`${prefix}/`));
}

export function resolveOnboardingResumePath(input: OnboardingResumeInput): string {
    if (!input.emailVerified) {
        return confirmEmailRedirect(input.userEmail);
    }
    if (input.role === 'unassigned') {
        if (input.onboardingDraft?.answers) {
            return firstIncompleteOnboardingPath(input.onboardingDraft.answers, input.onboardingDraft.currentStep);
        }
        return '/onboarding';
    }
    if (input.role === 'tenant_owner' && !input.onboardingLaunchCompleted) {
        return '/onboarding/launch';
    }
    if (input.role === 'platform_super_admin') {
        return '/admin';
    }
    return homeForRole(input.role);
}

export function withEmailConfirmedQuery(path: string): string {
    const safe = safeNextPath(path);
    const url = new URL(safe, 'http://resume.local');
    url.searchParams.set(EMAIL_CONFIRMED_QUERY, EMAIL_CONFIRMED_QUERY_VALUE);
    return `${url.pathname}${url.search}`;
}

export function postEmailConfirmationResumePath(role: AppRole, onboardingLaunchCompleted: boolean): string {
    return withEmailConfirmedQuery(
        resolveOnboardingResumePath({
            role,
            emailVerified: true,
            onboardingLaunchCompleted,
        }),
    );
}

export type AuthenticatedEntryInput = {
    nextPath: string | null | undefined;
    role: AppRole;
    emailVerified: boolean;
    onboardingLaunchCompleted: boolean;
    userEmail?: string | null;
    onboardingDraft?: OnboardingResumeInput['onboardingDraft'];
};

/**
 * After sign-in or email confirmation: honor a safe explicit `next`, otherwise resume onboarding.
 */
export function resolveAuthenticatedEntryPath(input: AuthenticatedEntryInput): string {
    if (!input.emailVerified) {
        return confirmEmailRedirect(input.userEmail);
    }

    const requested = safeNextPath(input.nextPath);
    const genericHome = input.nextPath == null || input.nextPath.trim() === '' || requested === '/';

    if (!genericHome && canAccessPath(input.role, requested.split('?')[0] ?? requested)) {
        return requested;
    }

    return resolveOnboardingResumePath({
        role: input.role,
        emailVerified: true,
        onboardingLaunchCompleted: input.onboardingLaunchCompleted,
        userEmail: input.userEmail,
        onboardingDraft: input.onboardingDraft,
    });
}

export function confirmEmailExpiredPath(email?: string | null): string {
    const base = '/auth/signup/confirm-email';
    const url = new URL(base, 'http://resume.local');
    url.searchParams.set(SIGNUP_CONFIRM_ERROR_QUERY, SIGNUP_CONFIRM_ERROR_EXPIRED);
    if (email?.trim()) {
        url.searchParams.set('email', email.trim());
    }
    return `${url.pathname}${url.search}`;
}