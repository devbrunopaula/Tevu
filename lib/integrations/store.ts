import { decryptSecret, encryptSecret } from '@/lib/integrations/crypto';
import { parseMotiveFeedStatus, parseMotiveSyncSettings, type MotiveFeedStatus, type MotiveSyncSettings } from '@/lib/integrations/sync-settings';
import { createServiceRoleClient } from '@/lib/supabase/service-role';

export const INTEGRATION_PUBLIC_COLUMNS =
    'id, tenant_id, provider, status, external_company_id, external_company_name, scopes, token_expires_at, sync_settings, feed_status, last_synced_at, connected_by, created_at, updated_at';

export type TenantIntegrationPublic = {
    id: string;
    tenantId: string;
    provider: string;
    status: string;
    externalCompanyId: string | null;
    externalCompanyName: string | null;
    scopes: string[];
    tokenExpiresAt: string | null;
    syncSettings: MotiveSyncSettings;
    feedStatus: MotiveFeedStatus;
    lastSyncedAt: string | null;
    connectedBy: string | null;
};

export type TenantIntegrationSecret = TenantIntegrationPublic & {
    accessToken: string | null;
    refreshToken: string | null;
};

function asStringArray(value: unknown): string[] {
    return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
}

function mapPublic(row: Record<string, unknown>): TenantIntegrationPublic {
    return {
        id: String(row.id),
        tenantId: String(row.tenant_id),
        provider: String(row.provider),
        status: String(row.status),
        externalCompanyId: typeof row.external_company_id === 'string' ? row.external_company_id : null,
        externalCompanyName: typeof row.external_company_name === 'string' ? row.external_company_name : null,
        scopes: asStringArray(row.scopes),
        tokenExpiresAt: typeof row.token_expires_at === 'string' ? row.token_expires_at : null,
        syncSettings: parseMotiveSyncSettings(row.sync_settings),
        feedStatus: parseMotiveFeedStatus(row.feed_status),
        lastSyncedAt: typeof row.last_synced_at === 'string' ? row.last_synced_at : null,
        connectedBy: typeof row.connected_by === 'string' ? row.connected_by : null,
    };
}

export async function listPublicIntegrations(tenantId: string): Promise<TenantIntegrationPublic[]> {
    const admin = createServiceRoleClient();
    const { data, error } = await admin.from('tenant_integrations').select(INTEGRATION_PUBLIC_COLUMNS).eq('tenant_id', tenantId);
    if (error) {
        throw error;
    }
    return ((data ?? []) as Record<string, unknown>[]).map(mapPublic);
}

export async function getPublicIntegration(tenantId: string, provider: string): Promise<TenantIntegrationPublic | null> {
    const admin = createServiceRoleClient();
    const { data, error } = await admin
        .from('tenant_integrations')
        .select(INTEGRATION_PUBLIC_COLUMNS)
        .eq('tenant_id', tenantId)
        .eq('provider', provider)
        .maybeSingle();
    if (error) {
        throw error;
    }
    return data ? mapPublic(data as Record<string, unknown>) : null;
}

export async function getSecretIntegration(tenantId: string, provider: string): Promise<TenantIntegrationSecret | null> {
    const admin = createServiceRoleClient();
    const { data, error } = await admin
        .from('tenant_integrations')
        .select(`${INTEGRATION_PUBLIC_COLUMNS}, access_token_encrypted, refresh_token_encrypted`)
        .eq('tenant_id', tenantId)
        .eq('provider', provider)
        .maybeSingle();
    if (error) {
        throw error;
    }
    if (!data) {
        return null;
    }
    const row = data as Record<string, unknown>;
    const access = typeof row.access_token_encrypted === 'string' ? decryptSecret(row.access_token_encrypted) : null;
    const refresh = typeof row.refresh_token_encrypted === 'string' ? decryptSecret(row.refresh_token_encrypted) : null;
    return { ...mapPublic(row), accessToken: access, refreshToken: refresh };
}

