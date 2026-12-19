import { isUuid } from '@/lib/loads/files';

/** One presence room per tenant, so a signed-in member is visible on every page of that carrier. */
export function presenceChannelName(tenantId: string): string {
    return `presence:tenant:${tenantId}`;
}

type PresenceMeta = { user_id?: unknown };

/**
 * User ids currently in a Supabase presence state.
 * The map key is the presence key (the user id). Each meta may repeat it.
 */
export function onlineUserIdsFromPresence(state: Record<string, readonly PresenceMeta[] | undefined> | null | undefined): string[] {
    const ids = new Set<string>();
    if (!state) {
        return [];
    }
    for (const [key, metas] of Object.entries(state)) {
        if (isUuid(key)) {
            ids.add(key);
        }
        for (const meta of metas ?? []) {
            if (typeof meta?.user_id === 'string' && isUuid(meta.user_id)) {
                ids.add(meta.user_id);
            }
        }
    }
    return Array.from(ids).sort();
}
