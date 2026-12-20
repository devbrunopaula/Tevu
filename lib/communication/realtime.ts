import type { RealtimeChannel, RealtimePostgresChangesPayload, SupabaseClient } from '@supabase/supabase-js';

/**
 * Live mailbox and chat updates. Postgres RLS still decides which rows
 * this signed-in user can see. The channel only narrows by tenant.
 */

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const COMMUNICATION_REALTIME_TABLES = ['chat_messages', 'chat_message_reactions', 'chat_conversations', 'mail_messages', 'mail_recipients'] as const;

export function communicationChannelName(userId: string, instanceSuffix?: string): string {
    const base = `communication:${userId}`;
    const suffix = instanceSuffix?.trim();
    return suffix ? `${base}:${suffix}` : base;
}

export function communicationTenantFilter(tenantId: string): string {
    return `tenant_id=eq.${tenantId}`;
}

function readTenantId(record: unknown): string | null {
    if (!record || typeof record !== 'object') {
        return null;
    }
    const value = (record as { tenant_id?: unknown }).tenant_id;
    return typeof value === 'string' && value.length > 0 ? value : null;
}

export function communicationChangeMatchesTenant(tenantId: string, payload: { new?: unknown; old?: unknown }): boolean {
    const ids = [readTenantId(payload.new), readTenantId(payload.old)].filter((id): id is string => id !== null);
    if (ids.length === 0) {
        return true;
    }
    return ids.every((id) => id === tenantId);
}

export function attachCommunicationRealtime(input: {
    supabase: SupabaseClient | null;
    userId: string;
    tenantId: string | null;
    onChange: (payload: RealtimePostgresChangesPayload<Record<string, unknown>>) => void;
    onStatus?: (status: string) => void;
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

    const handleChange = (payload: RealtimePostgresChangesPayload<Record<string, unknown>>) => {
        if (stopped || !communicationChangeMatchesTenant(tenantId, payload)) {
            return;
        }
        input.onChange(payload);
    };

    void (async () => {
        try {
            const { data } = await supabase.auth.getSession();
            const session = data.session;
            if (stopped || !session?.access_token || session.user?.id !== input.userId) {
                return;
            }
            const filter = communicationTenantFilter(tenantId);
            const channelKey = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
            const next = supabase.channel(communicationChannelName(input.userId, channelKey));
            for (const table of COMMUNICATION_REALTIME_TABLES) {
                next.on('postgres_changes', { event: 'INSERT', schema: 'public', table, filter }, handleChange);
                next.on('postgres_changes', { event: 'UPDATE', schema: 'public', table, filter }, handleChange);
                // Realtime drops DELETE events when a column filter is set; tenant is checked in handleChange.
                next.on('postgres_changes', { event: 'DELETE', schema: 'public', table }, handleChange);
            }
            next.subscribe((status) => input.onStatus?.(status));
            channel = next;
            if (stopped) {
                remove();
            }
        } catch {
            // The screen keeps the last payload when Realtime cannot connect.
        }
    })();

    return () => {
        stopped = true;
        remove();
    };
}
