import type { RealtimeChannel, RealtimePostgresChangesPayload, SupabaseClient } from '@supabase/supabase-js';

import type { ChatContactView } from '@/lib/chat/view';

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type ChatReadWrite =
    | {
          kind: 'unread';
          tenantId: string;
          conversationId: string;
          userId: string;
          peerUserId: string | null;
      }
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

/**
 * Upsert payload. Mark as Unread omits last_read_at so the peer's Read receipt
 * is not revoked. Mark as Read stamps last_read_at and clears the flag.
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

function localDayStart(date: Date): number {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

function formatLocalClock(date: Date): string {
    return date
        .toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
        .replace(/\u202f/g, ' ')
        .replace(/\u00a0/g, ' ');
}

/** Read 10:42 AM today, Read Yesterday, or Read Dec 18 in the viewer's timezone. */
export function formatReadReceiptStamp(iso: string, now: Date = new Date()): string {
    const then = new Date(iso);
    if (Number.isNaN(then.getTime())) {
        return 'Read';
    }
    const days = Math.round((localDayStart(now) - localDayStart(then)) / 86_400_000);
    if (days <= 0) {
        return `Read ${formatLocalClock(then)}`;
    }
    if (days === 1) {
        return 'Read Yesterday';
    }
    const date = then.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    return `Read ${date}`;
}

export function readReceiptLabel(input: { messageCreatedAt: string; peerLastReadAt: string | null; now?: Date }): string {
    const sent = Date.parse(input.messageCreatedAt);
    if (Number.isNaN(sent)) {
        return 'Delivered';
    }
    const read = input.peerLastReadAt ? Date.parse(input.peerLastReadAt) : Number.NaN;
    if (!Number.isNaN(read) && read >= sent) {
        return formatReadReceiptStamp(input.peerLastReadAt as string, input.now ?? new Date());
    }
    return 'Delivered';
}

/**
 * Outgoing bubbles use the contact id as fromUserId (see chatMessageView).
 * Pending sends are skipped so the receipt stays on the last message that landed.
 */
export function latestOutgoingMessage<T extends ReceiptMessage>(messages: readonly T[], contactUserId: string): T | null {
    for (let index = messages.length - 1; index >= 0; index -= 1) {
        const message = messages[index];
        if (message && message.fromUserId === contactUserId && !message.pending) {
            return message;
        }
    }
    return null;
}

/** Receipt text for one bubble. Only the latest outgoing message in a 1-on-1 thread gets one. */
export function readReceiptForMessage(input: {
    messages: readonly ReceiptMessage[];
    messageId: string;
    contactUserId: string;
    peerLastReadAt: string | null;
    group?: boolean;
    now?: Date;
}): string | null {
    if (input.group) {
        return null;
    }
    const latest = latestOutgoingMessage(input.messages, input.contactUserId);
    if (!latest || latest.id !== input.messageId) {
        return null;
    }
    return readReceiptLabel({
        messageCreatedAt: latest.createdAt,
        peerLastReadAt: input.peerLastReadAt,
        now: input.now,
    });
}

export function chatReadReceiptFilter(userId: string): string {
    return `peer_user_id=eq.${userId}`;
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
