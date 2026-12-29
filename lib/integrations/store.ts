import { decryptSecret, encryptSecret } from '@/lib/integrations/crypto';
import { parseMotiveSyncSettings, type MotiveSyncSettings } from '@/lib/integrations/sync-settings';
import { createServiceRoleClient } from '@/lib/supabase/service-role';

export const INTEGRATION_PUBLIC_COLUMNS =
    'id, tenant_id, provider, status, external_company_id, external_company_name, scopes, token_expires_at, sync_settings, last_synced_at, connected_by, created_at, updated_at';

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

export async function writeSyncLog(input: {
    tenantId: string;
    integrationId: string;
    provider: string;
    feed: string;
    status: 'running' | 'success' | 'error';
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
