'use client';

import { onlineUserIdsFromPresence, presenceChannelName } from '@/lib/presence/online';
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

/**
 * Tracks the signed-in user in the tenant presence room and shares who else is here.
 * Mounted once on the signed-in shell, so a teammate stays online on every page.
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

        const publish = (next: RealtimeChannel) => {
            const ids = new Set(onlineUserIdsFromPresence(next.presenceState() as Record<string, { user_id?: unknown }[]>));
            ids.add(userId);
            setOnlineIds(ids);
        };

        void (async () => {
            try {
                const { data } = await supabase.auth.getSession();
                if (stopped || data.session?.user?.id !== userId) {
                    return;
                }
                const next = supabase.channel(presenceChannelName(tenantId), {
                    config: { presence: { key: userId } },
                });
                channel = next;
                next.on('presence', { event: 'sync' }, () => publish(next));
                next.subscribe((status) => {
                    if (status === 'SUBSCRIBED') {
                        void next.track({ user_id: userId });
                    }
                });
                if (stopped) {
                    void supabase.removeChannel(next);
                }
            } catch {
                // Avatars stay without a live dot when Realtime cannot connect.
            }
        })();

        return () => {
            stopped = true;
            if (channel) {
                void supabase.removeChannel(channel);
            }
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
