import { createServiceRoleClient } from '@/lib/supabase/service-role';

export type ActivityLogInput = {
    tenantId: string | null;
    actorId?: string | null;
    actorRole?: string | null;
    action: string;
    summary: string;
    entityType?: string | null;
    entityId?: string | null;
    target?: string | null;
    before?: Record<string, unknown> | null;
    after?: Record<string, unknown> | null;
    reason?: string | null;
};

/**
 * Writes a billing (or other) activity row when public.activity_log exists.
 * The admin console owns that table. Until it is present, this is a no-op.
 */
export async function logActivity(input: ActivityLogInput): Promise<void> {
    try {
        const supabase = createServiceRoleClient();
        const { error } = await supabase.from('activity_log').insert({
            tenant_id: input.tenantId,
            actor_id: input.actorId ?? null,
            actor_type: input.actorId ? 'tenant_user' : 'system',
            actor_role: input.actorRole ?? null,
            visibility: 'tenant',
            area: 'billing',
            entity_type: input.entityType ?? 'billing',
            entity_id: input.entityId ?? input.tenantId,
            action: input.action,
            summary: input.summary,
            target: input.target ?? null,
            before: input.before ?? null,
            after: input.after ?? null,
            reason: input.reason ?? null,
        });
        if (error) {
            // Missing table or grant: later admin-console wiring can fill this in.
            return;
        }
    } catch {
        return;
    }
}
