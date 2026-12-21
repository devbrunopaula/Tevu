/** Bruno spec: collapse after one minute without sidebar-local input. */
export const SIDEBAR_IDLE_TIMEOUT_MS = 60_000;

export const SIDEBAR_IDLE_QUERY_PARAM = 'sidebarIdleMs';

export const SIDEBAR_PIN_STORAGE_KEY = 'sidebarPinned';

export const SIDEBAR_IDLE_ACTIVITY_EVENTS = ['pointerdown', 'keydown', 'click'] as const;

export type SidebarIdlePhase = 'expanded' | 'collapsed';

export type SidebarIdleState = {
    phase: SidebarIdlePhase;
    /** Last pointer / keyboard activity that occurred inside the sidebar. */
    lastActivityAt: number;
    pointerInside: boolean;
    pinned: boolean;
};

export type SidebarIdleEvent =
    | { type: 'activity'; at: number }
    | { type: 'pointer-enter'; at: number }
    | { type: 'pointer-leave'; at: number }
    | { type: 'tick'; at: number }
    | { type: 'set-pinned'; pinned: boolean; at: number }
    | { type: 'expand'; at: number }
    | { type: 'collapse'; at: number };

export type SidebarIdleStep = {
    state: SidebarIdleState;
    /** When true, arm a single timer for `sidebarIdleDelay`. */
    armTimer: boolean;
};

export function readSidebarPinnedFromStorage(): boolean {
    if (typeof window === 'undefined') {
        return false;
    }
    try {
        return localStorage.getItem(SIDEBAR_PIN_STORAGE_KEY) === 'true';
    } catch {
        return false;
    }
}

export function writeSidebarPinnedToStorage(pinned: boolean): void {
    if (typeof window === 'undefined') {
        return;
    }
    try {
        localStorage.setItem(SIDEBAR_PIN_STORAGE_KEY, pinned ? 'true' : 'false');
    } catch {
        // Private mode can reject storage.
    }
}

export function resolveSidebarIdleTimeoutMs(href?: string): number {
    const fromEnv = typeof process !== 'undefined' ? process.env.NEXT_PUBLIC_SIDEBAR_IDLE_MS : undefined;
    if (fromEnv && /^\d+$/.test(fromEnv)) {
        return Math.max(1, Number(fromEnv));
    }
    const search = href ?? (typeof window !== 'undefined' ? window.location.search : '');
    if (search) {
        const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
        const raw = params.get(SIDEBAR_IDLE_QUERY_PARAM);
        if (raw && /^\d+$/.test(raw)) {
            return Math.max(1, Number(raw));
        }
    }
    return SIDEBAR_IDLE_TIMEOUT_MS;
}

export function initialSidebarIdleState(now: number, pinned = false): SidebarIdleState {
    return {
        phase: 'expanded',
        lastActivityAt: now,
        pointerInside: false,
        pinned,
    };
}

export function sidebarIdleDue(state: SidebarIdleState, now: number, idleTimeoutMs = SIDEBAR_IDLE_TIMEOUT_MS): boolean {
    if (state.pinned || state.phase === 'collapsed') {
        return false;
    }
    return now - state.lastActivityAt >= idleTimeoutMs;
}

export function sidebarIdleDelay(state: SidebarIdleState, now: number, idleTimeoutMs = SIDEBAR_IDLE_TIMEOUT_MS): number | null {
    if (state.pinned || state.phase === 'collapsed') {
        return null;
    }
    const left = state.lastActivityAt + idleTimeoutMs - now;
    return left <= 0 ? 0 : left;
}

export function reduceSidebarIdle(state: SidebarIdleState, event: SidebarIdleEvent, idleTimeoutMs = SIDEBAR_IDLE_TIMEOUT_MS): SidebarIdleStep {
    switch (event.type) {
        case 'activity': {
            const next: SidebarIdleState = {
                ...state,
                phase: 'expanded',
                lastActivityAt: event.at,
            };
            return { state: next, armTimer: true };
        }
        case 'pointer-enter': {
            const entered: SidebarIdleState = {
                ...state,
                pointerInside: true,
                lastActivityAt: state.phase === 'collapsed' ? event.at : state.lastActivityAt,
            };
            return { state: entered, armTimer: entered.phase === 'expanded' && !entered.pinned };
        }
        case 'pointer-leave': {
            const left: SidebarIdleState = {
                ...state,
                pointerInside: false,
                lastActivityAt: event.at,
            };
            return { state: left, armTimer: left.phase === 'expanded' && !left.pinned };
        }
        case 'expand': {
            const expanded: SidebarIdleState = {
                ...state,
                phase: 'expanded',
                lastActivityAt: event.at,
            };
            return { state: expanded, armTimer: !expanded.pinned };
        }
        case 'collapse': {
            return {
                state: { ...state, phase: 'collapsed' },
                armTimer: false,
            };
        }
        case 'set-pinned': {
            const pinned: SidebarIdleState = {
                ...state,
                pinned: event.pinned,
                phase: event.pinned ? 'expanded' : state.phase,
                lastActivityAt: event.at,
            };
            return { state: pinned, armTimer: !pinned.pinned && pinned.phase === 'expanded' };
        }
        case 'tick': {
            if (!sidebarIdleDue(state, event.at, idleTimeoutMs)) {
                return { state, armTimer: true };
            }
            return {
                state: { ...state, phase: 'collapsed' },
                armTimer: false,
            };
        }
        default: {
            const _exhaustive: never = event;
            return _exhaustive;
        }
    }
}