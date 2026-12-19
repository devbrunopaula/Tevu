import type { AppRole } from '@/lib/auth/access';
import { effectiveTheme, isThemePreference, type ThemePreference } from '@/lib/theme/preference';

export const AVATAR_BUCKET = 'avatars';
export const AVATAR_MAX_BYTES = 5 * 1024 * 1024;
export const AVATAR_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const PROFILE_LANGUAGES = ['en', 'pt', 'es'] as const;
export const PROFILE_COUNTRIES = ['United States', 'Canada', 'Brazil', 'Mexico', 'Norway', 'India', 'Japan', 'China'] as const;
export const SIGNED_AVATAR_SECONDS = 600;

export type AvatarMimeType = (typeof AVATAR_MIME_TYPES)[number];
export type ProfileLanguage = (typeof PROFILE_LANGUAGES)[number];
export type ProfileCountry = (typeof PROFILE_COUNTRIES)[number];

export type ProfileSettings = {
    fullName: string;
    phone: string;
    address: string;
    location: string;
    country: string;
};

export type PreferenceSettings = {
    theme: ThemePreference;
    language: ProfileLanguage;
    hideLeftNav: boolean;
    emailNotifications: boolean;
    settlementAlerts: boolean;
    complianceReminders: boolean;
    maintenanceReminders: boolean;
};

export type AccountProfile = ProfileSettings &
    PreferenceSettings & {
        userId: string;
        email: string;
        avatarPath: string | null;
        avatarUrl: string | null;
    };

export type ProfileRowUpdate = {
    full_name: string;
    phone: string | null;
    address: string | null;
    location: string | null;
    country: string;
};

export type PreferenceRowUpdate = {
    theme?: ThemePreference;
    language?: ProfileLanguage;
    hide_left_nav?: boolean;
    email_notifications?: boolean;
    settlement_alerts?: boolean;
    compliance_reminders?: boolean;
    maintenance_reminders?: boolean;
};

type Ok<T> = { ok: true; value: T };
type Err = { ok: false; error: string };
type Result<T> = Ok<T> | Err;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PHONE = /^[0-9+().\-\s]{0,40}$/;

const LANGUAGE_LABELS: Record<ProfileLanguage, string> = {
    en: 'English',
    pt: 'Português',
    es: 'Español',
};

export function languageLabel(language: ProfileLanguage): string {
    return LANGUAGE_LABELS[language];
}

export function isProfileLanguage(value: unknown): value is ProfileLanguage {
    return value === 'en' || value === 'pt' || value === 'es';
}

export function isProfileCountry(value: unknown): value is ProfileCountry {
    return typeof value === 'string' && (PROFILE_COUNTRIES as readonly string[]).includes(value);
}

export function canSeePaymentDetails(role: AppRole): boolean {
    return role === 'tenant_owner' || role === 'platform_super_admin';
}

export function initialsFromName(name: string): string {
    const parts = name.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) {
        return '?';
    }
    if (parts.length === 1) {
        return parts[0].slice(0, 2).toUpperCase();
    }
    return `${parts[0][0] ?? ''}${parts[1][0] ?? ''}`.toUpperCase();
}

function isUuid(value: string): boolean {
    return UUID.test(value);
}

export function avatarExtension(contentType: string): 'jpg' | 'png' | 'webp' | null {
    if (contentType === 'image/jpeg' || contentType === 'image/jpg') {
        return 'jpg';
    }
    if (contentType === 'image/png') {
        return 'png';
    }
    if (contentType === 'image/webp') {
        return 'webp';
    }
    return null;
}

export function avatarContentType(extension: string): AvatarMimeType | null {
    if (extension === 'jpg' || extension === 'jpeg') {
        return 'image/jpeg';
    }
    if (extension === 'png') {
        return 'image/png';
    }
    if (extension === 'webp') {
        return 'image/webp';
    }
    return null;
}

export function contentTypeFromFileName(name: string): AvatarMimeType | null {
    const extension = name.split('.').pop()?.toLowerCase() ?? '';
    return avatarContentType(extension);
}

/**
 * The only object a person may store is `{userId}/avatar.{ext}` in the private
 * avatars bucket. Anything else, including another user's folder or a `..`
 * segment, is rejected before the upload starts.
 */
export function avatarObjectPath(userId: string, contentType: string): string | null {
    const extension = avatarExtension(contentType);
    if (!isUuid(userId) || !extension) {
        return null;
    }
    return `${userId.toLowerCase()}/avatar.${extension}`;
}

export function isOwnAvatarPath(userId: string, path: string | null | undefined): path is string {
    if (!path || !isUuid(userId)) {
        return false;
    }
    const normalizedUser = userId.toLowerCase();
    return path === `${normalizedUser}/avatar.jpg` || path === `${normalizedUser}/avatar.jpeg` || path === `${normalizedUser}/avatar.png` || path === `${normalizedUser}/avatar.webp`;
}

export function validateAvatarUpload(input: { userId: string; contentType: string; size: number }): Result<{ path: string; contentType: AvatarMimeType }> {
    const contentType = avatarContentType(avatarExtension(input.contentType) ?? '') ?? (input.contentType as AvatarMimeType);
    const extension = avatarExtension(input.contentType);
    if (!extension || !AVATAR_MIME_TYPES.includes(contentType)) {
        return { ok: false, error: 'Choose a JPEG, PNG, or WebP image.' };
    }
    if (!Number.isFinite(input.size) || input.size <= 0) {
        return { ok: false, error: 'Choose a JPEG, PNG, or WebP image.' };
    }
    if (input.size > AVATAR_MAX_BYTES) {
        return { ok: false, error: 'Photo must be 5 MB or smaller.' };
    }
    const path = avatarObjectPath(input.userId, input.contentType);
    if (!path || !isOwnAvatarPath(input.userId, path)) {
        return { ok: false, error: 'Could not store this photo.' };
    }
    return { ok: true, value: { path, contentType: avatarContentType(extension) as AvatarMimeType } };
}

