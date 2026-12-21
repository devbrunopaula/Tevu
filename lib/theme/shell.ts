import { isProfileLanguage, type ProfileLanguage } from '@/lib/account/settings';
import { DEFAULT_LAYOUT, type LayoutPreferences } from '@/lib/theme/layout';
import { isThemePreference, type ThemePreference } from '@/lib/theme/preference';

export type AccountShell = {
    theme: ThemePreference;
    hideLeftNav: boolean;
    language: ProfileLanguage;
    layout: LayoutPreferences;
};

export type ServerShell = {
    theme: ThemePreference | null;
    hideLeftNav: boolean;
    language: ProfileLanguage | null;
    layout: LayoutPreferences | null;
};

export function defaultAccountShell(): AccountShell {
    return {
        theme: 'light',
        hideLeftNav: false,
        language: 'en',
        layout: DEFAULT_LAYOUT,
    };
}

export function serverShellKey(server: ServerShell): string {
    const layout = server.layout ?? DEFAULT_LAYOUT;
    return [
        server.theme ?? '',
        server.hideLeftNav ? '1' : '0',
        server.language ?? '',
        layout.navigationPosition,
        layout.layoutStyle,
        layout.direction,
        layout.navbarType,
        layout.routerTransition,
        String(layout.sidebarIdleSeconds),
    ].join('|');
}

/**
 * A just-signed-in shell wins over the signed-out layout props. After that,
 * the same server snapshot must not clobber a sidebar or theme the user
 * already applied. A new snapshot (refresh or a later login render) applies.
 */
export function nextAccountShell(input: { staged: AccountShell | null; server: ServerShell; appliedServerKey: string | null }): { shell: AccountShell; rememberServerKey: string } | null {
    const rememberServerKey = serverShellKey(input.server);
    if (input.staged) {
        return { shell: input.staged, rememberServerKey };
    }
    if (input.appliedServerKey === rememberServerKey) {
        return null;
    }
    const theme = input.server.theme && isThemePreference(input.server.theme) ? input.server.theme : 'light';
    const language = input.server.language && isProfileLanguage(input.server.language) ? input.server.language : 'en';
    return {
        shell: { theme, hideLeftNav: input.server.hideLeftNav, language, layout: input.server.layout ?? DEFAULT_LAYOUT },
        rememberServerKey,
    };
}
