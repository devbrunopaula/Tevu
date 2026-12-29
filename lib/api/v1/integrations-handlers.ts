import { apiError } from '@/lib/api/v1/errors';
import { completeGuarded, guardApiRequest } from '@/lib/api/v1-guard';
import type { ApiV1Store } from '@/lib/api/v1/store';
import { parseOperatingMode } from '@/lib/integrations/operating-mode';
import { visibleIntegrations } from '@/lib/integrations/registry';
import { listDriverHos, listTruckPositions } from '@/lib/integrations/motive/live';
import { listPublicIntegrations } from '@/lib/integrations/store';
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
    const listed = await handleListIntegrations(request, store, now);
    if (!listed.ok) {
        return listed;
    }
    const body = (await listed.clone().json()) as { data?: Array<{ slug: string }> };
    const match = body.data?.find((row) => row.slug === slug);
    if (!match) {
        return Response.json({ error: { code: 'not_found', message: 'Integration not found.' } }, { status: 404 });
    }
    return Response.json({ data: match });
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