export async function upsertMotiveConnection(input: {
    tenantId: string;
    userId: string;
    accessToken: string;
    refreshToken: string | null;
    expiresAt: string;
    scopes: string[];
    companyId: string | null;
    companyName: string | null;
}): Promise<TenantIntegrationPublic> {
    const admin = createServiceRoleClient();
    const payload = {
        tenant_id: input.tenantId,
        provider: 'motive',
        status: 'connected',
        external_company_id: input.companyId,
        external_company_name: input.companyName,
        scopes: input.scopes,
        access_token_encrypted: encryptSecret(input.accessToken),
        refresh_token_encrypted: input.refreshToken ? encryptSecret(input.refreshToken) : null,
        token_expires_at: input.expiresAt,
        connected_by: input.userId,
    };
    const { data, error } = await admin
        .from('tenant_integrations')
        .upsert(payload, { onConflict: 'tenant_id,provider' })
        .select(INTEGRATION_PUBLIC_COLUMNS)
        .single();
    if (error || !data) {
        throw error ?? new Error('Could not save Motive connection.');
    }
    return mapPublic(data as Record<string, unknown>);
}

export async function updateMotiveTokens(input: {
    tenantId: string;
    accessToken: string;
    refreshToken: string | null;
    expiresAt: string;
}): Promise<void> {
    const admin = createServiceRoleClient();
    const { error } = await admin
        .from('tenant_integrations')
        .update({
            access_token_encrypted: encryptSecret(input.accessToken),
            refresh_token_encrypted: input.refreshToken ? encryptSecret(input.refreshToken) : null,
            token_expires_at: input.expiresAt,
            status: 'connected',
        })
        .eq('tenant_id', input.tenantId)
        .eq('provider', 'motive');
    if (error) {
        throw error;
    }
}

export async function disconnectMotive(tenantId: string): Promise<void> {
    const admin = createServiceRoleClient();
    const { error } = await admin
        .from('tenant_integrations')
        .update({
            status: 'disconnected',
            access_token_encrypted: null,
            refresh_token_encrypted: null,
            token_expires_at: null,
            external_company_id: null,
            external_company_name: null,
            scopes: [],
        })
        .eq('tenant_id', tenantId)
        .eq('provider', 'motive');
    if (error) {
        throw error;
    }
}

export async function saveMotiveSyncSettings(tenantId: string, settings: MotiveSyncSettings): Promise<TenantIntegrationPublic | null> {
    const admin = createServiceRoleClient();
    const { data, error } = await admin
        .from('tenant_integrations')
        .update({ sync_settings: settings })
        .eq('tenant_id', tenantId)
        .eq('provider', 'motive')
        .select(INTEGRATION_PUBLIC_COLUMNS)
        .maybeSingle();
    if (error) {
        throw error;
    }
    return data ? mapPublic(data as Record<string, unknown>) : null;
}

export async function markMotiveSynced(tenantId: string, at: string): Promise<void> {
    const admin = createServiceRoleClient();
    await admin.from('tenant_integrations').update({ last_synced_at: at }).eq('tenant_id', tenantId).eq('provider', 'motive');
}

export async function markMotiveNeedsReauth(tenantId: string): Promise<void> {
    const admin = createServiceRoleClient();
    await admin.from('tenant_integrations').update({ status: 'needs_reauth' }).eq('tenant_id', tenantId).eq('provider', 'motive');
    const { data: owners } = await admin.from('tenant_memberships').select('user_id').eq('tenant_id', tenantId).eq('role', 'tenant_owner').eq('status', 'active');
    const ownerId = Array.isArray(owners) && owners[0] && typeof owners[0].user_id === 'string' ? owners[0].user_id : null;
    await admin.from('notifications').insert({
        tenant_id: tenantId,
        user_id: ownerId,
        type: 'system',
        title: 'Reconnect Motive',
        body: 'Motive rejected the connection. Reconnect Motive to keep telematics syncing.',
        href: '/settings/marketplace/motive?tab=configuration',
        dedupe_key: `motive-needs-reauth:${tenantId}`,
    });
}

export async function saveMotiveFeedStatus(tenantId: string, feedStatus: MotiveFeedStatus): Promise<void> {
    const admin = createServiceRoleClient();
    await admin.from('tenant_integrations').update({ feed_status: feedStatus }).eq('tenant_id', tenantId).eq('provider', 'motive');
}

