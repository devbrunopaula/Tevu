export const SIDEBAR_SCROLL_COLLAPSE_EVENT_TYPES = new Set(['scroll', 'wheel', 'touchmove']);

export function isSidebarScrollCollapseEvent(eventType: string): boolean {
    return SIDEBAR_SCROLL_COLLAPSE_EVENT_TYPES.has(eventType);
}

/**
 * Auto-close navigation collapses on scroll/wheel/touchmove while expanded.
 * Scroll never expands the sidebar.
 */
export function shouldCollapseSidebarOnPageScroll(options: {
    autoCloseEnabled: boolean;
    sidebarExpanded: boolean;
    manualPinnedCollapsed: boolean;
    eventType: string;
    eventTarget?: EventTarget | null;
    isInsideSidebarNav?: (target: EventTarget | null) => boolean;
}): boolean {
    if (!options.autoCloseEnabled || !options.sidebarExpanded) {
        return false;
    }
    const insideSidebar = options.isInsideSidebarNav?.(options.eventTarget ?? null) ?? false;
    if (insideSidebar) {
        return false;
    }
    return isSidebarScrollCollapseEvent(options.eventType);
}

/** Hover / pointer-enter expand is blocked until the user explicitly opens the sidebar again. */
export function shouldAllowSidebarHoverExpand(manualPinnedCollapsed: boolean): boolean {
    return !manualPinnedCollapsed;
}