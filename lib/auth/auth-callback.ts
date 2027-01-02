import { safeNextPath } from '@/lib/auth/access';
import {
    legacyConfirmInterstitialPath,
    ONBOARDING_AFTER_EMAIL_CONFIRM_PATH,
} from '@/lib/auth/confirm-email-auto-redirect';
import { confirmEmailExpiredPath, isAllowlistedEmailConfirmNext } from '@/lib/auth/onboarding-resume';
import { CONFIRM_EMAIL_PATH } from '@/lib/auth/verified-email';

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
    if (isAllowlistedEmailConfirmNext(safe)) {
        return true;
    }
    if (safe === ONBOARDING_AFTER_EMAIL_CONFIRM_PATH || safe.startsWith(`${ONBOARDING_AFTER_EMAIL_CONFIRM_PATH}?`)) {
        return true;
    }
    if (safe === legacyConfirmInterstitialPath()) {
        return true;
    }
    if (safe.startsWith(CONFIRM_EMAIL_PATH)) {
        return true;
    }
    return false;
}

/** Non-email success redirects; email confirm success is resolved in the callback route with account state. */
export function resolveAuthCallbackSuccessRedirect(nextParam: string | null | undefined): string {
    const next = safeNextPath(nextParam);
    if (isEmailConfirmationCallbackNext(next)) {
        return ONBOARDING_AFTER_EMAIL_CONFIRM_PATH;
    }
    return next;
}

export function emailConfirmationFailureLoginPath(): string {
    return confirmEmailExpiredPath();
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
