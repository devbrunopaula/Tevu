import { AVATAR_BUCKET } from '@/lib/account/settings';
import type { NotificationDraft } from '@/lib/notifications/billing-copy';
import type { BillingSnapshot } from '@/lib/notifications/billing-copy';
import { NotificationHttpError, type NotificationRepository, type StoredNotification } from '@/lib/notifications/handlers';
import { isNotificationType } from '@/lib/notifications/presentation';
import { resolveSenderAvatarUrl } from '@/lib/notifications/sender-avatar';
import { createClient } from '@/lib/supabase/server';
import { createServiceRoleClient } from '@/lib/supabase/service-role';

type NotificationRow = {
    id: string;
    tenant_id: string;
    user_id: string | null;
    type: string;
    title: string;
    body: string;
    href: string | null;
    read: boolean;
    created_at: string;
    sender_id: string | null;
    dedupe_key: string | null;
};

const USER_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type SenderProfile = {
    name: string | null;
    avatarUrl: string | null;
};

function asStored(row: NotificationRow, sender: SenderProfile | null): StoredNotification | null {
    if (!isNotificationType(row.type)) {
        return null;
    }
    return {
        id: row.id,
        tenantId: row.tenant_id,
        userId: row.user_id,
        type: row.type,
        title: row.title,
        body: row.body,
        href: row.href,
        read: row.read === true,
        createdAt: row.created_at,
        senderName: sender?.name ?? null,
        senderAvatarUrl: sender?.avatarUrl ?? null,
        senderId: row.sender_id,
        dedupeKey: row.dedupe_key,
    };
}

function userFilter(userId: string): string {
    if (!USER_UUID.test(userId)) {
        throw new NotificationHttpError(400, 'Signed-in user is not valid.');
    }
    return `user_id.is.null,user_id.eq.${userId}`;
}

async function senderProfiles(senderIds: string[]): Promise<Map<string, SenderProfile>> {
    const profiles = new Map<string, SenderProfile>();
    if (senderIds.length === 0) {
        return profiles;
    }
    const service = createServiceRoleClient();
    const { data, error } = await service.from('user_profiles').select('id, full_name, display_name, avatar_path').in('id', senderIds);
    if (error || !data) {
        return profiles;
    }
    await Promise.all(
        (data as Array<{ id: string; full_name: string | null; display_name: string | null; avatar_path: string | null }>).map(async (profile) => {
            const name = profile.display_name?.trim() || profile.full_name?.trim() || '';
            const avatarUrl = await resolveSenderAvatarUrl(profile.id, profile.avatar_path, async (avatarPath, expiresIn) => {
                const signed = await service.storage.from(AVATAR_BUCKET).createSignedUrl(avatarPath, expiresIn);
                return { signedUrl: signed.data?.signedUrl ?? null, error: signed.error };
            });
            profiles.set(profile.id, { name: name || null, avatarUrl });
        }),
    );
    return profiles;
}

function mapRows(rows: NotificationRow[], profiles: Map<string, SenderProfile>): StoredNotification[] {
    return rows.flatMap((row) => {
        const sender = row.sender_id ? (profiles.get(row.sender_id) ?? null) : null;
        const stored = asStored(row, sender);
        return stored ? [stored] : [];
    });
}

export function createNotificationWriter() {
    return {
        async insert(draft: NotificationDraft) {
            const service = createServiceRoleClient();
            const { error } = await service.from('notifications').insert({
                tenant_id: draft.tenantId,
                user_id: draft.userId ?? null,
                type: draft.type,
                title: draft.title,
                body: draft.body,
                href: draft.href,
                sender_id: draft.senderId ?? null,
                dedupe_key: draft.dedupeKey,
            });
            if (!error) {
                return;
            }
            if (error.code !== '23505') {
                console.error('Notification insert failed.');
                throw new NotificationHttpError(500, 'Could not save the notification.');
            }
            const { error: refreshError } = await service
                .from('notifications')
                .update({ title: draft.title, body: draft.body })
                .eq('tenant_id', draft.tenantId)
                .eq('dedupe_key', draft.dedupeKey)
                .eq('read', false);
            if (refreshError) {
                console.error('Notification refresh failed.');
                throw new NotificationHttpError(500, 'Could not save the notification.');
            }
        },
    };
}

