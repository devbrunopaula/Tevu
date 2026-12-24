'use client';

import { isProfileLanguage } from '@/lib/account/settings';
import { saveAccountPreferences } from '@/lib/account/client-settings';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';
import { layoutFromRow } from '@/lib/theme/layout';
import { effectiveTheme, type ThemePreference } from '@/lib/theme/preference';
import { type AccountShell } from '@/lib/theme/shell';

let stagedShell: AccountShell | null = null;

export function stageSignedInShell(shell: AccountShell) {
    stagedShell = shell;
}

export function takeSignedInShell(): AccountShell | null {
    const shell = stagedShell;
    stagedShell = null;
    return shell;
}

function shellFromSignInRow(
    row: {
        theme?: string | null;
        hide_left_nav?: boolean | null;
        language?: string | null;
        navigation_position?: string | null;
        layout_style?: string | null;
        direction?: string | null;
        navbar_type?: string | null;
        router_transition?: string | null;
        sidebar_idle_seconds?: number | null;
    } | null,
): AccountShell {
    return {
        theme: effectiveTheme(row?.theme),
        hideLeftNav: row?.hide_left_nav === true,
        language: isProfileLanguage(row?.language) ? row.language : 'en',
        layout: layoutFromRow(row),
    };
}

export async function loadSignInProfile(userId: string): Promise<{ shell: AccountShell; isPlatformSuperAdmin: boolean }> {
    const fallback = { shell: shellFromSignInRow(null), isPlatformSuperAdmin: false };
    const supabase = createBrowserSupabaseClient();
    if (!supabase) {
        return fallback;
    }

    const { data, error } = await supabase
        .from('user_profiles')
        .select('theme, hide_left_nav, language, is_platform_super_admin, navigation_position, layout_style, direction, navbar_type, router_transition, sidebar_idle_seconds')
        .eq('id', userId)
        .maybeSingle();
    if (error) {
        return fallback;
    }

    return {
        shell: shellFromSignInRow(data),
        isPlatformSuperAdmin: data?.is_platform_super_admin === true,
    };
}

export async function saveProfileTheme(theme: ThemePreference): Promise<{ ok: true } | { ok: false; error: string }> {
    return saveAccountPreferences({ theme });
}
