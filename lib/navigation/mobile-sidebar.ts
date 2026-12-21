import { readSidebarViewport, sidebarIsPhoneViewport } from '@/lib/navigation/sidebar-viewport';

/** Vristo switches the sidebar from a drawer to a fixed column at this width. */
export const MOBILE_DRAWER_MAX_WIDTH = 1024;

export function shouldCloseMobileDrawer(viewportWidth: number, viewportHeight?: number): boolean {
    if (!Number.isFinite(viewportWidth)) {
        return false;
    }
    const height =
        viewportHeight ??
        (typeof window !== 'undefined' ? window.innerHeight : readSidebarViewport().height);
    if (sidebarIsPhoneViewport({ width: viewportWidth, height })) {
        return true;
    }
    return viewportWidth < MOBILE_DRAWER_MAX_WIDTH;
}
