/** Default idle timeout when navigation position is Auto-Close. */
export const SIDEBAR_IDLE_TIMEOUT_MS = 60_000;

export const SIDEBAR_IDLE_QUERY_PARAM = 'sidebarIdleMs';

export const SIDEBAR_IDLE_SECONDS_STORAGE_KEY = 'sidebarIdleSeconds';

export const MIN_SIDEBAR_IDLE_SECONDS = 5;
export const MAX_SIDEBAR_IDLE_SECONDS = 600;
export const DEFAULT_SIDEBAR_IDLE_SECONDS = 60;
export const SIDEBAR_IDLE_STEP_SECONDS = 5;

export const SIDEBAR_IDLE_ACTIVITY_EVENTS = ['pointerdown', 'keydown', 'click'] as const;

/** Page-level signals that should refresh the idle countdown while the sidebar is expanded. */
export const SIDEBAR_PAGE_ACTIVITY_EVENTS = ['scroll', 'wheel', 'touchstart', 'touchmove', 'pointerdown', 'keydown', 'click'] as const;

export const SIDEBAR_PAGE_ACTIVITY_THROTTLE_MS = 300;

/** Returns true when a throttled page-activity sample should refresh the idle timer. */
export function shouldThrottleSidebarPageActivity(now: number, lastRecordedAt: number, throttleMs = SIDEBAR_PAGE_ACTIVITY_THROTTLE_MS): boolean {
    return now - lastRecordedAt < throttleMs;
}

/** Record page activity only while expanded; never auto-expand from page interaction alone. */
export function recordSidebarPageActivity(state: SidebarIdleState, at: number): SidebarIdleStep {
    if (state.phase !== 'expanded') {
        return { state, armTimer: false };
    }
    return {
        state: { ...state, lastActivityAt: at },
        armTimer: true,
    };
}

export type SidebarIdlePhase = 'expanded' | 'collapsed';

export type SidebarIdleState = {
    phase: SidebarIdlePhase;
    lastActivityAt: number;
    pointerInside: boolean;
};

export type SidebarIdleEvent =
    | { type: 'activity'; at: number }
    | { type: 'pointer-enter'; at: number }
    | { type: 'pointer-leave'; at: number }
    | { type: 'tick'; at: number }
    | { type: 'expand'; at: number }
    | { type: 'collapse'; at: number };

export type SidebarIdleStep = {
    state: SidebarIdleState;
    armTimer: boolean;
};

export function clampSidebarIdleSeconds(value: unknown): number {
    const n = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN;
    if (!Number.isFinite(n)) {
        return DEFAULT_SIDEBAR_IDLE_SECONDS;
    }
    const rounded = Math.round(n);
    if (rounded < MIN_SIDEBAR_IDLE_SECONDS) {
        return MIN_SIDEBAR_IDLE_SECONDS;
    }
    if (rounded > MAX_SIDEBAR_IDLE_SECONDS) {
        return MAX_SIDEBAR_IDLE_SECONDS;
    }
    return rounded;
}

export function readSidebarIdleSecondsFromStorage(): number {
    if (typeof window === 'undefined') {
        return DEFAULT_SIDEBAR_IDLE_SECONDS;
    }
    try {
        return clampSidebarIdleSeconds(localStorage.getItem(SIDEBAR_IDLE_SECONDS_STORAGE_KEY));
    } catch {
        return DEFAULT_SIDEBAR_IDLE_SECONDS;
    }
}

export function writeSidebarIdleSecondsToStorage(seconds: number): void {
    if (typeof window === 'undefined') {
        return;
    }
    try {
        localStorage.setItem(SIDEBAR_IDLE_SECONDS_STORAGE_KEY, String(clampSidebarIdleSeconds(seconds)));
    } catch {
        // Private mode can reject storage.
    }
}

export function resolveSidebarIdleTimeoutMs(href?: string, configuredSeconds?: number): number {
    const search = href ?? (typeof window !== 'undefined' ? window.location.search : '');
    if (search) {
        const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
        const raw = params.get(SIDEBAR_IDLE_QUERY_PARAM);
        if (raw && /^\d+$/.test(raw)) {
            return Math.max(1, Number(raw));
        }
    }
    const fromEnv = typeof process !== 'undefined' ? process.env.NEXT_PUBLIC_SIDEBAR_IDLE_MS : undefined;
    if (fromEnv && /^\d+$/.test(fromEnv)) {
        return Math.max(1, Number(fromEnv));
    }
    const seconds = clampSidebarIdleSeconds(configuredSeconds ?? readSidebarIdleSecondsFromStorage());
    return seconds * 1000;
}

export function initialSidebarIdleState(now: number, phase: SidebarIdlePhase = 'collapsed'): SidebarIdleState {
    return {
        phase,
        lastActivityAt: now,
        pointerInside: false,
    };
}

export function sidebarIdleDue(state: SidebarIdleState, now: number, idleTimeoutMs = SIDEBAR_IDLE_TIMEOUT_MS): boolean {
    if (state.phase === 'collapsed') {
        return false;
    }
    return now - state.lastActivityAt >= idleTimeoutMs;
}

export function sidebarIdleDelay(state: SidebarIdleState, now: number, idleTimeoutMs = SIDEBAR_IDLE_TIMEOUT_MS): number | null {
    if (state.phase === 'collapsed') {
        return null;
    }
    const left = state.lastActivityAt + idleTimeoutMs - now;
    return left <= 0 ? 0 : left;
}

export function reduceSidebarIdle(state: SidebarIdleState, event: SidebarIdleEvent, idleTimeoutMs = SIDEBAR_IDLE_TIMEOUT_MS): SidebarIdleStep {
    switch (event.type) {
        case 'activity': {
            return recordSidebarPageActivity(state, event.at);
        }
        case 'pointer-enter': {
            const entered: SidebarIdleState = {
                ...state,
                pointerInside: true,
                lastActivityAt: state.phase === 'collapsed' ? event.at : state.lastActivityAt,
            };
            return { state: entered, armTimer: entered.phase === 'expanded' };
        }
        case 'pointer-leave': {
            const left: SidebarIdleState = {
                ...state,
                pointerInside: false,
                lastActivityAt: event.at,
            };
            return { state: left, armTimer: left.phase === 'expanded' };
        }
        case 'expand': {
            const expanded: SidebarIdleState = {
                ...state,
                phase: 'expanded',
                lastActivityAt: event.at,
            };
            return { state: expanded, armTimer: true };
        }
        case 'collapse': {
            return {
                state: { ...state, phase: 'collapsed' },
                armTimer: false,
            };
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

export function stepSidebarIdleSeconds(current: number, direction: -1 | 1): number {
    return clampSidebarIdleSeconds(current + direction * SIDEBAR_IDLE_STEP_SECONDS);
}

export function validateSidebarIdleSecondsInput(raw: string): { ok: true; value: number } | { ok: false; error: string } {
    const trimmed = raw.trim();
    if (!/^\d+$/.test(trimmed)) {
        return { ok: false, error: 'Enter a whole number of seconds.' };
    }
    const value = Number(trimmed);
    if (value < MIN_SIDEBAR_IDLE_SECONDS || value > MAX_SIDEBAR_IDLE_SECONDS) {
        return { ok: false, error: `Use ${MIN_SIDEBAR_IDLE_SECONDS}–${MAX_SIDEBAR_IDLE_SECONDS} seconds.` };
    }
    return { ok: true, value };
}