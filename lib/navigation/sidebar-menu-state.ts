/**
 * Accordion: opening one section closes any other (matches pre-PR Vristo behavior).
 */
export function toggleSidebarMenuSection(currentMenu: string, value: string): string {
    return currentMenu === value ? '' : value;
}

/** Parent row highlight when the section is open or the route is under Settings. */
export function settingsNavParentActive(currentMenu: string, pathname: string): boolean {
    return currentMenu === 'settings' || pathname === '/settings' || pathname.startsWith('/settings/');
}

/** Submenu panel visibility — accordion state only (matches dev / main). */
export function settingsSubmenuAnimateHeight(currentMenu: string): 'auto' | 0 {
    return currentMenu === 'settings' ? 'auto' : 0;
}

export function settingsChevronCollapsed(currentMenu: string): boolean {
    return currentMenu !== 'settings';
}