export async function readMotiveSyncCursors(tenantId: string): Promise<Record<string, string>> {
    const admin = createServiceRoleClient();
    const { data } = await admin.from('tenant_integrations').select('sync_cursors').eq('tenant_id', tenantId).eq('provider', 'motive').maybeSingle();
    const raw = data && typeof data === 'object' ? (data as { sync_cursors?: unknown }).sync_cursors : null;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        return {};
    }
    const out: Record<string, string> = {};
    for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
        if (typeof value === 'string' && value) {
            out[key] = value;
        }
    }
    return out;
}

export async function saveMotiveSyncCursors(tenantId: string, cursors: Record<string, string>): Promise<void> {
    const admin = createServiceRoleClient();
    await admin.from('tenant_integrations').update({ sync_cursors: cursors }).eq('tenant_id', tenantId).eq('provider', 'motive');
}

/** Returns false when another run already holds the tenant lock. */
export async function acquireMotiveSyncLock(tenantId: string, holdMs: number): Promise<boolean> {
    const admin = createServiceRoleClient();
    const now = new Date();
    const until = new Date(now.getTime() + holdMs).toISOString();
    const { data } = await admin
        .from('tenant_integrations')
        .select('sync_lock_until')
        .eq('tenant_id', tenantId)
        .eq('provider', 'motive')
        .maybeSingle();
    const lockedUntil = data && typeof (data as { sync_lock_until?: unknown }).sync_lock_until === 'string' ? Date.parse((data as { sync_lock_until: string }).sync_lock_until) : 0;
    if (lockedUntil > now.getTime()) {
        return false;
    }
    let query = admin.from('tenant_integrations').update({ sync_lock_until: until }).eq('tenant_id', tenantId).eq('provider', 'motive');
    query = lockedUntil ? query.eq('sync_lock_until', (data as { sync_lock_until: string }).sync_lock_until) : query.is('sync_lock_until', null);
    const { data: updated, error } = await query.select('id').maybeSingle();
    return !error && Boolean(updated);
}

export async function releaseMotiveSyncLock(tenantId: string): Promise<void> {
    const admin = createServiceRoleClient();
    await admin.from('tenant_integrations').update({ sync_lock_until: null }).eq('tenant_id', tenantId).eq('provider', 'motive');
}

export async function upsertQuickBooksConnection(input: {
    tenantId: string;
    userId: string;
    accessToken: string;
    refreshToken: string | null;
    expiresAt: string;
    scopes: string[];
    companyId: string | null;
    companyName: string | null;
    syncSettings?: unknown;
}): Promise<TenantIntegrationPublic> {
    const admin = createServiceRoleClient();
    const payload: Record<string, unknown> = {
        tenant_id: input.tenantId,
        provider: 'quickbooks',
        status: 'connected',
        external_company_id: input.companyId,
        external_company_name: input.companyName,
        scopes: input.scopes,
        access_token_encrypted: encryptSecret(input.accessToken),
        refresh_token_encrypted: input.refreshToken ? encryptSecret(input.refreshToken) : null,
        token_expires_at: input.expiresAt,
        connected_by: input.userId,
    };
    if (input.syncSettings) {
        payload.sync_settings = input.syncSettings;
    }
    const { data, error } = await admin
        .from('tenant_integrations')
        .upsert(payload, { onConflict: 'tenant_id,provider' })
        .select(INTEGRATION_PUBLIC_COLUMNS)
        .single();
    if (error || !data) {
        throw error ?? new Error('Could not save QuickBooks connection.');
    }
    return mapPublic(data as Record<string, unknown>);
}

export async function updateQuickBooksTokens(input: {
    tenantId: string;
    accessToken: string;
    refreshToken: string | null;
    expiresAt: string;
}): Promise<void> {
    const admin = createServiceRoleClient();
    const { error } = await admin
        .from('tenant_integrations')
        .update({
            access_token_encrypted: encryptSecret(input.accessToken),
            refresh_token_encrypted: input.refreshToken ? encryptSecret(input.refreshToken) : null,
            token_expires_at: input.expiresAt,
            status: 'connected',
        })
        .eq('tenant_id', input.tenantId)
        .eq('provider', 'quickbooks');
    if (error) {
        throw error;
    }
}

