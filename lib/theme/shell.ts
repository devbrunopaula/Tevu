import { isProfileLanguage, type ProfileLanguage } from '@/lib/account/settings';
import { isThemePreference, type ThemePreference } from '@/lib/theme/preference';

export type AccountShell = {
    theme: ThemePreference;
    hideLeftNav: boolean;
    language: ProfileLanguage;
};

export type ServerShell = {
    theme: ThemePreference | null;
    hideLeftNav: boolean;
    language: ProfileLanguage | null;
};

export function serverShellKey(server: ServerShell): string {
    return `${server.theme ?? ''}|${server.hideLeftNav ? '1' : '0'}|${server.language ?? ''}`;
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
        shell: { theme, hideLeftNav: input.server.hideLeftNav, language },
        rememberServerKey,
    };
}
