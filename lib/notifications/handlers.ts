import type { AppRole } from '@/lib/auth/access';
import type { NotificationDraft } from '@/lib/notifications/billing-copy';
import { trialEndingDraft, type BillingSnapshot } from '@/lib/notifications/billing-copy';
import { messageIdsFromDedupe } from '@/lib/notifications/envelope-link';
import {
    canSeeBillingAlerts,
    canSeeNotificationBell,
    EMPTY_NOTIFICATIONS,
    isAlertType,
    isBillingAlertType,
    type NotificationsPayload,
    type TopbarNotification,
} from '@/lib/notifications/presentation';

export class NotificationHttpError extends Error {
    readonly status: number;

    constructor(status: number, message: string) {
        super(message);
        this.status = status;
    }
}

export type NotificationActor = {
    userId: string | null;
    role: AppRole | null;
    tenantId: string | null;
};

export type StoredNotification = TopbarNotification & {
    tenantId: string;
    userId: string | null;
    dedupeKey: string | null;
};

export type NotificationRepository = {
    list(input: { tenantId: string; userId: string }): Promise<StoredNotification[]>;
    find(input: { tenantId: string; userId: string; id: string }): Promise<StoredNotification | null>;
    insert(draft: NotificationDraft): Promise<void>;
    markRead(input: { tenantId: string; userId: string; id?: string; types?: readonly string[] }): Promise<void>;
    dismiss(input: { tenantId: string; userId: string; id?: string; types?: readonly string[] }): Promise<void>;
};

export type NotificationDeps = {
    billing: {
        find(tenantId: string): Promise<BillingSnapshot | null>;
    };
    notifications: NotificationRepository;
};

const RECENT_LIMIT = 30;

function visibleToActor(row: StoredNotification, actor: { userId: string; role: AppRole; tenantId: string }): boolean {
    if (row.tenantId !== actor.tenantId) {
        return false;
    }
    if (row.userId !== null && row.userId !== actor.userId) {
        return false;
    }
    if (row.type === 'message') {
        return true;
    }
    if (row.type === 'system') {
        return canSeeNotificationBell(actor.role);
    }
    if (isBillingAlertType(row.type)) {
        return canSeeBillingAlerts(actor.role);
    }
    return false;
}

function toView(row: StoredNotification): TopbarNotification {
    const linked = row.type === 'message' ? messageIdsFromDedupe(row.dedupeKey) : { chatMessageId: null, mailMessageId: null };
    return {
        id: row.id,
        type: row.type,
        title: row.title,
        body: row.body,
        href: row.href,
        read: row.read,
        createdAt: row.createdAt,
        senderName: row.senderName,
        senderAvatarUrl: row.senderAvatarUrl,
        senderId: row.senderId ?? null,
        chatMessageId: linked.chatMessageId,
        mailMessageId: linked.mailMessageId,
    };
}

function payloadFrom(rows: StoredNotification[]): NotificationsPayload {
    const alerts = rows
        .filter((row) => isAlertType(row.type))
        .slice(0, RECENT_LIMIT)
        .map(toView);
    const messages = rows
        .filter((row) => row.type === 'message' && !row.read)
        .slice(0, RECENT_LIMIT)
        .map(toView);
    return {
        alerts,
        alertUnreadCount: alerts.filter((row) => !row.read).length,
        messages,
        messageUnreadCount: messages.filter((row) => !row.read).length,
    };
}

export function notificationFailureResponse(error: unknown): Response {
    if (error instanceof NotificationHttpError) {
        return Response.json({ error: error.message }, { status: error.status });
    }
    console.error('Notification request failed.');
    return Response.json({ error: 'Notification request failed.' }, { status: 500 });
}

export async function getNotifications(actor: NotificationActor, deps: NotificationDeps, now: number): Promise<Response> {
    if (!actor.userId || !actor.role) {
        throw new NotificationHttpError(401, 'Authentication required.');
    }
    if (!actor.tenantId) {
        return Response.json(EMPTY_NOTIFICATIONS);
    }

    if (canSeeBillingAlerts(actor.role)) {
        const billing = await deps.billing.find(actor.tenantId);
        if (billing?.status === 'trialing' && billing.trialEndsAt) {
            const draft = trialEndingDraft({
                tenantId: actor.tenantId,
                subscriptionId: billing.subscriptionId,
                priceId: billing.priceId,
                trialEndsAt: billing.trialEndsAt,
                now,
            });
            if (draft) {
                await deps.notifications.insert(draft);
            }
        }
    }

    const rows = (await deps.notifications.list({ tenantId: actor.tenantId, userId: actor.userId }))
        .filter((row) => visibleToActor(row, { userId: actor.userId!, role: actor.role!, tenantId: actor.tenantId! }))
        .sort((left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt));

    return Response.json(payloadFrom(rows));
}

