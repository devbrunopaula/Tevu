import type { RealtimeChannel, RealtimePostgresChangesPayload, SupabaseClient } from '@supabase/supabase-js';

import type { ChatContactView } from '@/lib/chat/view';

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type ChatReadClear = {
    kind: 'clear';
    tenantId: string;
    conversationId: string;
    userId: string;
    peerUserId: string | null;
};

export type ChatReadWrite =
    | {
          kind: 'unread';
          tenantId: string;
          conversationId: string;
          userId: string;
          peerUserId: string | null;
      }
    | ChatReadClear
    | {
          kind: 'read';
          tenantId: string;
          conversationId: string;
          userId: string;
          peerUserId: string | null;
          lastReadMessageId: string | null;
          lastReadAt: string;
      };

export type PeerReadUpdate = {
    conversationId: string;
    lastReadAt: string | null;
    tenantId: string | null;
};

export type OwnReadUpdate = {
    conversationId: string;
    markedUnread: boolean;
    lastReadAt: string | null;
    tenantId: string | null;
};

/** Inline WhatsApp ticks. Pending is one gray tick. Saved is two gray ticks until the peer cursor passes the message. */
export type DeliveryCheck = 'sending' | 'delivered' | 'read';

type ReceiptMessage = {
    id: string;
    fromUserId: string;
    createdAt: string;
    pending?: boolean;
};

/** Unread when new messages are waiting or the person marked the thread unread. */
export function isChatUnread(person: { unreadCount?: number; markedUnread?: boolean }): boolean {
    return (person.unreadCount || 0) > 0 || person.markedUnread === true;
}

/**
 * Mobile menu badge. Message counts stay as they are. A thread that was only
 * marked unread still counts as one, so the badge does not hide it.
 */
export function chatMenuUnreadTotal(contacts: readonly { unreadCount?: number; markedUnread?: boolean }[]): number {
    return contacts.reduce((sum, person) => {
        const count = person.unreadCount || 0;
        if (count > 0) {
            return sum + count;
        }
        return sum + (person.markedUnread ? 1 : 0);
    }, 0);
}

/** Mark unread keeps the message count. Mark read clears both. */
export function applyChatReadMark<T extends { userId: string; unreadCount: number; markedUnread: boolean }>(contacts: readonly T[], userId: string, unread: boolean): T[] {
    return contacts.map((contact) => {
        if (contact.userId !== userId) {
            return contact;
        }
        if (unread) {
            return { ...contact, markedUnread: true };
        }
        return { ...contact, markedUnread: false, unreadCount: 0 };
    });
}

/**
 * While a thread stays open after Mark as Unread, do not write a read cursor.
 * Leaving and opening it again (alreadyOpen is false) clears the hold.
 */
export function shouldAutoMarkRead(input: { conversationId: string | null; openConversationId: string | null; heldConversationIds: readonly string[] }): boolean {
    if (!input.conversationId || input.conversationId !== input.openConversationId) {
        return false;
    }
    return !input.heldConversationIds.includes(input.conversationId);
}

/** True when an incoming message is strictly newer than the read cursor. No cursor means every incoming message counts. */
export function hasUnreadIncoming(input: { lastReadAt: string | null; incomingCreatedAt: readonly string[] }): boolean {
    const cursor = input.lastReadAt ? Date.parse(input.lastReadAt) : Number.NEGATIVE_INFINITY;
    const floor = Number.isNaN(cursor) ? Number.NEGATIVE_INFINITY : cursor;
    return input.incomingCreatedAt.some((iso) => {
        const at = Date.parse(iso);
        return !Number.isNaN(at) && at > floor;
    });
}

/**
 * Mark as Read advances last_read_at only when incoming messages are still unread.
 * A thread that is only flagged unread keeps the existing cursor.
 */
export function chatReadWriteForMark(input: {
    tenantId: string;
    conversationId: string;
    userId: string;
    peerUserId: string | null;
    lastReadAt: string | null;
    incomingCreatedAt: readonly string[];
    latestMessageId: string | null;
    now: string;
}): ChatReadWrite {
    if (hasUnreadIncoming({ lastReadAt: input.lastReadAt, incomingCreatedAt: input.incomingCreatedAt })) {
        return {
            kind: 'read',
            tenantId: input.tenantId,
            conversationId: input.conversationId,
            userId: input.userId,
            peerUserId: input.peerUserId,
            lastReadMessageId: input.latestMessageId,
            lastReadAt: input.now,
        };
    }
    return {
        kind: 'clear',
        tenantId: input.tenantId,
        conversationId: input.conversationId,
        userId: input.userId,
        peerUserId: input.peerUserId,
    };
}

/**
 * Upsert payload. Mark as Unread and a caught-up Mark as Read both omit
 * last_read_at so the peer receipt clock stays. Advancing a real unread
 * cursor stamps last_read_at and clears the flag.
 */
