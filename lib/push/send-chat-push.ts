import { createServiceRoleClient } from '@/lib/supabase/service-role';
import { buildChatPushPayload, chatBadgeCount, readVapidConfig, type ChatBadgeMessage, type ChatPushPayload, type VapidConfig, type VapidEnv } from '@/lib/push/payload';

export type PushDelivery = {
    endpoint: string;
    p256dh: string;
    auth: string;
};

export type PushSendResult = {
    sent: number;
    removed: number;
    skipped: 'unconfigured' | 'no-service-role' | null;
};

type PushRow = Record<string, unknown>;

type PushResult = {
    data: PushRow[] | null;
    error: { message: string } | null;
};

type PushQuery = {
    select: (columns: string) => PushQuery;
    eq: (column: string, value: string) => PushQuery;
    in: (column: string, values: readonly string[]) => PushQuery;
    is: (column: string, value: null) => PushQuery;
    delete: () => PushQuery;
    then: (onfulfilled: (value: PushResult) => unknown, onrejected?: (reason: unknown) => unknown) => Promise<unknown>;
};

export type PushAdmin = {
    from: (table: string) => PushQuery;
};

const UNCONFIGURED_LOG = '[push] VAPID is not configured; skipping chat push.';
const NO_SERVICE_ROLE_LOG = '[push] Supabase service role is not configured; skipping chat push.';

export function pushStatusCode(error: unknown): number | null {
    if (!error || typeof error !== 'object' || !('statusCode' in error)) {
        return null;
    }
    const status = (error as { statusCode?: unknown }).statusCode;
    return typeof status === 'number' ? status : null;
}

export function isExpiredPushStatus(status: number | null): boolean {
    return status === 404 || status === 410;
}

async function defaultSend(subscription: PushDelivery, body: string, vapid: VapidConfig): Promise<void> {
    const webpush = await import('web-push');
    webpush.setVapidDetails(vapid.subject, vapid.publicKey, vapid.privateKey);
    await webpush.sendNotification(
        {
            endpoint: subscription.endpoint,
            keys: { p256dh: subscription.p256dh, auth: subscription.auth },
        },
        body,
        { timeout: 5000, TTL: 60 * 60 },
    );
}

export async function deliverChatPush(input: {
    payload: ChatPushPayload;
    subscriptions: readonly PushDelivery[];
    vapid: VapidConfig | null;
    sendNotification?: (subscription: PushDelivery, body: string, vapid: VapidConfig) => Promise<void>;
    removeSubscription?: (endpoint: string) => Promise<void>;
    log?: (message: string) => void;
}): Promise<PushSendResult> {
    const log = input.log ?? ((message: string) => console.info(message));
    if (!input.vapid) {
        log(UNCONFIGURED_LOG);
        return { sent: 0, removed: 0, skipped: 'unconfigured' };
    }
    const send = input.sendNotification ?? defaultSend;
    const body = JSON.stringify(input.payload);
    let sent = 0;
    let removed = 0;
    for (const subscription of input.subscriptions) {
        try {
            await send(subscription, body, input.vapid);
            sent += 1;
        } catch (error) {
            const status = pushStatusCode(error);
            if (isExpiredPushStatus(status) && input.removeSubscription) {
                try {
                    await input.removeSubscription(subscription.endpoint);
                    removed += 1;
                } catch {
                    console.error('[push] could not remove an expired subscription');
                }
                continue;
            }
            console.error(`[push] delivery failed${status ? ` (${status})` : ''}`);
        }
    }
    return { sent, removed, skipped: null };
}

async function queryRows(query: PushQuery): Promise<PushRow[]> {
    const result = (await query) as PushResult;
    if (result.error) {
        throw new Error(result.error.message);
    }
    return result.data ?? [];
}

function text(row: PushRow, key: string): string {
    const value = row[key];
    return typeof value === 'string' ? value : '';
}

