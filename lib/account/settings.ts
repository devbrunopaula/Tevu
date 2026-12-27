import type { AppRole } from '@/lib/auth/access';
import { clampSidebarIdleSeconds } from '@/lib/navigation/sidebar-idle';
import { isLayoutDirection, isLayoutStyle, isNavbarType, isNavigationPosition, isRouterTransition, layoutFromRow, type LayoutPreferences } from '@/lib/theme/layout';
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
    displayName: string;
    phone: string;
    address: string;
    city: string;
    zipCode: string;
    country: string;
    companyName: string;
    unitNumber: string;
    trailerNumber: string;
};

export type PreferenceSettings = LayoutPreferences & {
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
    display_name: string | null;
    phone: string | null;
    address: string | null;
    location: string | null;
    city: string | null;
    zip_code: string | null;
    country: string;
    company_name: string | null;
    unit_number: string | null;
    trailer_number: string | null;
};

export type PreferenceRowUpdate = {
    theme?: ThemePreference;
    language?: ProfileLanguage;
    hide_left_nav?: boolean;
    email_notifications?: boolean;
    settlement_alerts?: boolean;
    compliance_reminders?: boolean;
    maintenance_reminders?: boolean;
    navigation_position?: LayoutPreferences['navigationPosition'];
    layout_style?: LayoutPreferences['layoutStyle'];
    direction?: LayoutPreferences['direction'];
    navbar_type?: LayoutPreferences['navbarType'];
    router_transition?: LayoutPreferences['routerTransition'];
    sidebar_idle_seconds?: number;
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
        navigation_position?: string | null;
        layout_style?: string | null;
        direction?: string | null;
        navbar_type?: string | null;
        router_transition?: string | null;
        sidebar_idle_seconds?: number | null;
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
        ...layoutFromRow(row),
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
        row.display_name === expected.display_name &&
        row.phone === expected.phone &&
        row.address === expected.address &&
        row.location === expected.location &&
        row.city === expected.city &&
        row.zip_code === expected.zip_code &&
        row.country === expected.country &&
        row.company_name === expected.company_name &&
        row.unit_number === expected.unit_number &&
        row.trailer_number === expected.trailer_number
    );
}

export function profilePayload(input: ProfileSettings): Result<ProfileRowUpdate> {
    const fullName = input.fullName.trim();
    const displayName = input.displayName.trim();
    const phone = input.phone.trim();
    const address = input.address.trim();
    const city = input.city.trim();
    const zipCode = input.zipCode.trim();
    const country = input.country.trim();
    const companyName = input.companyName.trim();
    const unitNumber = input.unitNumber.trim();
    const trailerNumber = input.trailerNumber.trim();

    if (!fullName || fullName.length > 120) {
        return { ok: false, error: 'Enter a full name of 120 characters or fewer.' };
    }
    if (displayName.length > 120) {
        return { ok: false, error: 'Display name must be 120 characters or fewer.' };
    }
    if (!PHONE.test(phone)) {
        return { ok: false, error: 'Enter a phone number using digits and + ( ) . - only.' };
    }
    if (address.length > 240) {
        return { ok: false, error: 'Address must be 240 characters or fewer.' };
    }
    if (city.length > 120) {
        return { ok: false, error: 'City must be 120 characters or fewer.' };
    }
    if (zipCode.length > 20) {
        return { ok: false, error: 'Zip code must be 20 characters or fewer.' };
    }
    if (!isProfileCountry(country)) {
        return { ok: false, error: 'Choose a country.' };
    }
    if (companyName.length > 160) {
        return { ok: false, error: 'Company name must be 160 characters or fewer.' };
    }
    if (unitNumber.length > 40) {
        return { ok: false, error: 'Unit number must be 40 characters or fewer.' };
    }
    if (trailerNumber.length > 40) {
        return { ok: false, error: 'Trailer number must be 40 characters or fewer.' };
    }

    const storedCity = blankToNull(city);
    return {
        ok: true,
        value: {
            full_name: fullName,
            display_name: blankToNull(displayName),
            phone: blankToNull(formatProfilePhone(phone)),
            address: blankToNull(address),
            city: storedCity,
            location: storedCity,
            zip_code: blankToNull(zipCode),
            country,
            company_name: blankToNull(companyName),
            unit_number: blankToNull(unitNumber),
            trailer_number: blankToNull(trailerNumber),
        },
    };
}

export function preferencePatch(input: Partial<PreferenceSettings>): Result<PreferenceRowUpdate> {
    const value: PreferenceRowUpdate = {};

    if ('theme' in input) {
        if (!isThemePreference(input.theme)) {
            return { ok: false, error: 'Choose Light, Dark, or System.' };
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

    if ('navigationPosition' in input) {
        if (!isNavigationPosition(input.navigationPosition)) {
            return { ok: false, error: 'Choose a navigation position.' };
        }
        value.navigation_position = input.navigationPosition;
    }
    if ('layoutStyle' in input) {
        if (!isLayoutStyle(input.layoutStyle)) {
            return { ok: false, error: 'Choose a layout style.' };
        }
        value.layout_style = input.layoutStyle;
    }
    if ('direction' in input) {
        if (!isLayoutDirection(input.direction)) {
            return { ok: false, error: 'Choose a direction.' };
        }
        value.direction = input.direction;
    }
    if ('navbarType' in input) {
        if (!isNavbarType(input.navbarType)) {
            return { ok: false, error: 'Choose a navbar type.' };
        }
        value.navbar_type = input.navbarType;
    }
    if ('routerTransition' in input) {
        if (!isRouterTransition(input.routerTransition)) {
            return { ok: false, error: 'Choose a router transition.' };
        }
        value.router_transition = input.routerTransition;
    }
    if ('sidebarIdleSeconds' in input) {
        if (typeof input.sidebarIdleSeconds !== 'number' || !Number.isInteger(input.sidebarIdleSeconds)) {
            return { ok: false, error: 'Enter idle seconds between 5 and 600.' };
        }
        if (input.sidebarIdleSeconds < 5 || input.sidebarIdleSeconds > 600) {
            return { ok: false, error: 'Enter idle seconds between 5 and 600.' };
        }
        value.sidebar_idle_seconds = input.sidebarIdleSeconds;
    }

    return { ok: true, value };
}

export function accountDataExport(profile: AccountProfile) {
    return {
        profile: {
            fullName: profile.fullName,
            displayName: profile.displayName,
            email: profile.email,
            phone: profile.phone,
            address: profile.address,
            city: profile.city,
            zipCode: profile.zipCode,
            country: profile.country,
            companyName: profile.companyName,
            unitNumber: profile.unitNumber,
            trailerNumber: profile.trailerNumber,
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
            navigationPosition: profile.navigationPosition,
            layoutStyle: profile.layoutStyle,
            direction: profile.direction,
            navbarType: profile.navbarType,
            routerTransition: profile.routerTransition,
        },
    };
}
