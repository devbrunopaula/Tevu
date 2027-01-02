import { headers } from 'next/headers';
import { getAccessContext } from '@/lib/auth/session';
import { createServiceRoleClient } from '@/lib/supabase/service-role';

export type ActivityActorType = 'user' | 'staff' | 'system' | 'api_key';
export type ActivityVisibility = 'tenant' | 'platform_only';

/** Event fields only. Actor identity is resolved on the server and cannot be supplied by the caller. */
export type LogActivityInput = {
    tenantId?: string | null;
    visibility: ActivityVisibility;
    area?: string;
    entityType?: string | null;
    entityId?: string | null;
    action: string;
    summary: string;
    target?: string | null;
    before?: unknown;
    after?: unknown;
    reason?: string | null;
};

export type ActivityActorSource =
    | { source: 'session' }
    | { source: 'api_key'; keyId: string; keyName: string }
    | { source: 'system'; job: string };

type ResolvedActor = {
    actorId: string | null;
    actorType: ActivityActorType;
    actorRole: string;
};

function requestMeta() {
    try {
        const incoming = headers();
        const forwarded = incoming.get('x-forwarded-for')?.split(',')[0]?.trim() ?? incoming.get('x-real-ip');
        return {
            ip: forwarded || null,
            userAgent: incoming.get('user-agent'),
            requestId: incoming.get('x-request-id') || incoming.get('x-tevu-request-id') || crypto.randomUUID(),
        };
    } catch {
        return { ip: null, userAgent: null, requestId: crypto.randomUUID() };
    }
}

async function resolveSessionActor(): Promise<ResolvedActor | null> {
    const access = await getAccessContext();
    if (!access.user) {
        return null;
    }
    const client = createServiceRoleClient();
    const staff = await client.from('platform_staff').select('role, status').eq('user_id', access.user.id).maybeSingle();
    const staffRow = staff.data as { role: string; status: string } | null;
    if (staffRow?.status === 'active') {
        return { actorId: access.user.id, actorType: 'staff', actorRole: staffRow.role };
    }
    return { actorId: access.user.id, actorType: 'user', actorRole: access.role ?? 'user' };
}

async function resolveActor(source: ActivityActorSource): Promise<ResolvedActor | null> {
    if (source.source === 'system') {
        const job = source.job.trim();
        if (!job) {
            return null;
        }
        return { actorId: null, actorType: 'system', actorRole: job };
    }
    if (source.source === 'api_key') {
        if (!source.keyId || !source.keyName.trim()) {
            return null;
        }
        return { actorId: source.keyId, actorType: 'api_key', actorRole: source.keyName.trim() };
    }
    return resolveSessionActor();
}

/** Append one activity row. Actor, IP, device, and request id come from the server session or a trusted server source. */
export async function logActivity(input: LogActivityInput, source: ActivityActorSource = { source: 'session' }): Promise<string | null> {
    try {
        const actor = await resolveActor(source);
        if (!actor) {
            return null;
        }
        const meta = requestMeta();
        const client = createServiceRoleClient();
        const { data, error } = await client.rpc('log_activity', {
            p_tenant_id: input.tenantId ?? null,
            p_actor_id: actor.actorId,
            p_actor_type: actor.actorType,
            p_actor_role: actor.actorRole,
            p_visibility: input.visibility,
            p_area: input.area ?? 'admin',
            p_entity_type: input.entityType ?? null,
            p_entity_id: input.entityId ?? null,
            p_action: input.action,
            p_summary: input.summary,
            p_target: input.target ?? (actor.actorType === 'api_key' ? actor.actorRole : null),
            p_before: input.before ?? null,
            p_after: input.after ?? null,
            p_reason: input.reason ?? null,
            p_ip: meta.ip,
            p_user_agent: meta.userAgent,
            p_request_id: meta.requestId,
        });
        if (error) {
            return null;
        }
        return typeof data === 'string' ? data : null;
    } catch {
        return null;
    }
}
