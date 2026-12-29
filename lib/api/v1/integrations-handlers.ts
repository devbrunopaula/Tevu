import { apiError } from '@/lib/api/v1/errors';
import { completeGuarded, guardApiRequest } from '@/lib/api/v1-guard';
import type { ApiV1Store } from '@/lib/api/v1/store';
import { parseOperatingMode } from '@/lib/integrations/operating-mode';
import { visibleIntegrations } from '@/lib/integrations/registry';
import { listDriverHos, listTruckPositions } from '@/lib/integrations/motive/live';
import { buildMotiveFeedStatusPayload } from '@/lib/integrations/motive/permissions';
import { buildQuickBooksFeedStatusPayload } from '@/lib/integrations/quickbooks/permissions';
import { parseQuickBooksSyncSettings } from '@/lib/integrations/quickbooks/settings';
import { isQuickBooksSyncRunning, listLatestIntegrationSyncLogs, listPublicIntegrations, readQuickBooksSyncSettingsRaw } from '@/lib/integrations/store';
import { createServiceRoleClient } from '@/lib/supabase/service-role';

export async function handleListIntegrations(request: Request, store: ApiV1Store, now = new Date()) {
    const auth = await guardApiRequest(request, store, 'integrations:read', now);
    if (!auth.ok) {
        return auth.response;
    }

    const admin = createServiceRoleClient();
    const tenant = await admin.from('tenants').select('operating_mode').eq('id', auth.tenantId).maybeSingle();
    const operatingMode = parseOperatingMode(tenant.data?.operating_mode);
    const catalog = visibleIntegrations({ role: 'tenant_owner', operatingMode });
    let connections: Awaited<ReturnType<typeof listPublicIntegrations>> = [];
    try {
        connections = await listPublicIntegrations(auth.tenantId);
    } catch {
        return completeGuarded(request, store, auth, apiError(503, 'unavailable', 'Integrations are temporarily unavailable.'), now);
    }

    const byProvider = new Map(connections.map((row) => [row.provider, row]));
    const data = catalog.map((item) => {
        const connection = byProvider.get(item.slug === 'efs-wex' ? 'efs_wex' : item.slug === 'dat-one' ? 'dat_one' : item.slug);
        return {
            slug: item.slug,
            name: item.name,
            category: item.category,
            availability: item.availability,
            status: connection?.status ?? 'disconnected',
            company_name: connection?.externalCompanyName ?? null,
            scopes: connection?.scopes ?? [],
            last_synced_at: connection?.lastSyncedAt ?? null,
        };
    });

    return completeGuarded(request, store, auth, Response.json({ data }), now);
}