export function chatReadStateRow(input: ChatReadWrite): Record<string, unknown> {
    const row: Record<string, unknown> = {
        tenant_id: input.tenantId,
        conversation_id: input.conversationId,
        user_id: input.userId,
        marked_unread: input.kind === 'unread',
    };
    if (input.peerUserId) {
        row.peer_user_id = input.peerUserId;
    }
    if (input.kind === 'read') {
        row.last_read_at = input.lastReadAt;
        row.last_read_message_id = input.lastReadMessageId;
    }
    return row;
}

/** One gray tick while the send is still local. Two blue ticks once the peer cursor reaches the message. */
export function deliveryCheckLabel(state: DeliveryCheck): string {
    return state === 'read' ? 'Read' : state === 'sending' ? 'Sending' : 'Delivered';
}

export function deliveryCheck(input: { pending?: boolean; createdAt: string; peerLastReadAt: string | null }): DeliveryCheck {
    if (input.pending) {
        return 'sending';
    }
    const sent = Date.parse(input.createdAt);
    const read = input.peerLastReadAt ? Date.parse(input.peerLastReadAt) : Number.NaN;
    if (!Number.isNaN(sent) && !Number.isNaN(read) && read >= sent) {
        return 'read';
    }
    return 'delivered';
}

/**
 * Tick state for one outgoing bubble. Every message the viewer sent gets one,
 * including older bubbles and the optimistic pending send.
 */
export function readReceiptForMessage(input: {
    messages: readonly ReceiptMessage[];
    messageId: string;
    contactUserId: string;
    peerLastReadAt: string | null;
    group?: boolean;
}): DeliveryCheck | null {
    const message = input.messages.find((item) => item.id === input.messageId);
    if (!message || message.fromUserId !== input.contactUserId) {
        return null;
    }
    if (input.group) {
        return message.pending ? 'sending' : 'delivered';
    }
    return deliveryCheck({
        pending: message.pending,
        createdAt: message.createdAt,
        peerLastReadAt: input.peerLastReadAt,
    });
}

/** Ticks in the conversation list, only when the viewer sent the latest message. */
export function conversationPreviewCheck(person: {
    userId: string;
    messages: readonly ReceiptMessage[];
    peerLastReadAt: string | null;
    group?: boolean;
}): DeliveryCheck | null {
    const last = person.messages[person.messages.length - 1];
    if (!last || last.fromUserId !== person.userId) {
        return null;
    }
    return readReceiptForMessage({
        messages: person.messages,
        messageId: last.id,
        contactUserId: person.userId,
        peerLastReadAt: person.peerLastReadAt,
        group: person.group,
    });
}

export function chatReadReceiptFilter(userId: string): string {
    return `peer_user_id=eq.${userId}`;
}

export function ownChatReadFilter(userId: string): string {
    return `user_id=eq.${userId}`;
}

export function peerReadFromRealtime(payload: { eventType?: string; table?: string; new?: Record<string, unknown> | null } | null | undefined): PeerReadUpdate | null {
    if (!payload || (payload.eventType !== 'INSERT' && payload.eventType !== 'UPDATE') || payload.table !== 'chat_read_state') {
        return null;
    }
    const row = payload.new;
    if (!row) {
        return null;
    }
    const conversationId = typeof row.conversation_id === 'string' ? row.conversation_id : '';
    if (!conversationId) {
        return null;
    }
    const lastReadAt = typeof row.last_read_at === 'string' ? row.last_read_at : null;
    const tenantId = typeof row.tenant_id === 'string' ? row.tenant_id : null;
    return { conversationId, lastReadAt, tenantId };
}

export function ownReadFromRealtime(payload: { eventType?: string; table?: string; new?: Record<string, unknown> | null } | null | undefined): OwnReadUpdate | null {
    if (!payload || (payload.eventType !== 'INSERT' && payload.eventType !== 'UPDATE') || payload.table !== 'chat_read_state') {
        return null;
    }
    const row = payload.new;
    if (!row) {
        return null;
    }
    const conversationId = typeof row.conversation_id === 'string' ? row.conversation_id : '';
    if (!conversationId) {
        return null;
    }
    const lastReadAt = typeof row.last_read_at === 'string' ? row.last_read_at : null;
    const tenantId = typeof row.tenant_id === 'string' ? row.tenant_id : null;
    return { conversationId, markedUnread: row.marked_unread === true, lastReadAt, tenantId };
}

