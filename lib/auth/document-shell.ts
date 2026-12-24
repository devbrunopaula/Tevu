import { isProfileLanguage, type ProfileLanguage } from '@/lib/account/settings';
import { DEFAULT_LAYOUT, type LayoutPreferences } from '@/lib/theme/layout';
import { usesDeviceTheme, type ThemePreference } from '@/lib/theme/preference';

export type DocumentColorScheme = 'device' | ThemePreference;

export type DocumentShellAccess = {
    user: { id: string } | null;
    theme: ThemePreference | null;
    hideLeftNav: boolean;
    language: ProfileLanguage;
    layout: LayoutPreferences;
};

export type DocumentShell = {
    colorScheme: DocumentColorScheme;
    initialProfileTheme: ThemePreference | null;
    initialHideLeftNav: boolean;
    initialLanguage: ProfileLanguage | null;
    initialLayout: LayoutPreferences;
};

/**
 * Theme and layout props for the first paint. A missing access record follows
 * the same fallback the shell used when the lookup threw: device theme on
 * signed-out screens, light everywhere else.
 */
export function documentShellFromAccess(pathname: string, access: DocumentShellAccess | null): DocumentShell {
    let colorScheme: DocumentColorScheme = 'light';
    let hideLeftNav = false;
    let language: ProfileLanguage | null = null;
    let layout: LayoutPreferences = DEFAULT_LAYOUT;

    if (!access) {
        colorScheme = usesDeviceTheme(pathname) ? 'device' : 'light';
    } else {
        hideLeftNav = access.user ? access.hideLeftNav : false;
        language = access.user && isProfileLanguage(access.language) ? access.language : null;
        layout = access.layout ?? DEFAULT_LAYOUT;
        if (usesDeviceTheme(pathname) || !access.user) {
            colorScheme = 'device';
        } else {
            colorScheme = access.theme ?? 'light';
        }
    }

    return {
        colorScheme,
        initialProfileTheme: colorScheme === 'device' ? null : colorScheme,
        initialHideLeftNav: hideLeftNav,
        initialLanguage: language,
        initialLayout: layout,
    };
}
