import { safeNextPath } from '@/lib/auth/access';
import { ONBOARDING_AFTER_EMAIL_CONFIRM_PATH, postEmailConfirmationLandingPath } from '@/lib/auth/confirm-email-auto-redirect';

const EMAIL_OTP_TYPES = ['signup', 'email', 'recovery', 'invite', 'magiclink', 'email_change'] as const;

export type EmailOtpCallbackType = (typeof EMAIL_OTP_TYPES)[number];

export function parseEmailOtpCallbackType(value: string | null | undefined): EmailOtpCallbackType | null {
    if (!value) {
        return null;
    }
    return (EMAIL_OTP_TYPES as readonly string[]).includes(value) ? (value as EmailOtpCallbackType) : null;
}

export function isEmailConfirmationCallbackNext(next: string): boolean {
    const safe = safeNextPath(next, '');
    if (!safe) {
        return false;
    }
    if (safe === ONBOARDING_AFTER_EMAIL_CONFIRM_PATH) {
        return true;
    }
    if (safe === postEmailConfirmationLandingPath()) {
        return true;
    }
    return safe.startsWith('/auth/signup/confirm-email');
}

export function resolveAuthCallbackSuccessRedirect(nextParam: string | null | undefined): string {
    const next = safeNextPath(nextParam);
    if (isEmailConfirmationCallbackNext(next)) {
        return postEmailConfirmationLandingPath();
    }
    return next;
}

export function emailConfirmationFailureLoginPath(): string {
    return `/auth/login?confirmed=1&next=${encodeURIComponent(ONBOARDING_AFTER_EMAIL_CONFIRM_PATH)}`;
}

export function genericAuthCallbackFailureLoginPath(): string {
    return '/auth/login?error=auth_callback';
}

export function resolveAuthCallbackFailureRedirect(
    nextParam: string | null | undefined,
    options: { attemptedEmailConfirmation: boolean },
): string {
    const next = safeNextPath(nextParam);
    if (options.attemptedEmailConfirmation || isEmailConfirmationCallbackNext(next)) {
        return emailConfirmationFailureLoginPath();
    }
    return genericAuthCallbackFailureLoginPath();
}

export function isLoginEmailConfirmedParam(value: string | null | undefined): boolean {
    return value === '1' || value === 'true';
}