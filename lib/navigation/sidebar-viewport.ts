/** iPhone portrait widths — sidebar is an overlay drawer, never a slim strip. */
export const SIDEBAR_PHONE_MAX_WIDTH = 767;

/** iPad and desktop — slim icon strip is allowed at this width and above. */
export const SIDEBAR_SLIM_MIN_WIDTH = 768;

/** Tailwind `lg` — desktop fine-pointer hover expand rules apply here and above. */
export const SIDEBAR_DESKTOP_MIN_WIDTH = 1024;

export function sidebarViewportBucket(width: number): 'phone' | 'tablet' | 'desktop' {
    if (!Number.isFinite(width)) {
        return 'desktop';
    }
    if (width <= SIDEBAR_PHONE_MAX_WIDTH) {
        return 'phone';
    }
    if (width < SIDEBAR_DESKTOP_MIN_WIDTH) {
        return 'tablet';
    }
    return 'desktop';
}

export function sidebarSupportsSlimStrip(viewportWidth: number): boolean {
    return sidebarViewportBucket(viewportWidth) !== 'phone';
}

export function sidebarUsesOverlayDrawer(viewportWidth: number): boolean {
    return sidebarViewportBucket(viewportWidth) === 'phone';
}