export async function sendChatPush(
    input: {
        tenantId: string;
        senderId: string;
        senderName: string;
        recipientIds: readonly string[];
        messageId: string;
        body: string;
    },
    deps?: {
        env?: VapidEnv;
        admin?: PushAdmin | null;
        sendNotification?: (subscription: PushDelivery, body: string, vapid: VapidConfig) => Promise<void>;
        log?: (message: string) => void;
    },
): Promise<PushSendResult> {
    const log = deps?.log ?? ((message: string) => console.info(message));
    const vapid = readVapidConfig(deps?.env ?? process.env);
    if (!vapid) {
        log(UNCONFIGURED_LOG);
        return { sent: 0, removed: 0, skipped: 'unconfigured' };
    }

    let admin = deps && 'admin' in deps ? (deps.admin ?? null) : null;
    if (!deps || !('admin' in deps)) {
        try {
            admin = createServiceRoleClient() as unknown as PushAdmin;
        } catch {
            admin = null;
        }
    }
    if (!admin) {
        log(NO_SERVICE_ROLE_LOG);
        return { sent: 0, removed: 0, skipped: 'no-service-role' };
    }

    const recipients = Array.from(new Set(input.recipientIds.filter((id) => id && id !== input.senderId)));
    let sent = 0;
    let removed = 0;
    try {
        for (const recipientId of recipients) {
            const subscriptions = (await queryRows(admin.from('push_subscriptions').select('endpoint, p256dh, auth').eq('tenant_id', input.tenantId).eq('user_id', recipientId)))
                .map((row) => ({ endpoint: text(row, 'endpoint'), p256dh: text(row, 'p256dh'), auth: text(row, 'auth') }))
                .filter((row) => row.endpoint && row.p256dh && row.auth);
            if (subscriptions.length === 0) {
                continue;
            }
            const participants = await queryRows(admin.from('chat_participants').select('conversation_id').eq('tenant_id', input.tenantId).eq('user_id', recipientId));
            const conversationIds = participants.map((row) => text(row, 'conversation_id')).filter(Boolean);
            const reads = await queryRows(admin.from('chat_read_state').select('conversation_id, last_read_at').eq('tenant_id', input.tenantId).eq('user_id', recipientId));
            const messages =
                conversationIds.length === 0
                    ? []
                    : await queryRows(
                          admin.from('chat_messages').select('conversation_id, sender_id, created_at').eq('tenant_id', input.tenantId).in('conversation_id', conversationIds).is('deleted_at', null),
                      );
            const badgeMessages: ChatBadgeMessage[] = messages
                .map((row) => ({
                    conversationId: text(row, 'conversation_id'),
                    senderId: text(row, 'sender_id'),
                    createdAt: text(row, 'created_at'),
                }))
                .filter((row) => row.conversationId && row.senderId && row.createdAt);
            const unread = chatBadgeCount(
                badgeMessages,
                recipientId,
                reads.map((row) => ({ conversationId: text(row, 'conversation_id'), lastReadAt: text(row, 'last_read_at') || null })),
            );
            const payload = buildChatPushPayload({
                senderName: input.senderName,
                senderId: input.senderId,
                messageId: input.messageId,
                body: input.body,
                badgeCount: Math.max(unread, 1),
            });
            const delivery = await deliverChatPush({
                payload,
                subscriptions,
                vapid,
                sendNotification: deps?.sendNotification,
                log,
                removeSubscription: async (endpoint) => {
                    const removedRows = (await admin
                        .from('push_subscriptions')
                        .delete()
                        .eq('tenant_id', input.tenantId)
                        .eq('endpoint', endpoint)) as PushResult;
                    if (removedRows.error) {
                        throw new Error(removedRows.error.message);
                    }
                },
            });
            sent += delivery.sent;
            removed += delivery.removed;
        }
    } catch {
        console.error('[push] chat push failed');
        return { sent, removed, skipped: null };
    }
    return { sent, removed, skipped: null };
}
