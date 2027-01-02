export const SIDEBAR_NAV_SCROLL_ATTR = 'data-sidebar-nav-scroll';

const SIDEBAR_ROOT_SELECTOR = '[data-testid="app-sidebar"]';

/** Ignore page-scroll collapse when the user is scrolling or touching inside the sidebar. */
export function isEventInsideSidebarNav(eventTarget: EventTarget | null): boolean {
    if (!eventTarget || typeof eventTarget !== 'object') {
        return false;
    }
    const maybe = eventTarget as { closest?: (selector: string) => unknown };
    if (typeof maybe.closest !== 'function') {
        return false;
    }
    return Boolean(maybe.closest(`${SIDEBAR_ROOT_SELECTOR}, [${SIDEBAR_NAV_SCROLL_ATTR}]`));
}

/** Keep the active link visible without clipping the first nav row under the logo header. */
export function scrollSidebarActiveLinkIntoView(container: HTMLElement, link: HTMLElement, paddingPx = 8): void {
    const containerRect = container.getBoundingClientRect();
    const linkRect = link.getBoundingClientRect();
    if (linkRect.top < containerRect.top + paddingPx) {
        container.scrollTop -= containerRect.top + paddingPx - linkRect.top;
    } else if (linkRect.bottom > containerRect.bottom - paddingPx) {
        container.scrollTop += linkRect.bottom - (containerRect.bottom - paddingPx);
    }
}