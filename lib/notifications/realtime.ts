import type { RealtimeChannel, RealtimePostgresChangesPayload, SupabaseClient } from '@supabase/supabase-js';
import { isNotificationsPayload, type NotificationsPayload } from '@/lib/notifications/presentation';

/**
 * Browser Realtime subscription for the top-bar bell and envelope.
 * Rows stay in public.notifications. Postgres RLS decides which of those
 * rows this signed-in user can see; the channel only narrows by tenant.
 */

const SUBSCRIBER_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type NotificationFeed = NotificationsPayload & {
    userId: string | null;
    tenantId: string | null;
};

export type NotificationFetcher = (
    input: string,
    init?: { cache?: RequestCache },
) => Promise<{
    ok: boolean;
    json(): Promise<unknown>;
}>;

export function topbarNoticesChannelName(userId: string): string {
    return `topbar-notices:${userId}`;
}

export function topbarNoticesTenantFilter(tenantId: string): string {
    return `tenant_id=eq.${tenantId}`;
}

export function withNotificationSubscriber(payload: NotificationsPayload, subscriber: { userId: string; tenantId: string | null }): NotificationsPayload & { userId: string; tenantId: string | null } {
    return {
        alerts: payload.alerts,
        alertUnreadCount: payload.alertUnreadCount,
        messages: payload.messages,
        messageUnreadCount: payload.messageUnreadCount,
        userId: subscriber.userId,
        tenantId: subscriber.tenantId,
    };
}

function readId(value: unknown): string | null {
    return typeof value === 'string' && value.length > 0 ? value : null;
}

function readTenantId(record: unknown): string | null {
    if (!record || typeof record !== 'object') {
        return null;
    }
    return readId((record as { tenant_id?: unknown }).tenant_id);
}

/**
 * A change with no tenant id is left to the server filter and RLS.
 * A change that names a different tenant is ignored.
 */
export function notificationChangeMatchesTenant(tenantId: string | null, payload: { new?: unknown; old?: unknown }): boolean {
    if (!tenantId) {
        return true;
    }
    const ids = [readTenantId(payload.new), readTenantId(payload.old)].filter((id): id is string => id !== null);
    if (ids.length === 0) {
        return true;
    }
    return ids.every((id) => id === tenantId);
}

export async function loadNotificationFeed(fetcher: NotificationFetcher = fetch): Promise<NotificationFeed | null> {
    const response = await fetcher('/api/notifications', { cache: 'no-store' });
    if (!response.ok) {
        return null;
    }
    const body: unknown = await response.json();
    if (!isNotificationsPayload(body)) {
        return null;
    }
    const record = body as NotificationsPayload & { userId?: unknown; tenantId?: unknown };
    return {
        alerts: body.alerts,
        alertUnreadCount: body.alertUnreadCount,
        messages: body.messages,
        messageUnreadCount: body.messageUnreadCount,
        userId: readId(record.userId),
        tenantId: readId(record.tenantId),
    };
}

function createCoalescedRefresh(refresh: (stillCurrent: () => boolean) => Promise<void>, isActive: () => boolean): () => void {
    let running = false;
    let pending = false;

    const run = (): void => {
        if (!isActive()) {
            running = false;
            pending = false;
            return;
        }
        running = true;
        pending = false;
        const stillCurrent = () => !pending && isActive();
        void Promise.resolve()
            .then(() => refresh(stillCurrent))
            .catch(() => undefined)
            .finally(() => {
                if (!isActive()) {
                    running = false;
                    pending = false;
                    return;
                }
                if (pending) {
                    run();
                    return;
                }
                running = false;
            });
    };

    return () => {
        if (!isActive()) {
            return;
        }
        if (running) {
            pending = true;
            return;
        }
        run();
    };
}

export function attachTopbarNoticesRealtime(input: {
    supabase: SupabaseClient | null;
    userId: string;
    tenantId: string | null;
    onPayload: (payload: NotificationsPayload) => void;
    fetcher?: NotificationFetcher;
    /** Defaults to the top-bar channel. Pass another name so a second listener does not remove that channel. */
    channelName?: string;
}): () => void {
    const supabase = input.supabase;
    if (!supabase || !SUBSCRIBER_ID.test(input.userId)) {
        return () => undefined;
    }
    if (input.tenantId && !SUBSCRIBER_ID.test(input.tenantId)) {
        return () => undefined;
    }

    const fetcher = input.fetcher ?? fetch;
    let stopped = false;
    let channel: RealtimeChannel | null = null;
    let removed = false;

    const remove = () => {
        if (removed || !channel) {
            return;
        }
        removed = true;
        const current = channel;
        channel = null;
        void supabase.removeChannel(current).catch(() => undefined);
    };

    const refresh = createCoalescedRefresh(
        async (stillCurrent) => {
            const feed = await loadNotificationFeed(fetcher);
            if (!stillCurrent() || !feed) {
                return;
            }
            input.onPayload(feed);
        },
        () => !stopped,
    );

    const handleChange = (payload: RealtimePostgresChangesPayload<Record<string, unknown>>) => {
        if (stopped || !notificationChangeMatchesTenant(input.tenantId, payload)) {
            return;
        }
        refresh();
    };

    void (async () => {
        try {
            const { data } = await supabase.auth.getSession();
            const session = data.session;
            if (stopped || !session?.access_token || session.user?.id !== input.userId) {
                return;
            }

            const filter = input.tenantId ? topbarNoticesTenantFilter(input.tenantId) : undefined;
            const requested = input.channelName?.trim();
            const next = supabase.channel(requested ? requested : topbarNoticesChannelName(input.userId));
            next.on(
                'postgres_changes',
                {
                    event: 'INSERT',
                    schema: 'public',
                    table: 'notifications',
                    ...(filter ? { filter } : {}),
                },
                handleChange,
            );
            next.on(
                'postgres_changes',
                {
                    event: 'UPDATE',
                    schema: 'public',
                    table: 'notifications',
                    ...(filter ? { filter } : {}),
                },
                handleChange,
            );
            // Realtime drops DELETE events when a column filter is set; tenant is checked in handleChange.
            next.on(
                'postgres_changes',
                {
                    event: 'DELETE',
                    schema: 'public',
                    table: 'notifications',
                },
                handleChange,
            );
            next.subscribe((status) => {
                if (status === 'SUBSCRIBED') {
                    refresh();
                }
            });
            channel = next;
            if (stopped) {
                remove();
            }
        } catch {
            // The menus keep the last payload when Realtime cannot connect.
        }
    })();

    return () => {
        stopped = true;
        remove();
    };
}