export async function handleGetIntegration(request: Request, store: ApiV1Store, slug: string, now = new Date()) {
    const auth = await guardApiRequest(request, store, 'integrations:read', now);
    if (!auth.ok) {
        return auth.response;
    }
    const listed = await handleListIntegrations(request, store, now);
    if (!listed.ok) {
        return listed;
    }
    const body = (await listed.clone().json()) as { data?: Array<Record<string, unknown>> };
    const match = body.data?.find((row) => row.slug === slug);
    if (!match) {
        return Response.json({ error: { code: 'not_found', message: 'Integration not found.' } }, { status: 404 });
    }
    if (slug === 'quickbooks') {
        let connections: Awaited<ReturnType<typeof listPublicIntegrations>> = [];
        try {
            connections = await listPublicIntegrations(auth.tenantId);
        } catch {
            return completeGuarded(request, store, auth, apiError(503, 'unavailable', 'Integrations are temporarily unavailable.'), now);
        }
        const connection = connections.find((row) => row.provider === 'quickbooks');
        const settings = parseQuickBooksSyncSettings(await readQuickBooksSyncSettingsRaw(auth.tenantId).catch(() => null));
        if (!connection) {
            return completeGuarded(
                request,
                store,
                auth,
                Response.json({ data: { ...match, mappings: settings.mappings, webhook_url: '/api/integrations/quickbooks/webhook' } }),
                now,
            );
        }
        let logsByFeed: Awaited<ReturnType<typeof listLatestIntegrationSyncLogs>> = {};
        try {
            logsByFeed = await listLatestIntegrationSyncLogs(auth.tenantId, connection.id);
        } catch {
            logsByFeed = {};
        }
        const logSnapshots = Object.fromEntries(
            Object.entries(logsByFeed).map(([feed, row]) => [feed, { status: row.status, recordsUpserted: row.recordsUpserted, finishedAt: row.finishedAt }]),
        );
        const data = {
            ...match,
            feed_status: connection.feedStatus,
            mappings: settings.mappings,
            webhook_url: '/api/integrations/quickbooks/webhook',
            quickbooks_data_feeds: buildQuickBooksFeedStatusPayload({
                connectionStatus: connection.status,
                feedStatus: connection.feedStatus,
                logsByFeed: logSnapshots,
                lastSyncedAt: connection.lastSyncedAt,
                syncRunning: await isQuickBooksSyncRunning(auth.tenantId).catch(() => false),
            }),
        };
        return completeGuarded(request, store, auth, Response.json({ data }), now);
    }
    if (slug !== 'motive') {
        return completeGuarded(request, store, auth, Response.json({ data: match }), now);
    }
    let connections: Awaited<ReturnType<typeof listPublicIntegrations>> = [];
    try {
        connections = await listPublicIntegrations(auth.tenantId);
    } catch {
        return completeGuarded(request, store, auth, apiError(503, 'unavailable', 'Integrations are temporarily unavailable.'), now);
    }
    const connection = connections.find((row) => row.provider === 'motive');
    if (!connection) {
        return completeGuarded(request, store, auth, Response.json({ data: match }), now);
    }
    let logsByFeed: Awaited<ReturnType<typeof listLatestIntegrationSyncLogs>> = {};
    try {
        logsByFeed = await listLatestIntegrationSyncLogs(auth.tenantId, connection.id);
    } catch {
        logsByFeed = {};
    }
    const logSnapshots = Object.fromEntries(
        Object.entries(logsByFeed).map(([feed, row]) => [
            feed,
            { status: row.status, recordsUpserted: row.recordsUpserted, finishedAt: row.finishedAt },
        ]),
    );
    const data = {
        ...match,
        feed_status: connection.feedStatus,
        motive_data_feeds: buildMotiveFeedStatusPayload({
            scopes: connection.scopes,
            connectionStatus: connection.status,
            feedStatus: connection.feedStatus,
            logsByFeed: logSnapshots,
        }),
    };
    return completeGuarded(request, store, auth, Response.json({ data }), now);
}

async function requireOwnAuthority(request: Request, store: ApiV1Store, now: Date) {
    const auth = await guardApiRequest(request, store, 'integrations:read', now);
    if (!auth.ok) {
        return auth;
    }
    const admin = createServiceRoleClient();
    const tenant = await admin.from('tenants').select('operating_mode').eq('id', auth.tenantId).maybeSingle();
    if (parseOperatingMode(tenant.data?.operating_mode) !== 'own_authority') {
        return { ok: false as const, response: apiError(404, 'not_found', 'Integration not found.') };
    }
    return auth;
}

export async function handleMotiveLocations(request: Request, store: ApiV1Store, now = new Date()) {
    const auth = await requireOwnAuthority(request, store, now);
    if (!auth.ok) {
        return auth.response;
    }
    const data = await listTruckPositions(auth.tenantId);
    return completeGuarded(request, store, auth, Response.json({ data }), now);
}

export async function handleMotiveHos(request: Request, store: ApiV1Store, now = new Date()) {
    const auth = await requireOwnAuthority(request, store, now);
    if (!auth.ok) {
        return auth.response;
    }
    const data = await listDriverHos(auth.tenantId);
    return completeGuarded(request, store, auth, Response.json({ data }), now);
}

export async function handleMotiveDrivers(request: Request, store: ApiV1Store, now = new Date()) {
    const auth = await requireOwnAuthority(request, store, now);
    if (!auth.ok) {
        return auth.response;
    }
    const admin = createServiceRoleClient();
    const { data, error } = await admin
        .from('motive_driver_links')
        .select('motive_driver_id, first_name, last_name, email, license_state, status, matched_by, user_id')
        .eq('tenant_id', auth.tenantId)
        .order('last_name');
    if (error) {
        return completeGuarded(request, store, auth, apiError(503, 'unavailable', 'Driver links are temporarily unavailable.'), now);
    }
    return completeGuarded(request, store, auth, Response.json({ data: data ?? [] }), now);
}