export async function disconnectQuickBooks(tenantId: string): Promise<void> {
    const admin = createServiceRoleClient();
    const { error } = await admin
        .from('tenant_integrations')
        .update({
            status: 'disconnected',
            access_token_encrypted: null,
            refresh_token_encrypted: null,
            token_expires_at: null,
            external_company_id: null,
            external_company_name: null,
            scopes: [],
        })
        .eq('tenant_id', tenantId)
        .eq('provider', 'quickbooks');
    if (error) {
        throw error;
    }
}

export async function readQuickBooksSyncSettingsRaw(tenantId: string): Promise<unknown> {
    const admin = createServiceRoleClient();
    const { data } = await admin.from('tenant_integrations').select('sync_settings').eq('tenant_id', tenantId).eq('provider', 'quickbooks').maybeSingle();
    return data && typeof data === 'object' ? (data as { sync_settings?: unknown }).sync_settings : null;
}

export async function saveQuickBooksSyncSettings(tenantId: string, settings: unknown): Promise<TenantIntegrationPublic | null> {
    const admin = createServiceRoleClient();
    const { data, error } = await admin
        .from('tenant_integrations')
        .update({ sync_settings: settings })
        .eq('tenant_id', tenantId)
        .eq('provider', 'quickbooks')
        .select(INTEGRATION_PUBLIC_COLUMNS)
        .maybeSingle();
    if (error) {
        throw error;
    }
    return data ? mapPublic(data as Record<string, unknown>) : null;
}

export async function markQuickBooksSynced(tenantId: string, at: string): Promise<void> {
    const admin = createServiceRoleClient();
    await admin.from('tenant_integrations').update({ last_synced_at: at }).eq('tenant_id', tenantId).eq('provider', 'quickbooks');
}

export async function markQuickBooksNeedsReauth(tenantId: string): Promise<void> {
    const admin = createServiceRoleClient();
    await admin.from('tenant_integrations').update({ status: 'needs_reauth' }).eq('tenant_id', tenantId).eq('provider', 'quickbooks');
    const { data: owners } = await admin.from('tenant_memberships').select('user_id').eq('tenant_id', tenantId).eq('role', 'tenant_owner').eq('status', 'active');
    const ownerId = Array.isArray(owners) && owners[0] && typeof owners[0].user_id === 'string' ? owners[0].user_id : null;
    await admin.from('notifications').insert({
        tenant_id: tenantId,
        user_id: ownerId,
        type: 'system',
        title: 'Reconnect QuickBooks',
        body: 'QuickBooks rejected the connection. Reconnect QuickBooks to keep accounting in sync.',
        href: '/settings/marketplace/quickbooks?tab=configuration',
        dedupe_key: `quickbooks-needs-reauth:${tenantId}`,
    });
}

export async function saveQuickBooksFeedStatus(tenantId: string, feedStatus: Record<string, string>): Promise<void> {
    const admin = createServiceRoleClient();
    await admin.from('tenant_integrations').update({ feed_status: feedStatus }).eq('tenant_id', tenantId).eq('provider', 'quickbooks');
}

export async function readQuickBooksSyncCursors(tenantId: string): Promise<Record<string, string>> {
    const admin = createServiceRoleClient();
    const { data } = await admin.from('tenant_integrations').select('sync_cursors').eq('tenant_id', tenantId).eq('provider', 'quickbooks').maybeSingle();
    const raw = data && typeof data === 'object' ? (data as { sync_cursors?: unknown }).sync_cursors : null;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        return {};
    }
    const out: Record<string, string> = {};
    for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
        if (typeof value === 'string' && value) {
            out[key] = value;
        }
    }
    return out;
}

export async function saveQuickBooksSyncCursors(tenantId: string, cursors: Record<string, string>): Promise<void> {
    const admin = createServiceRoleClient();
    await admin.from('tenant_integrations').update({ sync_cursors: cursors }).eq('tenant_id', tenantId).eq('provider', 'quickbooks');
}

