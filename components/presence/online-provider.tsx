'use client';

import {
    PRESENCE_ACTIVITY_EVENTS,
    PRESENCE_IDLE_TIMEOUT_MS,
    PRESENCE_MOUSEMOVE_EVENT,
    initialPresenceIdleState,
    presenceIdleDelay,
    reducePresenceIdle,
    withPresenceTracking,
    type PresenceIdleState,
    type PresenceIdleStep,
    type PresenceTracking,
} from '@/lib/presence/idle';
import { onlineUserIdsFromPresence, presenceChannelName } from '@/lib/presence/online';
import {
    presenceNeedsReconnect,
    presenceReconnectBackoffMs,
    presenceSubscribeDisconnected,
    presenceTrackFailed,
} from '@/lib/presence/reconnect';
import { isUuid } from '@/lib/loads/files';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';

type OnlinePresence = {
    isOnline: (userId: string | null | undefined) => boolean;
};

const OnlineContext = createContext<OnlinePresence>({
    isOnline: () => false,
});

export function useIsOnline(): (userId: string | null | undefined) => boolean {
    return useContext(OnlineContext).isOnline;
}

function sameOnlineIds(left: ReadonlySet<string>, right: ReadonlySet<string>): boolean {
    if (left.size !== right.size) {
        return false;
    }
    let same = true;
    left.forEach((id) => {
        if (!right.has(id)) {
            same = false;
        }
    });
    return same;
}

/**
 * Tracks the signed-in user in the tenant presence room and shares who else is here.
 * Mounted once on the signed-in shell, so a teammate stays online on every page.
 * Two minutes without activity, or two minutes in a hidden tab, leaves the room
 * so avatar dots turn gray until this session comes back.
 */