function blankToNull(value: string): string | null {
    const trimmed = value.trim();
    return trimmed ? trimmed : null;
}

/**
 * Standard US display: `(555) 123-4567`.
 * Ten digits, or eleven digits that start with `1` / `+1`, are formatted.
 * Anything else (short numbers, other country codes) is kept as typed.
 */
export function formatProfilePhone(input: string): string {
    const trimmed = input.trim();
    if (!trimmed) {
        return '';
    }
    const digits = trimmed.replace(/\D/g, '');
    const national = digits.length === 11 && digits.startsWith('1') ? digits.slice(1) : digits;
    if (national.length === 10 && (digits.length === 10 || digits.length === 11)) {
        return `(${national.slice(0, 3)}) ${national.slice(3, 6)}-${national.slice(6)}`;
    }
    return trimmed;
}

export function preferencesFromRow(
    row: {
        theme?: string | null;
        language?: string | null;
        hide_left_nav?: boolean | null;
        email_notifications?: boolean | null;
        settlement_alerts?: boolean | null;
        compliance_reminders?: boolean | null;
        maintenance_reminders?: boolean | null;
    } | null | undefined,
    fallback: { theme: ThemePreference | null; language: ProfileLanguage },
): PreferenceSettings {
    return {
        theme: effectiveTheme(row?.theme ?? fallback.theme),
        language: isProfileLanguage(row?.language) ? row.language : fallback.language,
        hideLeftNav: row?.hide_left_nav === true,
        emailNotifications: row?.email_notifications !== false,
        settlementAlerts: row?.settlement_alerts !== false,
        complianceReminders: row?.compliance_reminders !== false,
        maintenanceReminders: row?.maintenance_reminders === true,
    };
}

export function savedPreferenceMatches(expected: PreferenceRowUpdate, row: Partial<PreferenceRowUpdate> | null | undefined): boolean {
    if (!row) {
        return false;
    }
    return (Object.keys(expected) as (keyof PreferenceRowUpdate)[]).every((key) => row[key] === expected[key]);
}

export function savedProfileMatches(expected: ProfileRowUpdate, row: Partial<ProfileRowUpdate> | null | undefined): boolean {
    if (!row) {
        return false;
    }
    return (
        row.full_name === expected.full_name &&
        row.phone === expected.phone &&
        row.address === expected.address &&
        row.location === expected.location &&
        row.country === expected.country
    );
}

export function profilePayload(input: ProfileSettings): Result<ProfileRowUpdate> {
    const fullName = input.fullName.trim();
    const phone = input.phone.trim();
    const address = input.address.trim();
    const location = input.location.trim();
    const country = input.country.trim();

    if (!fullName || fullName.length > 120) {
        return { ok: false, error: 'Enter a full name of 120 characters or fewer.' };
    }
    if (!PHONE.test(phone)) {
        return { ok: false, error: 'Enter a phone number using digits and + ( ) . - only.' };
    }
    if (address.length > 240) {
        return { ok: false, error: 'Address must be 240 characters or fewer.' };
    }
    if (location.length > 120) {
        return { ok: false, error: 'Location must be 120 characters or fewer.' };
    }
    if (!isProfileCountry(country)) {
        return { ok: false, error: 'Choose a country.' };
    }

    return {
        ok: true,
        value: {
            full_name: fullName,
            phone: blankToNull(formatProfilePhone(phone)),
            address: blankToNull(address),
            location: blankToNull(location),
            country,
        },
    };
}

export function preferencePatch(input: Partial<PreferenceSettings>): Result<PreferenceRowUpdate> {
    const value: PreferenceRowUpdate = {};

    if ('theme' in input) {
        if (!isThemePreference(input.theme)) {
            return { ok: false, error: 'Choose Light or Dark.' };
        }
        value.theme = input.theme;
    }
    if ('language' in input) {
        if (!isProfileLanguage(input.language)) {
            return { ok: false, error: 'Choose English, Português, or Español.' };
        }
        value.language = input.language;
    }
    const flags = [
        ['hideLeftNav', 'hide_left_nav'],
        ['emailNotifications', 'email_notifications'],
        ['settlementAlerts', 'settlement_alerts'],
        ['complianceReminders', 'compliance_reminders'],
        ['maintenanceReminders', 'maintenance_reminders'],
    ] as const;
    for (const [source, column] of flags) {
        if (source in input) {
            const flag = input[source];
            if (typeof flag !== 'boolean') {
                return { ok: false, error: 'That preference could not be saved.' };
            }
            value[column] = flag;
        }
    }

    return { ok: true, value };
}

export function accountDataExport(profile: AccountProfile) {
    return {
        profile: {
            fullName: profile.fullName,
            email: profile.email,
            phone: profile.phone,
            address: profile.address,
            location: profile.location,
            country: profile.country,
            avatarPath: profile.avatarPath,
        },
        preferences: {
            theme: profile.theme,
            language: profile.language,
            hideLeftNav: profile.hideLeftNav,
            emailNotifications: profile.emailNotifications,
            settlementAlerts: profile.settlementAlerts,
            complianceReminders: profile.complianceReminders,
            maintenanceReminders: profile.maintenanceReminders,
        },
    };
}