export async function acquireQuickBooksSyncLock(tenantId: string, holdMs: number): Promise<boolean> {
    const admin = createServiceRoleClient();
    const now = new Date();
    const until = new Date(now.getTime() + holdMs).toISOString();
    const { data } = await admin
        .from('tenant_integrations')
        .select('sync_lock_until')
        .eq('tenant_id', tenantId)
        .eq('provider', 'quickbooks')
        .maybeSingle();
    const lockedUntil = data && typeof (data as { sync_lock_until?: unknown }).sync_lock_until === 'string' ? Date.parse((data as { sync_lock_until: string }).sync_lock_until) : 0;
    if (lockedUntil > now.getTime()) {
        return false;
    }
    let query = admin.from('tenant_integrations').update({ sync_lock_until: until }).eq('tenant_id', tenantId).eq('provider', 'quickbooks');
    query = lockedUntil ? query.eq('sync_lock_until', (data as { sync_lock_until: string }).sync_lock_until) : query.is('sync_lock_until', null);
    const { data: updated, error } = await query.select('id').maybeSingle();
    return !error && Boolean(updated);
}

export async function releaseQuickBooksSyncLock(tenantId: string): Promise<void> {
    const admin = createServiceRoleClient();
    await admin.from('tenant_integrations').update({ sync_lock_until: null }).eq('tenant_id', tenantId).eq('provider', 'quickbooks');
}

export async function isQuickBooksSyncRunning(tenantId: string): Promise<boolean> {
    const admin = createServiceRoleClient();
    const { data } = await admin
        .from('tenant_integrations')
        .select('sync_lock_until')
        .eq('tenant_id', tenantId)
        .eq('provider', 'quickbooks')
        .maybeSingle();
    const lockedUntil = data && typeof (data as { sync_lock_until?: unknown }).sync_lock_until === 'string' ? Date.parse((data as { sync_lock_until: string }).sync_lock_until) : 0;
    return lockedUntil > Date.now();
}

export type IntegrationSyncLogSnapshot = {
    feed: string;
    status: string;
    recordsUpserted: number;
    finishedAt: string | null;
    error: string | null;
};

export async function listLatestIntegrationSyncLogs(tenantId: string, integrationId: string): Promise<Record<string, IntegrationSyncLogSnapshot>> {
    const admin = createServiceRoleClient();
    const { data, error } = await admin
        .from('integration_sync_logs')
        .select('feed, status, records_upserted, finished_at, error, started_at')
        .eq('tenant_id', tenantId)
        .eq('integration_id', integrationId)
        .order('started_at', { ascending: false })
        .limit(48);
    if (error) {
        throw error;
    }
    const out: Record<string, IntegrationSyncLogSnapshot> = {};
    for (const row of data ?? []) {
        const feed = String((row as { feed: string }).feed);
        if (out[feed]) {
            continue;
        }
        out[feed] = {
            feed,
            status: String((row as { status: string }).status),
            recordsUpserted: Number((row as { records_upserted?: number }).records_upserted ?? 0),
            finishedAt: typeof (row as { finished_at?: unknown }).finished_at === 'string' ? (row as { finished_at: string }).finished_at : null,
            error: typeof (row as { error?: unknown }).error === 'string' ? (row as { error: string }).error : null,
        };
    }
    return out;
}

export async function writeSyncLog(input: {
    tenantId: string;
    integrationId: string;
    provider: string;
    feed: string;
    status: 'running' | 'success' | 'error' | 'unauthorized' | 'not_in_plan';
    recordsUpserted?: number;
    error?: string | null;
    startedAt: string;
    finishedAt?: string | null;
    id?: string;
}): Promise<string> {
    const admin = createServiceRoleClient();
    if (input.id) {
        await admin
            .from('integration_sync_logs')
            .update({
                status: input.status,
                records_upserted: input.recordsUpserted ?? 0,
                error: input.error ?? null,
                finished_at: input.finishedAt ?? null,
            })
            .eq('id', input.id)
            .eq('tenant_id', input.tenantId);
        return input.id;
    }
    const { data, error } = await admin
        .from('integration_sync_logs')
        .insert({
            tenant_id: input.tenantId,
            integration_id: input.integrationId,
            provider: input.provider,
            feed: input.feed,
            status: input.status,
            records_upserted: input.recordsUpserted ?? 0,
            error: input.error ?? null,
            started_at: input.startedAt,
            finished_at: input.finishedAt ?? null,
        })
        .select('id')
        .single();
    if (error || !data) {
        throw error ?? new Error('Could not write sync log.');
    }
    return String((data as { id: string }).id);
}