export default function OnlineProvider({ userId, tenantId, children }: { userId: string; tenantId: string | null; children: ReactNode }) {
    const [onlineIds, setOnlineIds] = useState<ReadonlySet<string>>(() => new Set(userId ? [userId] : []));

    useEffect(() => {
        setOnlineIds(new Set(userId ? [userId] : []));
        const supabase = createBrowserSupabaseClient();
        if (!supabase || !isUuid(userId) || !tenantId || !isUuid(tenantId)) {
            return;
        }

        let stopped = false;
        let channel: RealtimeChannel | null = null;
        let subscribed = false;
        let idleTimer: ReturnType<typeof setTimeout> | null = null;
        let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
        let reconnectAttempt = 0;
        let generation = 0;
        let connecting = false;
        let connectRequested = false;
        const visibility = document.visibilityState === 'hidden' ? 'hidden' : 'visible';
        let idle: PresenceIdleState = initialPresenceIdleState(Date.now(), visibility);
        const listenerOptions: AddEventListenerOptions = { capture: true, passive: true };

        const commitLocal = (tracking: PresenceTracking, remote?: readonly string[]) => {
            setOnlineIds((current) => {
                const next = withPresenceTracking(remote ?? current, userId, tracking);
                return sameOnlineIds(current, next) ? current : next;
            });
        };

        const publish = (next: RealtimeChannel) => {
            const remote = onlineUserIdsFromPresence(next.presenceState() as Record<string, { user_id?: unknown }[]>);
            commitLocal(idle.tracking, remote);
        };

        const clearReconnectTimer = () => {
            if (reconnectTimer) {
                clearTimeout(reconnectTimer);
            }
            reconnectTimer = null;
        };

        const scheduleReconnect = () => {
            if (stopped || document.visibilityState !== 'visible') {
                return;
            }
            clearReconnectTimer();
            const delay = presenceReconnectBackoffMs(reconnectAttempt++);
            reconnectTimer = setTimeout(() => {
                reconnectTimer = null;
                void connect();
            }, delay);
        };

        const handleSubscribeStatus = (status: string, active: RealtimeChannel) => {
            if (stopped || channel !== active) {
                return;
            }
            if (status === 'SUBSCRIBED') {
                subscribed = true;
                reconnectAttempt = 0;
                clearReconnectTimer();
                publish(active);
                void syncChannel();
                return;
            }
            if (presenceSubscribeDisconnected(status)) {
                subscribed = false;
                scheduleReconnect();
            }
        };

        const syncChannel = async () => {
            if (!channel || !subscribed || stopped) {
                return;
            }
            if (idle.tracking === 'online') {
                try {
                    const result = await channel.track({ user_id: userId });
                    if (presenceTrackFailed(result)) {
                        subscribed = false;
                        void connect();
                    }
                } catch {
                    subscribed = false;
                    void connect();
                }
                return;
            }
            // Idle sessions must leave the room. A later sync must not force this user back in.
            void channel.untrack();
        };

        const connect = async () => {
            if (stopped) {
                return;
            }
            if (connecting) {
                connectRequested = true;
                return;
            }
            connecting = true;
            const gen = ++generation;
            try {
                const { data } = await supabase.auth.getSession();
                if (stopped || gen !== generation || data.session?.user?.id !== userId) {
                    return;
                }
                if (channel) {
                    const stale = channel;
                    channel = null;
                    subscribed = false;
                    await supabase.removeChannel(stale);
                }
                const next = supabase.channel(presenceChannelName(tenantId), {
                    config: { presence: { key: userId } },
                });
                channel = next;
                const onPresenceChange = () => {
                    if (!stopped && channel === next) {
                        publish(next);
                    }
                };
                next.on('presence', { event: 'sync' }, onPresenceChange);
                next.on('presence', { event: 'join' }, onPresenceChange);
                next.on('presence', { event: 'leave' }, onPresenceChange);
                next.subscribe((status) => {
                    if (stopped || gen !== generation || channel !== next) {
                        return;
                    }
                    handleSubscribeStatus(status, next);
                });
                if (stopped || gen !== generation) {
                    void supabase.removeChannel(next);
                }
            } catch {
                subscribed = false;
                scheduleReconnect();
            } finally {
                connecting = false;
                if (connectRequested && !stopped) {
                    connectRequested = false;
                    if (presenceNeedsReconnect(subscribed, channel)) {
                        void connect();
                    }
                }
            }
        };

        const ensureConnected = () => {
            if (stopped) {
                return;
            }
            if (presenceNeedsReconnect(subscribed, channel)) {
                clearReconnectTimer();
                void connect();
                return;
            }
            void syncChannel();
        };

        const scheduleIdle = () => {
            if (idleTimer) {
                clearTimeout(idleTimer);
            }
            idleTimer = null;
            const delay = presenceIdleDelay(idle, Date.now(), PRESENCE_IDLE_TIMEOUT_MS);
            if (delay == null) {
                return;
            }
            idleTimer = setTimeout(() => {
                idleTimer = null;
                apply(reducePresenceIdle(idle, { type: 'tick', at: Date.now() }, PRESENCE_IDLE_TIMEOUT_MS));
            }, delay);
        };

        const apply = (step: PresenceIdleStep) => {
            if (step.effect === 'none' && !step.armTimer) {
                return;
            }
            const previous = idle.tracking;
            idle = step.state;
            if (previous !== idle.tracking) {
                commitLocal(idle.tracking);
            }
            if (step.effect !== 'none') {
                void syncChannel();
            }
            if (step.armTimer) {
                scheduleIdle();
            }
        };

        const onActivity = () => {
            apply(reducePresenceIdle(idle, { type: 'activity', at: Date.now() }, PRESENCE_IDLE_TIMEOUT_MS));
        };
        const onMouseMove = () => {
            apply(reducePresenceIdle(idle, { type: 'mousemove', at: Date.now() }, PRESENCE_IDLE_TIMEOUT_MS));
        };
        const onVisibility = () => {
            const nextVisibility = document.visibilityState === 'hidden' ? 'hidden' : 'visible';
            apply(reducePresenceIdle(idle, { type: 'visibility', visibility: nextVisibility, at: Date.now() }, PRESENCE_IDLE_TIMEOUT_MS));
            if (nextVisibility === 'visible') {
                ensureConnected();
            }
        };
        const onReturn = () => {
            apply(reducePresenceIdle(idle, { type: 'return', at: Date.now() }, PRESENCE_IDLE_TIMEOUT_MS));
            ensureConnected();
        };
        const onNetworkOnline = () => {
            ensureConnected();
        };

        for (const eventName of PRESENCE_ACTIVITY_EVENTS) {
            window.addEventListener(eventName, onActivity, listenerOptions);
        }
        window.addEventListener(PRESENCE_MOUSEMOVE_EVENT, onMouseMove, listenerOptions);
        document.addEventListener('visibilitychange', onVisibility);
        window.addEventListener('focus', onReturn);
        window.addEventListener('pageshow', onReturn);
        window.addEventListener('online', onNetworkOnline);
        scheduleIdle();

        void connect();

        return () => {
            stopped = true;
            generation += 1;
            if (idleTimer) {
                clearTimeout(idleTimer);
            }
            idleTimer = null;
            clearReconnectTimer();
            for (const eventName of PRESENCE_ACTIVITY_EVENTS) {
                window.removeEventListener(eventName, onActivity, listenerOptions);
            }
            window.removeEventListener(PRESENCE_MOUSEMOVE_EVENT, onMouseMove, listenerOptions);
            document.removeEventListener('visibilitychange', onVisibility);
            window.removeEventListener('focus', onReturn);
            window.removeEventListener('pageshow', onReturn);
            window.removeEventListener('online', onNetworkOnline);
            if (channel) {
                void supabase.removeChannel(channel);
            }
            channel = null;
            subscribed = false;
        };
    }, [userId, tenantId]);

    const value = useMemo<OnlinePresence>(
        () => ({
            isOnline: (id) => Boolean(id && onlineIds.has(id)),
        }),
        [onlineIds],
    );

    return <OnlineContext.Provider value={value}>{children}</OnlineContext.Provider>;
}