export function createNotificationRepository(): NotificationRepository & {
    billing: { find(tenantId: string): Promise<BillingSnapshot | null> };
} {
    const userClient = createClient();

    return {
        billing: {
            async find(tenantId) {
                const service = createServiceRoleClient();
                const { data, error } = await service.from('tenant_billing').select('stripe_subscription_id, stripe_price_id, status, trial_end, subscription_status, trial_ends_at').eq('tenant_id', tenantId).maybeSingle();
                if (error) {
                    console.error('Notification billing lookup failed.');
                    throw new NotificationHttpError(500, 'Could not read billing status.');
                }
                if (!data) {
                    return null;
                }
                const row = data as {
                    stripe_subscription_id: string | null;
                    stripe_price_id: string | null;
                    subscription_status: string | null;
                    trial_ends_at: string | null;
                    status?: string | null;
                    trial_end?: string | null;
                };
                return {
                    subscriptionId: row.stripe_subscription_id,
                    priceId: row.stripe_price_id,
                    status: row.subscription_status ?? row.status ?? null,
                    trialEndsAt: row.trial_ends_at ?? row.trial_end ?? null,
                };
            },
        },
        async list({ tenantId, userId }) {
            const { data, error } = await userClient
                .from('notifications')
                .select('id, tenant_id, user_id, type, title, body, href, read, created_at, sender_id, dedupe_key')
                .eq('tenant_id', tenantId)
                .or(userFilter(userId))
                .order('created_at', { ascending: false })
                .limit(40);
            if (error) {
                console.error('Notification list failed.');
                throw new NotificationHttpError(500, 'Could not read notifications.');
            }
            const rows = (data ?? []) as NotificationRow[];
            const profiles = await senderProfiles(rows.map((row) => row.sender_id).filter((id): id is string => Boolean(id)));
            return mapRows(rows, profiles);
        },
        async find({ tenantId, userId, id }) {
            const { data, error } = await userClient
                .from('notifications')
                .select('id, tenant_id, user_id, type, title, body, href, read, created_at, sender_id, dedupe_key')
                .eq('tenant_id', tenantId)
                .eq('id', id)
                .or(userFilter(userId))
                .maybeSingle();
            if (error) {
                console.error('Notification lookup failed.');
                throw new NotificationHttpError(500, 'Could not read notifications.');
            }
            if (!data) {
                return null;
            }
            const row = data as NotificationRow;
            const profiles = row.sender_id ? await senderProfiles([row.sender_id]) : new Map<string, SenderProfile>();
            return asStored(row, row.sender_id ? (profiles.get(row.sender_id) ?? null) : null);
        },
        insert(draft: NotificationDraft) {
            return createNotificationWriter().insert(draft);
        },
        async markRead({ tenantId, userId, id, types }) {
            let query = userClient.from('notifications').update({ read: true, read_at: new Date().toISOString() }).eq('tenant_id', tenantId).or(userFilter(userId));
            if (id) {
                query = query.eq('id', id);
            }
            if (types && types.length > 0) {
                query = query.in('type', [...types]);
            }
            const { error } = await query;
            if (error) {
                console.error('Notification read update failed.');
                throw new NotificationHttpError(500, 'Could not update notifications.');
            }
        },
        async dismiss({ tenantId, userId, id, types }) {
            let query = userClient.from('notifications').delete().eq('tenant_id', tenantId).or(userFilter(userId));
            if (id) {
                query = query.eq('id', id);
            }
            if (types && types.length > 0) {
                query = query.in('type', [...types]);
            }
            const { error } = await query;
            if (error) {
                console.error('Notification dismiss failed.');
                throw new NotificationHttpError(500, 'Could not dismiss the notification.');
            }
        },
    };
}
