export type VapidConfig = {
    publicKey: string;
    privateKey: string;
    subject: string;
};

export type ChatPushPayload = {
    title: string;
    body: string;
    url: string;
    badgeCount: number;
    tag: string;
};

export type VapidEnv = {
    NEXT_PUBLIC_VAPID_PUBLIC_KEY?: string;
    VAPID_PRIVATE_KEY?: string;
    VAPID_SUBJECT?: string;
    [key: string]: string | undefined;
};

const PREVIEW_LIMIT = 140;

export function readVapidConfig(env: VapidEnv): VapidConfig | null {
    const publicKey = env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() ?? '';
    const privateKey = env.VAPID_PRIVATE_KEY?.trim() ?? '';
    const subject = env.VAPID_SUBJECT?.trim() ?? '';
    if (!publicKey || !privateKey || !subject) {
        return null;
    }
    return { publicKey, privateKey, subject };
}

export function publicVapidStatus(env: VapidEnv): { publicKey: string | null; configured: boolean } {
    const publicKey = env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() || null;
    return {
        publicKey,
        configured: Boolean(publicKey && env.VAPID_PRIVATE_KEY?.trim() && env.VAPID_SUBJECT?.trim()),
    };
}

export function chatMessagePreview(body: string): string {
    const collapsed = body.replace(/\s+/g, ' ').trim();
    if (!collapsed) {
        return 'New message';
    }
    if (collapsed.length <= PREVIEW_LIMIT) {
        return collapsed;
    }
    return `${collapsed.slice(0, PREVIEW_LIMIT - 1).trimEnd()}…`;
}

export function chatPushUrl(senderId: string, messageId: string): string {
    const params = new URLSearchParams({ contact: senderId, message: messageId });
    return `/apps/chat?${params.toString()}`;
}

export function buildChatPushPayload(input: { senderName: string; senderId: string; messageId: string; body: string; badgeCount: number }): ChatPushPayload {
    const title = input.senderName.trim() || 'Tevu';
    const count = Number.isFinite(input.badgeCount) ? Math.floor(input.badgeCount) : 0;
    return {
        title,
        body: chatMessagePreview(input.body),
        url: chatPushUrl(input.senderId, input.messageId),
        badgeCount: count > 0 ? count : 0,
        tag: `chat:${input.senderId}`,
    };
}

export function recipientIdsForChat(input: { participantIds: readonly string[]; senderId: string; otherUserId: string | null }): string[] {
    const ids = new Set<string>();
    for (const id of input.participantIds) {
        if (id && id !== input.senderId) {
            ids.add(id);
        }
    }
    if (input.otherUserId && input.otherUserId !== input.senderId) {
        ids.add(input.otherUserId);
    }
    return Array.from(ids);
}

export type ChatBadgeMessage = {
    conversationId: string;
    senderId: string;
    createdAt: string;
};

export function chatBadgeCount(messages: readonly ChatBadgeMessage[], recipientId: string, reads: readonly { conversationId: string; lastReadAt: string | null }[]): number {
    const cursors = new Map(reads.map((row) => [row.conversationId, row.lastReadAt]));
    const grouped = new Map<string, { senderId: string; createdAt: string }[]>();
    for (const message of messages) {
        const thread = grouped.get(message.conversationId) ?? [];
        thread.push({ senderId: message.senderId, createdAt: message.createdAt });
        grouped.set(message.conversationId, thread);
    }
    let total = 0;
    grouped.forEach((thread, conversationId) => {
        const cursor = cursors.has(conversationId) ? (cursors.get(conversationId) ?? null) : null;
        const floor = cursor ? Date.parse(cursor) : Number.NEGATIVE_INFINITY;
        const limit = Number.isNaN(floor) ? Number.NEGATIVE_INFINITY : floor;
        for (const message of thread) {
            if (message.senderId === recipientId) {
                continue;
            }
            const at = Date.parse(message.createdAt);
            if (!Number.isNaN(at) && at > limit) {
                total += 1;
            }
        }
    });
    return total;
}