export type MarkReadInput = {
    id?: string;
    all?: boolean;
    channel?: 'alerts' | 'messages';
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function readMarkReadInput(body: unknown): MarkReadInput {
    if (!body || typeof body !== 'object') {
        throw new NotificationHttpError(400, 'Request body must be JSON.');
    }
    const record = body as { id?: unknown; all?: unknown; channel?: unknown };
    const id = typeof record.id === 'string' ? record.id.trim() : '';
    const channel = record.channel === 'alerts' || record.channel === 'messages' ? record.channel : undefined;
    if (id) {
        if (!UUID.test(id)) {
            throw new NotificationHttpError(400, 'Notification id must be a UUID.');
        }
        return { id };
    }
    if (record.all === true) {
        if (!channel) {
            throw new NotificationHttpError(400, 'channel must be alerts or messages.');
        }
        return { all: true, channel };
    }
    throw new NotificationHttpError(400, 'Provide a notification id or mark every row in a channel.');
}

export async function markNotificationsRead(actor: NotificationActor, input: MarkReadInput, deps: NotificationDeps): Promise<Response> {
    if (!actor.userId || !actor.role) {
        throw new NotificationHttpError(401, 'Authentication required.');
    }
    if (!actor.tenantId) {
        throw new NotificationHttpError(400, 'No tenant is available for notifications.');
    }

    if (input.channel === 'alerts' && !canSeeNotificationBell(actor.role)) {
        throw new NotificationHttpError(403, 'Notifications are not available for this role.');
    }

    if (input.id) {
        const row = await deps.notifications.find({ tenantId: actor.tenantId, userId: actor.userId, id: input.id });
        if (!row || !visibleToActor(row, { userId: actor.userId, role: actor.role, tenantId: actor.tenantId })) {
            throw new NotificationHttpError(404, 'Notification not found.');
        }
        await deps.notifications.markRead({ tenantId: actor.tenantId, userId: actor.userId, id: row.id });
        return Response.json({ ok: true });
    }

    const types =
        input.channel === 'alerts'
            ? canSeeBillingAlerts(actor.role)
                ? (['trial_ending', 'plan_upgraded', 'plan_switched', 'trial_started', 'system'] as const)
                : (['system'] as const)
            : (['message'] as const);
    await deps.notifications.markRead({ tenantId: actor.tenantId, userId: actor.userId, types });
    return Response.json({ ok: true });
}

export type DismissNotificationInput = {
    id?: string;
    all?: boolean;
    channel?: 'alerts' | 'messages';
};

function alertTypesForRole(role: AppRole): readonly string[] {
    return canSeeBillingAlerts(role)
        ? (['trial_ending', 'plan_upgraded', 'plan_switched', 'trial_started', 'system'] as const)
        : (['system'] as const);
}

export function readDismissInput(body: unknown): DismissNotificationInput {
    if (!body || typeof body !== 'object') {
        throw new NotificationHttpError(400, 'Request body must be JSON.');
    }
    const record = body as { id?: unknown; all?: unknown; channel?: unknown };
    const id = typeof record.id === 'string' ? record.id.trim() : '';
    const channel = record.channel === 'alerts' || record.channel === 'messages' ? record.channel : undefined;
    if (id) {
        if (!UUID.test(id)) {
            throw new NotificationHttpError(400, 'Notification id must be a UUID.');
        }
        return { id };
    }
    if (record.all === true) {
        if (channel !== 'alerts' && channel !== 'messages') {
            throw new NotificationHttpError(400, 'channel must be alerts or messages.');
        }
        return { all: true, channel };
    }
    throw new NotificationHttpError(400, 'Provide a notification id or dismiss every alert.');
}

export async function dismissNotification(actor: NotificationActor, input: DismissNotificationInput, deps: NotificationDeps): Promise<Response> {
    if (!actor.userId || !actor.role) {
        throw new NotificationHttpError(401, 'Authentication required.');
    }
    if (!actor.tenantId) {
        throw new NotificationHttpError(400, 'No tenant is available for notifications.');
    }

    if (input.channel === 'alerts' && !canSeeNotificationBell(actor.role)) {
        throw new NotificationHttpError(403, 'Notifications are not available for this role.');
    }

    const scope = { userId: actor.userId, role: actor.role, tenantId: actor.tenantId };

    if (input.id) {
        const row = await deps.notifications.find({ tenantId: actor.tenantId, userId: actor.userId, id: input.id });
        if (!row || !visibleToActor(row, scope)) {
            throw new NotificationHttpError(404, 'Notification not found.');
        }
        await deps.notifications.dismiss({ tenantId: actor.tenantId, userId: actor.userId, id: row.id });
        return Response.json({ ok: true });
    }

    if (input.all && input.channel === 'alerts') {
        await deps.notifications.dismiss({
            tenantId: actor.tenantId,
            userId: actor.userId,
            types: alertTypesForRole(actor.role),
        });
        return Response.json({ ok: true });
    }

    if (input.all && input.channel === 'messages') {
        await deps.notifications.dismiss({
            tenantId: actor.tenantId,
            userId: actor.userId,
            types: ['message'],
        });
        return Response.json({ ok: true });
    }

    throw new NotificationHttpError(400, 'Provide a notification id or dismiss every alert.');
}
