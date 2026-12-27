import { normalizePath } from '@/lib/auth/access';

export const THEME_PREFERENCES = ['light', 'dark', 'system'] as const;

export type ThemePreference = (typeof THEME_PREFERENCES)[number];

/**
 * Signed-out screens. These follow the device color scheme and never read a
 * signed-in user's saved preference.
 */
export const DEVICE_THEME_PATHS = [
    '/home',
    '/auth/login',
    '/auth/boxed-signin',
    '/auth/signup',
    '/auth/signup/confirm-email',
    '/auth/forgot-password',
    '/auth/reset-password',
    '/setup',
] as const;

export function isThemePreference(value: unknown): value is ThemePreference {
    return value === 'light' || value === 'dark' || value === 'system';
}

/**
 * A missing profile value stays unset in the database. Signed-in screens treat
 * that as light, which is the existing default, without writing the row.
 */
export function effectiveTheme(value: string | null | undefined): ThemePreference {
    return isThemePreference(value) ? value : 'light';
}

export function isDarkAppearance(preference: ThemePreference, systemDark: boolean): boolean {
    if (preference === 'dark') {
        return true;
    }
    if (preference === 'light') {
        return false;
    }
    return systemDark;
}

export function usesDeviceTheme(pathname: string): boolean {
    const path = normalizePath(pathname);
    return DEVICE_THEME_PATHS.some((entry) => path === entry || path.startsWith(`${entry}/`));
}

/**
 * Runs before paint. Device and system modes follow the operating system.
 * This script does not read stored preferences.
 */
export const COLOR_SCHEME_BOOT = `(function(){try{var body=document.body;if(!body)return;var root=document.documentElement;var mode=body.getAttribute('data-color-scheme');var dark=mode==='dark'||((mode==='device'||mode==='system')&&window.matchMedia('(prefers-color-scheme: dark)').matches);body.classList.toggle('dark',dark);root.setAttribute('data-mantine-color-scheme',dark?'dark':'light');}catch(e){}})();`;
