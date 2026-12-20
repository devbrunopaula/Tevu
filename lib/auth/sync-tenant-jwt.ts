import { createServiceRoleClient } from '@/lib/supabase/service-role';

/**
 * Writes the active workspace id into JWT app_metadata so RLS helpers stay in sync.
 * Server-only; uses the service role.
 */
export async function syncUserTenantJwt(userId: string, tenantId: string | null): Promise<void> {
    const admin = createServiceRoleClient();
    const existing = await admin.auth.admin.getUserById(userId);
    if (existing.error || !existing.data.user) {
        throw new Error('user_not_found');
    }
    const appMetadata = { ...(existing.data.user.app_metadata ?? {}), tenant_id: tenantId ?? null };
    const updated = await admin.auth.admin.updateUserById(userId, { app_metadata: appMetadata });
    if (updated.error) {
        throw new Error(updated.error.message);
    }
}