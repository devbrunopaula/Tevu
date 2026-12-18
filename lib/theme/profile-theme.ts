'use client';

import { createBrowserSupabaseClient } from '@/lib/supabase/client';
import { effectiveTheme, isThemePreference, type ThemePreference } from '@/lib/theme/preference';

let stagedProfileTheme: ThemePreference | null = null;

export function stageProfileTheme(theme: ThemePreference) {
    stagedProfileTheme = theme;
}

export function takeStagedProfileTheme(): ThemePreference | null {
    const theme = stagedProfileTheme;
    stagedProfileTheme = null;
    return theme;
}

export async function loadSignInProfile(userId: string): Promise<{ theme: ThemePreference; isPlatformSuperAdmin: boolean }> {
    const supabase = createBrowserSupabaseClient();
    if (!supabase) {
        return { theme: 'light', isPlatformSuperAdmin: false };
    }

    const { data, error } = await supabase.from('user_profiles').select('theme, is_platform_super_admin').eq('id', userId).maybeSingle();
    if (error) {
        return { theme: 'light', isPlatformSuperAdmin: false };
    }

    return {
        theme: effectiveTheme(data?.theme),
        isPlatformSuperAdmin: data?.is_platform_super_admin === true,
    };
}

export async function loadProfileTheme(): Promise<ThemePreference> {
    const supabase = createBrowserSupabaseClient();
    if (!supabase) {
        return 'light';
    }

    const { data: userData, error: userError } = await supabase.auth.getUser();
    if (userError || !userData.user) {
        return 'light';
    }

    const { data, error } = await supabase.from('user_profiles').select('theme').eq('id', userData.user.id).maybeSingle();
    if (error || !isThemePreference(data?.theme)) {
        return 'light';
    }

    return effectiveTheme(data.theme);
}

export async function saveProfileTheme(theme: ThemePreference): Promise<void> {
    const supabase = createBrowserSupabaseClient();
    if (!supabase) {
        return;
    }

    const { data: userData, error: userError } = await supabase.auth.getUser();
    if (userError || !userData.user) {
        return;
    }

    await supabase.from('user_profiles').update({ theme }).eq('id', userData.user.id);
}
