export const REACTION_PICKER_EDGE_MARGIN = 8;

/** Clamp picker left edge inside viewport and to the right of sidebars / conversation pane. */
export function clampPickerLeft(left: number, width: number, viewportWidth: number, minLeft = REACTION_PICKER_EDGE_MARGIN): number {
    const margin = REACTION_PICKER_EDGE_MARGIN;
    const maxLeft = viewportWidth - width - margin;
    const floor = Math.max(margin, minLeft);
    const ceiling = Math.max(floor, maxLeft);
    return Math.min(Math.max(floor, left), ceiling);
}

export function pickerLeftFromAnchor(
    anchorRect: Pick<DOMRect, 'left' | 'width'>,
    pickerWidth: number,
    viewportWidth: number,
    minLeft: number,
): number {
    const centered = anchorRect.left + anchorRect.width / 2 - pickerWidth / 2;
    return clampPickerLeft(centered, pickerWidth, viewportWidth, minLeft);
}

function visibleHorizontalRight(el: Element | null): number | null {
    if (!(el instanceof HTMLElement)) {
        return null;
    }
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
        return null;
    }
    if (typeof window !== 'undefined') {
        const style = window.getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden') {
            return null;
        }
    }
    return rect.right;
}

/** Leftmost allowed picker edge: right of app nav + chat contact sidebars, or conversation pane inset. */
export function measureReactionPickerMinLeft(doc: Document): number {
    let boundary = 0;

    const appSidebarRight = visibleHorizontalRight(doc.querySelector('.sidebar'));
    if (appSidebarRight !== null) {
        boundary = Math.max(boundary, appSidebarRight);
    }

    const contactSidebarRight = visibleHorizontalRight(doc.querySelector('[data-chat-contact-sidebar]'));
    if (contactSidebarRight !== null) {
        boundary = Math.max(boundary, contactSidebarRight);
    }

    const conversation = doc.querySelector('.chat-conversation-box');
    if (conversation instanceof HTMLElement) {
        const rect = conversation.getBoundingClientRect();
        if (rect.width > 0) {
            boundary = Math.max(boundary, rect.left);
        }
    }

    return boundary > 0 ? boundary + REACTION_PICKER_EDGE_MARGIN : REACTION_PICKER_EDGE_MARGIN;
}