import { CONFIRM_EMAIL_PATH } from '@/lib/auth/verified-email';

/** Where email links land after Supabase `/auth/callback` exchanges the code. */
export const POST_EMAIL_CONFIRM_LANDING_PATH = `${CONFIRM_EMAIL_PATH}?confirmed=1`;

/** Workspace onboarding Step 1 after a short confirmation moment. */
export const ONBOARDING_AFTER_EMAIL_CONFIRM_PATH = '/onboarding';

export const CONFIRM_EMAIL_REDIRECT_DELAY_MS = 1500;

/** Poll + focus recheck while the user waits on the confirm screen. */
export const CONFIRM_EMAIL_VERIFICATION_POLL_MS = 3500;

export function postEmailConfirmationLandingPath(): string {
    return POST_EMAIL_CONFIRM_LANDING_PATH;
}

export function emailConfirmationCallbackUrl(origin: string): string {
    const next = encodeURIComponent(postEmailConfirmationLandingPath());
    return `${origin.replace(/\/$/, '')}/auth/callback?next=${next}`;
}

export function isEmailConfirmRedirectParam(value: string | null | undefined): boolean {
    return value === '1' || value === 'true';
}