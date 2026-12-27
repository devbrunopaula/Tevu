import { isOwnAvatarPath, isProfileCountry, preferencesFromRow, type AccountProfile, type ProfileLanguage } from '@/lib/account/settings';
import { signedAvatarUrl } from '@/lib/account/avatar-url';
import { createClient } from '@/lib/supabase/server';
import type { ThemePreference } from '@/lib/theme/preference';

type ProfileQueryRow = {
    full_name: string | null;
    display_name: string | null;
    email: string | null;
    phone: string | null;
    address: string | null;
    location: string | null;
    city: string | null;
    zip_code: string | null;
    country: string | null;
    company_name: string | null;
    unit_number: string | null;
    trailer_number: string | null;
    avatar_path: string | null;
    theme: string | null;
    language: string | null;
    hide_left_nav: boolean | null;
    email_notifications: boolean | null;
    settlement_alerts: boolean | null;
    compliance_reminders: boolean | null;
    maintenance_reminders: boolean | null;
    navigation_position: string | null;
    layout_style: string | null;
    direction: string | null;
    navbar_type: string | null;
    router_transition: string | null;
    sidebar_idle_seconds: number | null;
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
    const avatarPath = isOwnAvatarPath(userId, row?.avatar_path) ? row.avatar_path : null;
    return {
        userId,
        fullName: text(row?.full_name) || fallback.name,
        displayName: text(row?.display_name),
        email: text(row?.email) || fallback.email,
        phone: text(row?.phone),
        address: text(row?.address),
        city: text(row?.city) || text(row?.location),
        zipCode: text(row?.zip_code),
        country,
        companyName: text(row?.company_name),
        unitNumber: text(row?.unit_number),
        trailerNumber: text(row?.trailer_number),
        avatarPath,
        avatarUrl: avatarPath ? avatarUrl : null,
        ...preferencesFromRow(row, { theme: fallback.theme, language: fallback.language }),
    };
}

export async function loadAccountProfile(userId: string, fallback: AccountProfileFallback): Promise<AccountProfile> {
    try {
        const supabase = createClient();
        const { data, error } = await supabase
            .from('user_profiles')
            .select(
                'full_name, display_name, email, phone, address, location, city, zip_code, country, company_name, unit_number, trailer_number, avatar_path, theme, language, hide_left_nav, email_notifications, settlement_alerts, compliance_reminders, maintenance_reminders, navigation_position, layout_style, direction, navbar_type, router_transition, sidebar_idle_seconds',
            )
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
