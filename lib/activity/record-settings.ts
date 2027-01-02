'use server';

import { recordTenantActivity } from '@/lib/activity/tenant';
import { requireAccess } from '@/lib/auth/session';

export async function recordSettingsActivityAction(summary: string, after?: Record<string, unknown>) {
    const access = await requireAccess('/settings/account');
    if (!access.tenant) {
        return;
    }
    await recordTenantActivity({
        tenantId: access.tenant.id,
        area: 'settings',
        action: 'settings.updated',
        summary,
        entityType: 'settings',
        entityId: access.tenant.id,
        after: after ?? null,
    });
}
