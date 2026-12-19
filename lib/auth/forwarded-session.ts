import { APP_ROLES, type AppRole } from '@/lib/auth/access';
import type { LoadedAccount } from '@/lib/auth/account';
import { layoutFromRow, type LayoutPreferences } from '@/lib/theme/layout';
import { isThemePreference, type ThemePreference } from '@/lib/theme/preference';

export const FORWARDED_SESSION_HEADER = 'x-dashve-session';

export type ForwardedSession = {
    userId: string;
    account: LoadedAccount;
    avatarUrl: string | null;
};

const MAX_TEXT = 500;

export function avatarUrlFromMetadata(metadata: unknown): string | null {
    if (!metadata || typeof metadata !== 'object') {
        return null;
    }
    const record = metadata as Record<string, unknown>;
    const candidate = record.avatar_url ?? record.picture;
    if (typeof candidate !== 'string') {
        return null;
    }
    const trimmed = candidate.trim();
    return /^https?:\/\//i.test(trimmed) ? trimmed : null;
}

function isRole(value: unknown): value is AppRole {
    return typeof value === 'string' && (APP_ROLES as readonly string[]).includes(value);
}

function isShortText(value: unknown): value is string {
    return typeof value === 'string' && value.length > 0 && value.length <= MAX_TEXT;
}

function isTheme(value: unknown): value is ThemePreference | null {
    return value === null || isThemePreference(value);
}

function isAccount(value: unknown): value is LoadedAccount {
    if (!value || typeof value !== 'object') {
        return false;
    }
    const account = value as LoadedAccount;
    if (!isRole(account.role) || !isShortText(account.name) || !isShortText(account.email) || !isTheme(account.theme)) {
        return false;
    }
    if (account.tenant === null) {
        return true;
    }
    return Boolean(account.tenant) && isShortText(account.tenant.id) && isShortText(account.tenant.name) && typeof account.tenant.slug === 'string' && account.tenant.slug.length <= MAX_TEXT;
}

export function encodeForwardedSession(session: ForwardedSession): string {
    return encodeURIComponent(JSON.stringify(session));
}

export function decodeForwardedSession(value: string | null | undefined): ForwardedSession | null {
    if (!value || value.length > 8000) {
        return null;
    }
    let parsed: unknown;
    try {
        parsed = JSON.parse(decodeURIComponent(value));
    } catch {
        return null;
    }
    if (!parsed || typeof parsed !== 'object') {
        return null;
    }
    const session = parsed as ForwardedSession;
    if (!isShortText(session.userId) || !isAccount(session.account)) {
        return null;
    }
    if (session.avatarUrl !== null && !(typeof session.avatarUrl === 'string' && /^https?:\/\//i.test(session.avatarUrl) && session.avatarUrl.length <= MAX_TEXT)) {
        return null;
    }
    return {
        userId: session.userId,
        account: {
            ...session.account,
            layout: normalizeLayout(session.account.layout),
        },
        avatarUrl: session.avatarUrl,
    };
}

function normalizeLayout(value: unknown): LayoutPreferences {
    if (!value || typeof value !== 'object') {
        return layoutFromRow(null);
    }
    return layoutFromRow(value as LayoutPreferences);
}
