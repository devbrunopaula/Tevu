import { CONFIRM_EMAIL_PATH } from '@/lib/auth/verified-email';

/** Default `next` on /auth/callback for signup confirmation links. */
export const EMAIL_CONFIRM_CALLBACK_NEXT_PATH = '/onboarding';

/** @deprecated Confirm-email interstitial; callback now lands on resume path directly. */
export const POST_EMAIL_CONFIRM_LANDING_PATH = `${CONFIRM_EMAIL_PATH}?confirmed=1`;

/** Workspace onboarding after account verify (resume path base). */
export const ONBOARDING_AFTER_EMAIL_CONFIRM_PATH = '/onboarding';

export const CONFIRM_EMAIL_REDIRECT_DELAY_MS = 1500;

/** Poll + focus recheck while the user waits on the confirm screen. */
export const CONFIRM_EMAIL_VERIFICATION_POLL_MS = 3500;

export function postEmailConfirmationLandingPath(): string {
    return POST_EMAIL_CONFIRM_LANDING_PATH;
}

export function legacyConfirmInterstitialPath(): string {
    return postEmailConfirmationLandingPath();
}

export function emailConfirmationCallbackUrl(origin: string): string {
    const next = encodeURIComponent(EMAIL_CONFIRM_CALLBACK_NEXT_PATH);
    return `${origin.replace(/\/$/, '')}/auth/callback?next=${next}`;
}

export function isEmailConfirmRedirectParam(value: string | null | undefined): boolean {
    return value === '1' || value === 'true';
}