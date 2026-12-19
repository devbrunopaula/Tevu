import { isOwnAvatarPath, isProfileCountry, isProfileLanguage, type AccountProfile, type ProfileLanguage } from '@/lib/account/settings';
import { signedAvatarUrl } from '@/lib/account/avatar-url';
import { createClient } from '@/lib/supabase/server';
import { effectiveTheme, type ThemePreference } from '@/lib/theme/preference';

type ProfileQueryRow = {
    full_name: string | null;
    email: string | null;
    phone: string | null;
    address: string | null;
    location: string | null;
    country: string | null;
    avatar_path: string | null;
    theme: string | null;
    language: string | null;
    hide_left_nav: boolean | null;
    email_notifications: boolean | null;
    settlement_alerts: boolean | null;
    compliance_reminders: boolean | null;
    maintenance_reminders: boolean | null;
};

export type AccountProfileFallback = {
    name: string;
    email: string;
    theme: ThemePreference | null;
    avatarUrl: string | null;
    hideLeftNav: boolean;
    language: ProfileLanguage;
};

function text(value: string | null | undefined): string {
    return value?.trim() ?? '';
}

export function profileFromRow(userId: string, row: ProfileQueryRow | null, fallback: AccountProfileFallback, avatarUrl: string | null): AccountProfile {
    const country = isProfileCountry(row?.country) ? row.country : 'United States';
    const language = isProfileLanguage(row?.language) ? row.language : fallback.language;
    const avatarPath = isOwnAvatarPath(userId, row?.avatar_path) ? row.avatar_path : null;
    return {
        userId,
        fullName: text(row?.full_name) || fallback.name,
        email: text(row?.email) || fallback.email,
        phone: text(row?.phone),
        address: text(row?.address),
        location: text(row?.location),
        country,
        avatarPath,
        avatarUrl: avatarPath ? avatarUrl : null,
        theme: effectiveTheme(row?.theme ?? fallback.theme),
        language,
        hideLeftNav: row?.hide_left_nav === true,
        emailNotifications: row?.email_notifications !== false,
        settlementAlerts: row?.settlement_alerts !== false,
        complianceReminders: row?.compliance_reminders !== false,
        maintenanceReminders: row?.maintenance_reminders === true,
    };
}

export async function loadAccountProfile(userId: string, fallback: AccountProfileFallback): Promise<AccountProfile> {
    try {
        const supabase = createClient();
        const { data, error } = await supabase
            .from('user_profiles')
            .select('full_name, email, phone, address, location, country, avatar_path, theme, language, hide_left_nav, email_notifications, settlement_alerts, compliance_reminders, maintenance_reminders')
            .eq('id', userId)
            .maybeSingle();
        if (error) {
            return profileFromRow(userId, null, fallback, fallback.avatarUrl);
        }
        const row = (data as ProfileQueryRow | null) ?? null;
        const avatarUrl = row?.avatar_path ? await signedAvatarUrl(userId, row.avatar_path) : null;
        return profileFromRow(userId, row, fallback, avatarUrl ?? fallback.avatarUrl);
    } catch {
        return profileFromRow(userId, null, fallback, fallback.avatarUrl);
    }
}
