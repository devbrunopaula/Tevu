export const NAV_PROGRESS_TIMEOUT_MS = 8000;
export const NAV_PROGRESS_HEIGHT_PX = 2.5;
export const NAV_PROGRESS_COLOR = '#4361ee';

export type NavigationPhase = 'idle' | 'loading' | 'done';

export type NavigationAnchor = {
    protocol: string;
    origin: string;
    pathname: string;
    search: string;
    target: string | null;
    download: boolean;
};

export type NavigationLocation = {
    origin: string;
    pathname: string;
    search: string;
};

export function isModifiedNavigationClick(event: { button: number; metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey: boolean }): boolean {
    return event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;
}

/**
 * Same-origin link that will change the App Router location.
 * Hash-only, download, new-tab, and external clicks stay quiet.
 */
export function navigationHrefFromAnchor(anchor: NavigationAnchor, current: NavigationLocation): string | null {
    if (anchor.download) {
        return null;
    }
    if (anchor.target && anchor.target !== '_self') {
        return null;
    }
    if (anchor.protocol !== 'http:' && anchor.protocol !== 'https:') {
        return null;
    }
    if (anchor.origin !== current.origin) {
        return null;
    }
    if (!anchor.pathname.startsWith('/') || anchor.pathname.startsWith('//')) {
        return null;
    }
    if (`${anchor.pathname}${anchor.search}` === `${current.pathname}${current.search}`) {
        return null;
    }
    return `${anchor.pathname}${anchor.search}`;
}

export function navigationPhaseAfterClick(phase: NavigationPhase, href: string | null): NavigationPhase {
    return href ? 'loading' : phase;
}

export function navigationPhaseAfterLocationChange(phase: NavigationPhase, locationChanged: boolean): NavigationPhase {
    if (locationChanged && phase === 'loading') {
        return 'done';
    }
    return phase;
}

export function navigationPhaseAfterTimeout(phase: NavigationPhase): NavigationPhase {
    return phase === 'loading' ? 'done' : phase;
}
