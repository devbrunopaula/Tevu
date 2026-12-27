export type ViewportClampedPosition = { left: number; top: number };

/** Keep a floating menu fully inside the viewport. */
export function clampContextMenuPosition(
    clientX: number,
    clientY: number,
    menuWidth: number,
    menuHeight: number,
    viewportWidth: number,
    viewportHeight: number,
    padding = 8,
): ViewportClampedPosition {
    const maxLeft = Math.max(padding, viewportWidth - menuWidth - padding);
    const maxTop = Math.max(padding, viewportHeight - menuHeight - padding);
    return {
        left: Math.min(Math.max(padding, clientX), maxLeft),
        top: Math.min(Math.max(padding, clientY), maxTop),
    };
}