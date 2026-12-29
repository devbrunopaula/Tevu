export const SETTINGS_NAV_ITEMS = [
    { href: '/settings/account', labelKey: 'account' },
    { href: '/settings/costs', labelKey: 'nav_costs' },
    { href: '/settings/import', labelKey: 'nav_import' },
    { href: '/settings/integrations', labelKey: 'nav_integrations' },
    { href: '/settings/marketplace', labelKey: 'nav_marketplace' },
    { href: '/settings/api', labelKey: 'nav_api' },
    { href: '/settings/dev-tools', labelKey: 'nav_dev_tools', devOnly: true as const },
    { href: '/settings/security', labelKey: 'account_tab_security' },
] as const;

export type SettingsNavItem = (typeof SETTINGS_NAV_ITEMS)[number];

/**
 * Old account-settings URLs land on the matching settings page.
 * Security and API leave the horizontal tabs; every other tab stays on Account.
 */
export function legacyAccountSettingsHref(search: string): string {
    const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
    const tab = (params.get('tab') ?? '').trim().toLowerCase();
    if (tab === 'security' || tab === 'api') {
        params.delete('tab');
        const query = params.toString();
        const path = tab === 'security' ? '/settings/security' : '/settings/api';
        return query ? `${path}?${query}` : path;
    }
    const query = params.toString();
    return query ? `/settings/account?${query}` : '/settings/account';
}

export function searchParamsToQuery(searchParams: Record<string, string | string[] | undefined>): string {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(searchParams)) {
        if (Array.isArray(value)) {
            for (const item of value) {
                params.append(key, item);
            }
        } else if (typeof value === 'string') {
            params.set(key, value);
        }
    }
    return params.toString();
}
