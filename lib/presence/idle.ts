/** Avatar dots go offline after two minutes with no activity, or two minutes in a hidden tab. */
export const PRESENCE_IDLE_TIMEOUT_MS = 2 * 60 * 1000;

/** `mousemove` resets the idle clock at most once per second. */
export const PRESENCE_MOUSEMOVE_THROTTLE_MS = 1000;

/** Discrete input that always resets the idle clock. `mousemove` is throttled separately. */
export const PRESENCE_ACTIVITY_EVENTS = ['pointerdown', 'keydown', 'touchstart', 'scroll'] as const;

export const PRESENCE_MOUSEMOVE_EVENT = 'mousemove';

export type PresenceTracking = 'online' | 'idle';

export type PresenceVisibility = 'visible' | 'hidden';

export type PresenceIdleState = {
    tracking: PresenceTracking;
    lastActivityAt: number;
    /** When the document became hidden, or null while it is visible. */
    hiddenAt: number | null;
    /** Last `mousemove` that reset the clock, or null if none has been accepted yet. */
    lastMousemoveAt: number | null;
};

export type PresenceIdleEvent =
    | { type: 'activity'; at: number }
    | { type: 'mousemove'; at: number }
    | { type: 'visibility'; visibility: PresenceVisibility; at: number }
    | { type: 'return'; at: number }
    | { type: 'tick'; at: number };

/** `track` joins the room, `untrack` leaves it, `none` only moves the local clock. */
export type PresenceIdleEffect = 'track' | 'untrack' | 'none';

export type PresenceIdleStep = {
    state: PresenceIdleState;
    effect: PresenceIdleEffect;
    /**
     * When true, the caller should arm a timer for the next deadline.
     * False for ignored input (throttled moves, duplicate hides) so the current timer keeps running.
     */
    armTimer: boolean;
};

export function initialPresenceIdleState(now: number, visibility: PresenceVisibility = 'visible'): PresenceIdleState {
    return {
        tracking: 'online',
        lastActivityAt: now,
        hiddenAt: visibility === 'hidden' ? now : null,
        lastMousemoveAt: null,
    };
}

/**
 * Idle once either clock has run for the full timeout.
 * A hidden tab does not grant extra time on top of an already-running activity clock.
 */
export function presenceIsIdle(state: Pick<PresenceIdleState, 'lastActivityAt' | 'hiddenAt'>, now: number, idleTimeoutMs = PRESENCE_IDLE_TIMEOUT_MS): boolean {
    if (now - state.lastActivityAt >= idleTimeoutMs) {
        return true;
    }
    if (state.hiddenAt != null && now - state.hiddenAt >= idleTimeoutMs) {
        return true;
    }
    return false;
}

/**
 * Milliseconds until the sooner idle deadline, or null when the user is already idle.
 * `0` means the deadline has passed and the caller should tick immediately.
 */
export function presenceIdleDelay(state: PresenceIdleState, now: number, idleTimeoutMs = PRESENCE_IDLE_TIMEOUT_MS): number | null {
    if (state.tracking === 'idle') {
        return null;
    }
    const activityLeft = state.lastActivityAt + idleTimeoutMs - now;
    const hiddenLeft = state.hiddenAt == null ? Number.POSITIVE_INFINITY : state.hiddenAt + idleTimeoutMs - now;
    const left = Math.min(activityLeft, hiddenLeft);
    return left <= 0 ? 0 : left;
}

/**
 * Online ids for avatar dots.
 * The signed-in user is included only while this session is tracking. An idle sync must not put them back.
 */
export function withPresenceTracking(ids: Iterable<string>, userId: string, tracking: PresenceTracking): Set<string> {
    const next = new Set(ids);
    if (tracking === 'online') {
        if (userId) {
            next.add(userId);
        }
    } else {
        next.delete(userId);
    }
    return next;
}

function markReturned(state: PresenceIdleState, at: number): PresenceIdleStep {
    const next: PresenceIdleState = {
        ...state,
        tracking: 'online',
        lastActivityAt: at,
        hiddenAt: null,
    };
    const armTimer = state.tracking !== 'online' || state.hiddenAt != null || state.lastActivityAt !== at;
    // Focus, pageshow, and becoming visible always re-assert presence so the dot turns green immediately.
    return { state: next, effect: 'track', armTimer };
}

/**
 * Pure idle / visibility state machine for tenant presence.
 * Callers apply `effect` to the Realtime channel and arm a timer when `armTimer` is set.
 */
export function reducePresenceIdle(state: PresenceIdleState, event: PresenceIdleEvent, idleTimeoutMs = PRESENCE_IDLE_TIMEOUT_MS): PresenceIdleStep {
    switch (event.type) {
        case 'mousemove': {
            if (state.lastMousemoveAt != null && event.at - state.lastMousemoveAt < PRESENCE_MOUSEMOVE_THROTTLE_MS) {
                return { state, effect: 'none', armTimer: false };
            }
            const stepped = reducePresenceIdle({ ...state, lastMousemoveAt: event.at }, { type: 'activity', at: event.at }, idleTimeoutMs);
            return {
                state: { ...stepped.state, lastMousemoveAt: event.at },
                effect: stepped.effect,
                armTimer: stepped.armTimer,
            };
        }
        case 'activity': {
            return {
                state: {
                    ...state,
                    tracking: 'online',
                    lastActivityAt: event.at,
                    hiddenAt: null,
                },
                effect: state.tracking === 'idle' ? 'track' : 'none',
                armTimer: true,
            };
        }
        case 'visibility': {
            if (event.visibility === 'hidden') {
                if (state.hiddenAt != null) {
                    return { state, effect: 'none', armTimer: false };
                }
                return {
                    state: { ...state, hiddenAt: event.at },
                    effect: 'none',
                    armTimer: true,
                };
            }
            return markReturned(state, event.at);
        }
        case 'return':
            return markReturned(state, event.at);
        case 'tick': {
            if (!presenceIsIdle(state, event.at, idleTimeoutMs)) {
                return { state, effect: 'none', armTimer: true };
            }
            if (state.tracking === 'idle') {
                return { state, effect: 'none', armTimer: false };
            }
            return {
                state: { ...state, tracking: 'idle' },
                effect: 'untrack',
                armTimer: false,
            };
        }
        default: {
            const _exhaustive: never = event;
            return _exhaustive;
        }
    }
}
