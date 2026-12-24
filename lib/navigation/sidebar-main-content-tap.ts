/** Ignore main-content tap collapse for sidebar chrome and header menu toggles. */
export const SIDEBAR_MAIN_CONTENT_IGNORE_SELECTOR =
    '[data-testid="app-sidebar"], .collapse-icon, [data-sidebar-tap-ignore], [data-testid="sidebar-backdrop"]';

export function shouldListenForMainContentSidebarCollapse(options: {
    hideLeftNav: boolean;
    menu: string;
}): boolean {
    if (options.hideLeftNav || options.menu === 'horizontal') {
        return false;
    }
    return true;
}

export function shouldCollapseSidebarFromMainContentTap(options: {
    sidebarOpen: boolean;
    hideLeftNav: boolean;
    menu: string;
    eventTarget: EventTarget | null;
}): boolean {
    if (!shouldListenForMainContentSidebarCollapse({ hideLeftNav: options.hideLeftNav, menu: options.menu })) {
        return false;
    }
    if (!options.sidebarOpen) {
        return false;
    }
    const target = options.eventTarget;
    if (target != null && typeof target === 'object' && 'closest' in target && typeof (target as Element).closest === 'function') {
        if ((target as Element).closest(SIDEBAR_MAIN_CONTENT_IGNORE_SELECTOR)) {
            return false;
        }
    }
    return true;
}