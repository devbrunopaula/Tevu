import { logActivity, type LogActivityInput } from '@/lib/activity/log';

export async function recordApiKeyActivity(input: {
    tenantId: string;
    keyId: string;
    keyName: string;
    area: string;
    action: string;
    summary: string;
    entityType?: string | null;
    entityId?: string | null;
    before?: unknown;
    after?: unknown;
}): Promise<string | null> {
    return logActivity(
        {
            tenantId: input.tenantId,
            visibility: 'tenant',
            area: input.area,
            action: input.action,
            summary: input.summary,
            target: input.keyName,
            entityType: input.entityType ?? null,
            entityId: input.entityId ?? null,
            before: input.before ?? null,
            after: input.after ?? null,
        },
        { source: 'api_key', keyId: input.keyId, keyName: input.keyName },
    );
}

export async function recordTenantActivity(input: Omit<LogActivityInput, 'visibility'>): Promise<string | null> {
    return logActivity({
        ...input,
        visibility: 'tenant',
        area: input.area ?? 'settings',
    });
}

export { activityActionLabel, activityDiffRows, formatActivityTimestamp } from '@/lib/activity/format';
