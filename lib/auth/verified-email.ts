/**
 * Email confirmation gate for workspace onboarding (Phase 1).
 * Pure helpers — no Next.js imports.
 */

export const CONFIRM_EMAIL_PATH = '/auth/signup/confirm-email';

export const EMAIL_VERIFICATION_GATED_PREFIXES = ['/onboarding'] as const;

/** Onboarding APIs that call `requireVerifiedEmailApi` — slug check stays public. */
export const EMAIL_VERIFICATION_GATED_API_PATHS = ['/api/onboarding/workspace', '/api/onboarding/launch', '/api/onboarding/truck-setup'] as const;

export const SIGNUP_EMAIL_SESSION_KEY = 'tevu-signup-email';

export function isEmailVerified(user: { email_confirmed_at?: string | null } | null | undefined): boolean {
    return Boolean(user?.email_confirmed_at);
}

export function normalizeConfirmEmailPath(pathname: string): string {
    const withoutHash = pathname.split('#')[0] ?? pathname;
    const withoutQuery = withoutHash.split('?')[0] ?? withoutHash;
    if (!withoutQuery || withoutQuery === '/') {
        return '/';
    }
    const trimmed = withoutQuery.replace(/\/+$/, '');
    return trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
}

export function isConfirmEmailPath(pathname: string): boolean {
    const path = normalizeConfirmEmailPath(pathname);
    return path === CONFIRM_EMAIL_PATH || path.startsWith(`${CONFIRM_EMAIL_PATH}/`);
}

export function isEmailVerificationGatedPath(pathname: string): boolean {
    const path = normalizeConfirmEmailPath(pathname);
    if (EMAIL_VERIFICATION_GATED_API_PATHS.some((entry) => path === entry || path.startsWith(`${entry}/`))) {
        return true;
    }
    return EMAIL_VERIFICATION_GATED_PREFIXES.some((prefix) => path === prefix || path.startsWith(`${prefix}/`));
}

export function confirmEmailRedirect(email?: string | null): string {
    if (!email?.trim()) {
        return CONFIRM_EMAIL_PATH;
    }
    return `${CONFIRM_EMAIL_PATH}?email=${encodeURIComponent(email.trim())}`;
}

export type VerifiedEmailApiResult = { ok: true } | { ok: false; status: 403; message: string };

export function requireVerifiedEmailUser(user: { email_confirmed_at?: string | null; email?: string | null } | null | undefined): VerifiedEmailApiResult {
    if (!user) {
        return { ok: false, status: 403, message: 'Sign in to continue.' };
    }
    if (!isEmailVerified(user)) {
        return { ok: false, status: 403, message: 'Verify your email before continuing.' };
    }
    return { ok: true };
}