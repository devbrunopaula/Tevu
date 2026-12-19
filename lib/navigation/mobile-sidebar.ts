/** Vristo switches the sidebar from a drawer to a fixed column at this width. */
export const MOBILE_DRAWER_MAX_WIDTH = 1024;

export function shouldCloseMobileDrawer(viewportWidth: number): boolean {
    return Number.isFinite(viewportWidth) && viewportWidth < MOBILE_DRAWER_MAX_WIDTH;
}
