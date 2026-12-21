/** Collapsed slim strip width (icon + 10px label). */
export const SIDEBAR_SLIM_STRIP_WIDTH_PX = 78;

/** iPhone portrait widths — sidebar is an overlay drawer, never a slim strip. */
export const SIDEBAR_PHONE_MAX_WIDTH = 767;

/** Short landscape phones (e.g. iPhone 844×390) stay in overlay drawer mode. */
export const SIDEBAR_PHONE_LANDSCAPE_MAX_HEIGHT = 500;

/** Large monitors — expanded-by-default shell when using Auto-Close navigation. */
export const SIDEBAR_DESKTOP_MIN_WIDTH = 1280;

export type SidebarViewport = {
    width: number;
    height: number;
};

export function readSidebarViewport(): SidebarViewport {
    if (typeof window === 'undefined') {
        return { width: 1440, height: 900 };
    }
    return { width: window.innerWidth, height: window.innerHeight };
}

export function sidebarIsPhoneViewport(viewport: SidebarViewport): boolean {
    const { width, height } = viewport;
    if (!Number.isFinite(width) || !Number.isFinite(height)) {
        return false;
    }
    return width <= SIDEBAR_PHONE_MAX_WIDTH || height < SIDEBAR_PHONE_LANDSCAPE_MAX_HEIGHT;
}

export function sidebarIsDesktopViewport(viewport: SidebarViewport): boolean {
    if (sidebarIsPhoneViewport(viewport)) {
        return false;
    }
    const { width, height } = viewport;
    return width >= SIDEBAR_DESKTOP_MIN_WIDTH || (width >= 1024 && height >= 800);
}

export function sidebarIsTabletViewport(viewport: SidebarViewport): boolean {
    return !sidebarIsPhoneViewport(viewport) && !sidebarIsDesktopViewport(viewport);
}

export function sidebarSupportsSlimStrip(viewport: SidebarViewport): boolean {
    return !sidebarIsPhoneViewport(viewport);
}

export function sidebarUsesOverlayDrawer(viewport: SidebarViewport): boolean {
    return sidebarIsPhoneViewport(viewport);
}

/** iPad / phone start collapsed; large desktop starts expanded (Auto-Close only). */
export function sidebarStartsCollapsedByDefault(viewport: SidebarViewport): boolean {
    return !sidebarIsDesktopViewport(viewport);
}