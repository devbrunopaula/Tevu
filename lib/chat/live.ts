import { chatMessageView, type ChatContactView, type ChatMessageView } from '@/lib/chat/view';

export type ChatMessageRecord = {
    id: string;
    conversationId: string;
    senderId: string;
    body: string;
    createdAt: string;
};

type RealtimeChange = {
    eventType?: string;
    table?: string;
    new?: Record<string, unknown> | null;
};

/** A chat_messages INSERT the client can apply without reloading the thread. */
export function chatInsertFromRealtime(payload: RealtimeChange | null | undefined): ChatMessageRecord | null {
    if (!payload || payload.eventType !== 'INSERT' || payload.table !== 'chat_messages') {
        return null;
    }
    const row = payload.new;
    if (!row || row.deleted_at) {
        return null;
    }
    const id = typeof row.id === 'string' ? row.id : '';
    const conversationId = typeof row.conversation_id === 'string' ? row.conversation_id : '';
    const senderId = typeof row.sender_id === 'string' ? row.sender_id : '';
    const body = typeof row.body === 'string' ? row.body : '';
    const createdAt = typeof row.created_at === 'string' ? row.created_at : '';
    if (!id || !conversationId || !senderId || !body || !createdAt) {
        return null;
    }
    return { id, conversationId, senderId, body, createdAt };
}

function asView(contact: ChatContactView, viewerId: string, record: ChatMessageRecord, pending = false): ChatMessageView {
    return chatMessageView({
        id: record.id,
        mine: record.senderId === viewerId,
        contactKey: contact.userId,
        callerId: viewerId,
        body: record.body,
        createdAt: record.createdAt,
        pending,
    });
}

function withMessages(contact: ChatContactView, messages: ChatMessageView[], conversationId?: string | null, unreadCount?: number): ChatContactView {
    const last = messages[messages.length - 1];
    return {
        ...contact,
        path: contact.path,
        conversationId: conversationId === undefined ? contact.conversationId : (conversationId ?? contact.conversationId),
        messages,
        preview: last?.text || (messages.length === 0 ? contact.preview : contact.preview),
        lastMessageAt: last?.createdAt ?? (messages.length === 0 ? '' : contact.lastMessageAt),
        unreadCount: unreadCount ?? contact.unreadCount ?? 0,
    };
}

function messageInstant(iso: string): number | null {
    if (!iso) {
        return null;
    }
    const value = Date.parse(iso);
    return Number.isNaN(value) ? null : value;
}

/** Newest thread first. People with no messages stay underneath, in name order. */
export function sortChatContacts(contacts: readonly ChatContactView[]): ChatContactView[] {
    return contacts.slice().sort((left, right) => {
        const leftTime = messageInstant(left.lastMessageAt);
        const rightTime = messageInstant(right.lastMessageAt);
        if (leftTime !== null && rightTime !== null && leftTime !== rightTime) {
            return rightTime - leftTime;
        }
        if (leftTime !== null && rightTime !== null) {
            return left.name.localeCompare(right.name);
        }
        if ((leftTime !== null) !== (rightTime !== null)) {
            return leftTime !== null ? -1 : 1;
        }
        return left.name.localeCompare(right.name);
    });
}

/** Messages from other people strictly newer than the read cursor. No cursor means every one of those is unread. */
export function countUnreadMessages(messages: readonly { senderId: string; createdAt: string }[], viewerId: string, lastReadAt: string | null): number {
    const cursor = lastReadAt ? Date.parse(lastReadAt) : Number.NEGATIVE_INFINITY;
    const floor = Number.isNaN(cursor) ? Number.NEGATIVE_INFINITY : cursor;
    let count = 0;
    for (const message of messages) {
        if (message.senderId === viewerId) {
            continue;
        }
        const at = Date.parse(message.createdAt);
        if (!Number.isNaN(at) && at > floor) {
            count += 1;
        }
    }
    return count;
}

export function markChatContactRead(contacts: readonly ChatContactView[], userId: string): ChatContactView[] {
    return contacts.map((contact) =>
        contact.userId === userId && (contact.unreadCount || contact.markedUnread) ? { ...contact, unreadCount: 0, markedUnread: false } : contact,
    );
}

