import { createClient } from '@/lib/supabase/server';

export type AdminAccountRow = {
    id: string;
    name: string;
    slug: string;
    plan_tier: string;
    status: string;
    operating_mode: string;
    signup_source: string;
    trial_ends_at: string | null;
    last_active_at: string | null;
    admin_seen_at: string | null;
    created_at: string;
    deactivation_reason: string | null;
    mrr_cents: number;
    owner_name: string | null;
    owner_email: string | null;
    user_count: number;
    truck_count: number;
};

export type AdminOverview = {
    mrr_cents: number;
    arr_cents: number;
    active_tenants: number;
    trials: number;
    trials_ending_soon: number;
    new_signups_7d: number;
    churned_30d: number;
    past_due: number;
    trial_to_paid_pct: number;
};

function asArray<T>(value: unknown): T[] {
    return Array.isArray(value) ? (value as T[]) : [];
}

export async function fetchAdminOverview(): Promise<AdminOverview> {
    const supabase = createClient();
    const { data, error } = await supabase.rpc('admin_overview');
    if (error || !data) {
        return {
            mrr_cents: 0,
            arr_cents: 0,
            active_tenants: 0,
            trials: 0,
            trials_ending_soon: 0,
            new_signups_7d: 0,
            churned_30d: 0,
            past_due: 0,
            trial_to_paid_pct: 0,
        };
    }
    return data as AdminOverview;
}

export async function fetchAdminAccounts(): Promise<AdminAccountRow[]> {
    const supabase = createClient();
    const { data, error } = await supabase.rpc('admin_list_accounts');
    if (error) {
        return [];
    }
    return asArray<AdminAccountRow>(data);
}

export async function fetchAdminAccount(id: string) {
    const supabase = createClient();
    const { data, error } = await supabase.rpc('admin_get_account', { p_tenant_id: id });
    if (error) {
        return null;
    }
    return data as Record<string, unknown> | null;
}

export async function fetchAdminAccountUsers(id: string) {
    const supabase = createClient();
    const { data } = await supabase.rpc('admin_account_users', { p_tenant_id: id });
    return asArray<Record<string, unknown>>(data);
}

export async function fetchActivity(filters: { tenantId?: string | null; actorId?: string | null; action?: string | null; area?: string | null; actorType?: string | null; from?: string | null; to?: string | null }) {
    const supabase = createClient();
    let query = supabase.from('activity_log').select('*').order('created_at', { ascending: false }).limit(200);
    if (filters.tenantId) {
        query = query.eq('tenant_id', filters.tenantId);
    }
    if (filters.actorId) {
        query = query.or(`actor_user_id.eq.${filters.actorId},actor_staff_id.eq.${filters.actorId},actor_id.eq.${filters.actorId}`);
    }
    if (filters.action) {
        query = query.eq('action', filters.action);
    }
    if (filters.area) {
        query = query.eq('area', filters.area);
    }
    if (filters.actorType) {
        query = query.eq('actor_type', filters.actorType);
    }
    if (filters.from) {
        query = query.gte('created_at', filters.from);
    }
    if (filters.to) {
        query = query.lte('created_at', filters.to);
    }
    const { data } = await query;
    return (data ?? []) as Array<Record<string, unknown>>;
}

export async function fetchNotes(tenantId: string) {
    const supabase = createClient();
    const { data } = await supabase.from('admin_account_notes').select('id, body, author_id, created_at').eq('tenant_id', tenantId).order('created_at', { ascending: false });
    return (data ?? []) as Array<{ id: string; body: string; author_id: string; created_at: string }>;
}

export async function fetchErrorRows(filters: { tenantId?: string | null; userId?: string | null; source?: string | null; route?: string | null; status?: string | null; version?: string | null; requestId?: string | null; from?: string | null; to?: string | null }) {
    const supabase = createClient();
    let query = supabase.from('app_error_log').select('*').order('occurred_at', { ascending: false }).limit(500);
    if (filters.tenantId) {
        query = query.eq('tenant_id', filters.tenantId);
    }
    if (filters.userId) {
        query = query.eq('user_id', filters.userId);
    }
    if (filters.source) {
        query = query.eq('source', filters.source);
    }
    if (filters.route) {
        query = query.ilike('route', `%${filters.route}%`);
    }
    if (filters.status) {
        query = query.eq('status_code', Number(filters.status));
    }
    if (filters.version) {
        query = query.eq('app_version', filters.version);
    }
    if (filters.requestId) {
        query = query.ilike('request_id', `%${filters.requestId}%`);
    }
    if (filters.from) {
        query = query.gte('occurred_at', filters.from);
    }
    if (filters.to) {
        query = query.lte('occurred_at', filters.to);
    }
    const { data } = await query;
    return (data ?? []) as Array<Record<string, unknown>>;
}

export async function fetchErrorGroups() {
    const supabase = createClient();
    const { data } = await supabase.from('app_error_groups').select('*');
    return (data ?? []) as Array<{ fingerprint: string; status: string; note: string | null; updated_at: string }>;
}

export async function fetchStaff() {
    const supabase = createClient();
    const { data } = await supabase.rpc('admin_list_staff');
    return asArray<{ user_id: string; role: string; status: string; invited_by: string | null; created_at: string; last_active_at: string | null; email: string | null; name: string | null }>(data);
}

export async function fetchStaffInvites() {
    const supabase = createClient();
    const { data } = await supabase.from('platform_staff_invites').select('id, email, role, status, created_at').eq('status', 'pending');
    return (data ?? []) as Array<{ id: string; email: string; role: string; status: string; created_at: string }>;
}

export async function searchAdmin(query: string) {
    const supabase = createClient();
    const { data } = await supabase.rpc('admin_search', { p_query: query });
    return (data ?? { accounts: [], errors: [] }) as { accounts: Array<{ id: string; name: string; slug: string }>; errors: Array<{ id: string; request_id: string; message: string; tenant_id: string | null }> };
}
