import type { RealtimeChannel, RealtimePostgresChangesPayload, SupabaseClient } from '@supabase/supabase-js';

/**
 * Live dispatch board updates. Postgres RLS decides which load rows this
 * signed-in user can see; the channel only narrows by tenant.
 */

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const LOADS_REALTIME_TABLE = 'loads' as const;

export function loadsListChannelName(userId: string): string {
    return `loads-list:${userId}`;
}

export function loadsListTenantFilter(tenantId: string): string {
    return `tenant_id=eq.${tenantId}`;
}

function readTenantId(record: unknown): string | null {
    if (!record || typeof record !== 'object') {
        return null;
    }
    const value = (record as { tenant_id?: unknown }).tenant_id;
    return typeof value === 'string' && value.length > 0 ? value : null;
}

export function loadsChangeMatchesTenant(tenantId: string, payload: { new?: unknown; old?: unknown }): boolean {
    const ids = [readTenantId(payload.new), readTenantId(payload.old)].filter((id): id is string => id !== null);
    if (ids.length === 0) {
        return true;
    }
    return ids.every((id) => id === tenantId);
}

function createCoalescedRefresh(onRefresh: () => void, isActive: () => boolean): () => void {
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
        try {
            onRefresh();
        } finally {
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
        }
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

export function attachLoadsListRealtime(input: {
    supabase: SupabaseClient | null;
    userId: string;
    tenantId: string | null;
    onRefresh: () => void;
}): () => void {
    const supabase = input.supabase;
    if (!supabase || !ID.test(input.userId) || !input.tenantId || !ID.test(input.tenantId)) {
        return () => undefined;
    }

    const tenantId = input.tenantId;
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

    const refresh = createCoalescedRefresh(input.onRefresh, () => !stopped);

    const handleChange = (payload: RealtimePostgresChangesPayload<Record<string, unknown>>) => {
        if (stopped || !loadsChangeMatchesTenant(tenantId, payload)) {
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

            const filter = loadsListTenantFilter(tenantId);
            const next = supabase.channel(loadsListChannelName(input.userId));
            next.on('postgres_changes', { event: 'INSERT', schema: 'public', table: LOADS_REALTIME_TABLE, filter }, handleChange);
            next.on('postgres_changes', { event: 'UPDATE', schema: 'public', table: LOADS_REALTIME_TABLE, filter }, handleChange);
            // Realtime drops DELETE events when a column filter is set; tenant is checked in handleChange.
            next.on('postgres_changes', { event: 'DELETE', schema: 'public', table: LOADS_REALTIME_TABLE }, handleChange);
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
            // The table keeps the last server payload when Realtime cannot connect.
        }
    })();

    return () => {
        stopped = true;
        remove();
    };
}