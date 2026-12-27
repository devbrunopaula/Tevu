type ContainsTarget = { contains(node: unknown): boolean };

/** Whether a document-level pointer should dismiss the envelope / alerts panel. */
export function shouldDismissTopbarNoticePanel(panelRoot: ContainsTarget | null, target: unknown): boolean {
    if (!panelRoot) {
        return false;
    }
    if (target == null || typeof target !== 'object') {
        return true;
    }
    return !panelRoot.contains(target);
}

/** True when a primary click should run client navigation instead of the Link default. */
export function envelopeMessageUsesClientNavigation(modifiers: {
    metaKey: boolean;
    ctrlKey: boolean;
    shiftKey: boolean;
    altKey: boolean;
}): boolean {
    return !(modifiers.metaKey || modifiers.ctrlKey || modifiers.shiftKey || modifiers.altKey);
}

/**
 * Dropdown popper clicks should close only when the user activates a menu item,
 * unless closeOnContentClick is explicitly false (then only outside-click closes).
 */
export function dropdownPopperClickShouldClose(target: unknown, closeOnContentClick: boolean | undefined): boolean {
    if (closeOnContentClick === false) {
        return false;
    }
    if (target == null || typeof target !== 'object') {
        return false;
    }
    const closest = (target as { closest?: (selector: string) => unknown }).closest;
    if (typeof closest !== 'function') {
        return false;
    }
    return Boolean(closest.call(target, 'a, button'));
}