function mergeMessage(messages: ChatMessageView[], next: ChatMessageView): ChatMessageView[] {
    if (messages.some((message) => message.id === next.id)) {
        return messages;
    }
    const pendingIndex = messages.findIndex((message) => message.pending && message.text === next.text && message.fromUserId === next.fromUserId);
    if (pendingIndex >= 0) {
        const copy = messages.slice();
        copy[pendingIndex] = { ...next, pending: false };
        return copy;
    }
    return [...messages, { ...next, pending: false }];
}

export function findChatContact(contacts: readonly ChatContactView[], viewerId: string, record: ChatMessageRecord): ChatContactView | null {
    const byConversation = contacts.find((contact) => contact.conversationId === record.conversationId || (contact.group && contact.userId === record.conversationId));
    if (byConversation) {
        return byConversation;
    }
    if (record.senderId !== viewerId) {
        return contacts.find((contact) => !contact.group && contact.userId === record.senderId) ?? null;
    }
    return null;
}

/** Insert or reconcile one message. Avatar URLs already on the contact stay as they are. */
export function applyIncomingChatMessage(
    contacts: ChatContactView[],
    viewerId: string,
    record: ChatMessageRecord,
    options?: { openContactUserId?: string | null },
): ChatContactView[] {
    const contact = findChatContact(contacts, viewerId, record);
    if (!contact) {
        return contacts;
    }
    const already = contact.messages.some((message) => message.id === record.id);
    const messages = mergeMessage(contact.messages, asView(contact, viewerId, record));
    const isOpen = options?.openContactUserId === contact.userId;
    let unreadCount = contact.unreadCount ?? 0;
    if (isOpen) {
        unreadCount = 0;
    } else if (!already && record.senderId !== viewerId) {
        unreadCount += 1;
    }
    if (messages === contact.messages && contact.conversationId === record.conversationId && unreadCount === (contact.unreadCount ?? 0)) {
        return contacts;
    }
    return sortChatContacts(
        contacts.map((item) => {
            if (item.userId !== contact.userId) {
                return item;
            }
            const nextContact = withMessages(item, messages, record.conversationId, unreadCount);
            return isOpen ? { ...nextContact, markedUnread: false } : nextContact;
        }),
    );
}

export function appendOptimisticMessage(
    contacts: ChatContactView[],
    input: { contactUserId: string; viewerId: string; pendingId: string; body: string; createdAt: string },
): ChatContactView[] {
    const next = contacts.map((contact) => {
        if (contact.userId !== input.contactUserId) {
            return contact;
        }
        const message = asView(
            contact,
            input.viewerId,
            {
                id: input.pendingId,
                conversationId: contact.conversationId ?? '',
                senderId: input.viewerId,
                body: input.body,
                createdAt: input.createdAt,
            },
            true,
        );
        return withMessages(contact, [...contact.messages, message]);
    });
    return sortChatContacts(next);
}

export function removePendingMessage(contacts: ChatContactView[], contactUserId: string, pendingId: string): ChatContactView[] {
    const next = contacts.map((contact) => {
        if (contact.userId !== contactUserId) {
            return contact;
        }
        const messages = contact.messages.filter((message) => message.id !== pendingId);
        if (messages.length === contact.messages.length) {
            return contact;
        }
        const last = messages[messages.length - 1];
        return {
            ...contact,
            path: contact.path,
            messages,
            preview: last?.text ?? 'Start a conversation',
            lastMessageAt: last?.createdAt ?? '',
        };
    });
    return sortChatContacts(next);
}

export function confirmSentMessage(
    contacts: ChatContactView[],
    input: { contactUserId: string; viewerId: string; pendingId: string; message: ChatMessageRecord },
): ChatContactView[] {
    const next = contacts.map((contact) => {
        if (contact.userId !== input.contactUserId) {
            return contact;
        }
        const withoutPending = contact.messages.filter((message) => message.id !== input.pendingId);
        const messages = mergeMessage(withoutPending, asView(contact, input.viewerId, input.message));
        return withMessages(contact, messages, input.message.conversationId);
    });
    return sortChatContacts(next);
}

/** Keep a signed avatar when a later payload has none, so a refresh does not blank photos. */
export function preserveChatAvatars(previous: readonly ChatContactView[], next: ChatContactView[]): ChatContactView[] {
    const paths = new Map(previous.map((contact) => [contact.userId, contact.path]));
    return next.map((contact) => {
        const cached = paths.get(contact.userId);
        if (!contact.path && cached) {
            return { ...contact, path: cached };
        }
        return contact;
    });
}