/** Envelope and Mark as Read land on this user's cursor. Clearing the flag also clears the badge. */
export function applyOwnChatRead(contacts: readonly ChatContactView[], update: OwnReadUpdate, tenantId: string): ChatContactView[] {
    if (update.tenantId && update.tenantId !== tenantId) {
        return contacts as ChatContactView[];
    }
    let changed = false;
    const next = contacts.map((contact) => {
        if (contact.conversationId !== update.conversationId) {
            return contact;
        }
        if (update.markedUnread) {
            if (contact.markedUnread) {
                return contact;
            }
            changed = true;
            return { ...contact, markedUnread: true };
        }
        if (!contact.markedUnread && (contact.unreadCount || 0) === 0) {
            return contact;
        }
        changed = true;
        return { ...contact, markedUnread: false, unreadCount: 0 };
    });
    return changed ? next : (contacts as ChatContactView[]);
}

export function applyPeerReadReceipt(contacts: readonly ChatContactView[], update: PeerReadUpdate, tenantId: string): ChatContactView[] {
    if (update.tenantId && update.tenantId !== tenantId) {
        return contacts as ChatContactView[];
    }
    let changed = false;
    const next = contacts.map((contact) => {
        if (contact.group || contact.conversationId !== update.conversationId) {
            return contact;
        }
        if (contact.peerLastReadAt === update.lastReadAt) {
            return contact;
        }
        changed = true;
        return { ...contact, peerLastReadAt: update.lastReadAt };
    });
    return changed ? next : (contacts as ChatContactView[]);
}

/** Live peer cursors. RLS still hides every other tenant and every conversation this user is not in. */
export function attachChatReadReceipts(input: {
    supabase: SupabaseClient | null;
    userId: string;
    tenantId: string | null;
    onPeerRead: (update: PeerReadUpdate) => void;
}): () => void {
    const supabase = input.supabase;
    if (!supabase || !ID.test(input.userId) || !input.tenantId || !ID.test(input.tenantId)) {
        return () => undefined;
    }

    const tenantId = input.tenantId;
    let stopped = false;
    let channel: RealtimeChannel | null = null;
    let removed = false;

    const remove = () => {
        if (removed || !channel) {
            return;
        }
        removed = true;
        const current = channel;
        channel = null;
        void supabase.removeChannel(current).catch(() => undefined);
    };

    const handleChange = (payload: RealtimePostgresChangesPayload<Record<string, unknown>>) => {
        if (stopped) {
            return;
        }
        const update = peerReadFromRealtime(payload);
        if (!update || (update.tenantId && update.tenantId !== tenantId)) {
            return;
        }
        input.onPeerRead(update);
    };

    void (async () => {
        try {
            const { data } = await supabase.auth.getSession();
            const session = data.session;
            if (stopped || !session?.access_token || session.user?.id !== input.userId) {
                return;
            }
            const filter = chatReadReceiptFilter(input.userId);
            const next = supabase.channel(`chat-read-receipts:${input.userId}`);
            next.on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'chat_read_state', filter }, handleChange);
            next.on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'chat_read_state', filter }, handleChange);
            next.subscribe();
            channel = next;
            if (stopped) {
                remove();
            }
        } catch {
            // The thread keeps the last receipt when Realtime cannot connect.
        }
    })();

    return () => {
        stopped = true;
        remove();
    };
}

/** This user's own cursor, so the conversation list follows the envelope and Mark as Read. */
export function attachOwnChatRead(input: {
    supabase: SupabaseClient | null;
    userId: string;
    tenantId: string | null;
    onOwnRead: (update: OwnReadUpdate) => void;
}): () => void {
    const supabase = input.supabase;
    if (!supabase || !ID.test(input.userId) || !input.tenantId || !ID.test(input.tenantId)) {
        return () => undefined;
    }

    const tenantId = input.tenantId;
    let stopped = false;
    let channel: RealtimeChannel | null = null;
    let removed = false;

    const remove = () => {
        if (removed || !channel) {
            return;
        }
        removed = true;
        const current = channel;
        channel = null;
        void supabase.removeChannel(current).catch(() => undefined);
    };

    const handleChange = (payload: RealtimePostgresChangesPayload<Record<string, unknown>>) => {
        if (stopped) {
            return;
        }
        const update = ownReadFromRealtime(payload);
        if (!update || (update.tenantId && update.tenantId !== tenantId)) {
            return;
        }
        input.onOwnRead(update);
    };

    void (async () => {
        try {
            const { data } = await supabase.auth.getSession();
            const session = data.session;
            if (stopped || !session?.access_token || session.user?.id !== input.userId) {
                return;
            }
            const filter = ownChatReadFilter(input.userId);
            const next = supabase.channel(`chat-own-read:${input.userId}`);
            next.on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'chat_read_state', filter }, handleChange);
            next.on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'chat_read_state', filter }, handleChange);
            next.subscribe();
            channel = next;
            if (stopped) {
                remove();
            }
        } catch {
            // The list keeps the last badge when Realtime cannot connect.
        }
    })();

    return () => {
        stopped = true;
        remove();
    };
}
