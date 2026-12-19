import { CHAT_PATH, MAILBOX_PATH, messageNoticePath } from '@/lib/mailbox/paths';

/**
 * Deep link for one envelope row.
 * Chat rows often store href `/apps/chat` while the sender and message id
 * live on sender_id, dedupe_key (`chat-message:<id>:<recipient>`), or metadata.
 * Mailbox rows store `/apps/mailbox` or `/apps/mailbox?mail=<id>`.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type EnvelopeNoticeMetadata = {
    sender_user_id?: string | null;
    chat_message_id?: string | null;
    mail_message_id?: string | null;
    message_id?: string | null;
};

export type EnvelopeNotice = {
    href?: string | null;
    senderId?: string | null;
    chatMessageId?: string | null;
    mailMessageId?: string | null;
    dedupeKey?: string | null;
    metadata?: EnvelopeNoticeMetadata | null;
};

export type ChatDeepLinkContact = {
    userId: string;
    conversationId?: string | null;
    messageIds?: readonly string[];
};

function readUuid(value: unknown): string | null {
    if (typeof value !== 'string') {
        return null;
    }
    const trimmed = value.trim();
    return UUID.test(trimmed) ? trimmed : null;
}

function queryUuid(href: string, key: string): string | null {
    const queryIndex = href.indexOf('?');
    if (queryIndex < 0) {
        return null;
    }
    return readUuid(new URLSearchParams(href.slice(queryIndex + 1)).get(key));
}

export function messageIdsFromDedupe(dedupeKey: string | null | undefined): { chatMessageId: string | null; mailMessageId: string | null } {
    const key = dedupeKey?.trim() ?? '';
    const chat = /^chat-message:([0-9a-f-]{36})(?::|$)/i.exec(key);
    const mail = /^mail-message:([0-9a-f-]{36})(?::|$)/i.exec(key);
    return {
        chatMessageId: chat ? readUuid(chat[1]) : null,
        mailMessageId: mail ? readUuid(mail[1]) : null,
    };
}

function chatDeepLink(contact: string | null, message: string | null): string {
    const params = new URLSearchParams();
    if (contact) {
        params.set('contact', contact);
    }
    if (message) {
        params.set('message', message);
    }
    const query = params.toString();
    return query ? `${CHAT_PATH}?${query}` : CHAT_PATH;
}

function mailDeepLink(message: string | null): string {
    if (!message) {
        return MAILBOX_PATH;
    }
    return `${MAILBOX_PATH}?message=${encodeURIComponent(message)}`;
}

export function envelopeNoticeHref(notice: EnvelopeNotice): string {
    const href = notice.href?.trim() ?? '';
    const meta = notice.metadata ?? {};
    const fromDedupe = messageIdsFromDedupe(notice.dedupeKey);
    const sender = readUuid(meta.sender_user_id) ?? readUuid(notice.senderId) ?? queryUuid(href, 'contact');
    const chatMessage = readUuid(meta.chat_message_id) ?? readUuid(notice.chatMessageId) ?? fromDedupe.chatMessageId ?? (href.startsWith(CHAT_PATH) ? queryUuid(href, 'message') : null);
    const mailMessage =
        readUuid(meta.mail_message_id) ??
        readUuid(meta.message_id) ??
        readUuid(notice.mailMessageId) ??
        fromDedupe.mailMessageId ??
        queryUuid(href, 'mail') ??
        (href.startsWith(MAILBOX_PATH) ? queryUuid(href, 'message') : null);

    const explicitChat = Boolean(readUuid(meta.chat_message_id) || readUuid(notice.chatMessageId) || fromDedupe.chatMessageId);
    const explicitMail = Boolean(readUuid(meta.mail_message_id) || readUuid(meta.message_id) || readUuid(notice.mailMessageId) || fromDedupe.mailMessageId);
    const unsafeHref = !href || !href.startsWith('/') || href.startsWith('//') || href.startsWith('/\\');

    let channel: 'chat' | 'mail' | 'other';
    if (href.startsWith(CHAT_PATH)) {
        channel = 'chat';
    } else if (href.startsWith(MAILBOX_PATH)) {
        channel = 'mail';
    } else if (explicitChat) {
        channel = 'chat';
    } else if (explicitMail) {
        channel = 'mail';
    } else if (readUuid(meta.sender_user_id)) {
        channel = 'chat';
    } else if (unsafeHref) {
        channel = 'mail';
    } else {
        channel = 'other';
    }

    if (channel === 'chat') {
        return chatDeepLink(sender, chatMessage);
    }
    if (channel === 'mail') {
        return mailDeepLink(mailMessage);
    }
    return messageNoticePath(href);
}

export function chatDeepLinkKey(contactId: string | null | undefined, messageId: string | null | undefined): string | null {
    const contact = contactId?.trim() ?? '';
    const message = messageId?.trim() ?? '';
    if (!contact && !message) {
        return null;
    }
    return `${contact}:${message}`;
}

/** Same contact and message already applied. A later manual selection must not be overwritten. */
export function shouldApplyChatDeepLink(input: { contactId: string | null; messageId: string | null; consumedKey: string | null }): string | null {
    const key = chatDeepLinkKey(input.contactId, input.messageId);
    if (!key || key === input.consumedKey) {
        return null;
    }
    return key;
}

/**
 * Opens the thread that contains the message when it is loaded.
 * Otherwise opens the contact (or the group whose id was passed as contact).
 * Returns null while the target is not in the contact list yet.
 */
export function resolveChatContact(contacts: readonly ChatDeepLinkContact[], input: { contactId: string | null; messageId: string | null }): { userId: string; messageId: string | null } | null {
    const messageId = readUuid(input.messageId) ?? (input.messageId?.trim() || null);
    const contactId = input.contactId?.trim() || null;
    if (!messageId && !contactId) {
        return null;
    }
    if (messageId) {
        const byMessage = contacts.find((contact) => contact.messageIds?.includes(messageId));
        if (byMessage) {
            return { userId: byMessage.userId, messageId };
        }
    }
    if (contactId) {
        const byUser = contacts.find((contact) => contact.userId === contactId);
        if (byUser) {
            return { userId: byUser.userId, messageId };
        }
        const byConversation = contacts.find((contact) => contact.conversationId && contact.conversationId === contactId);
        if (byConversation) {
            return { userId: byConversation.userId, messageId };
        }
    }
    return null;
}

export function mailboxDeepLinkId(message: string | null | undefined, mail: string | null | undefined): string | null {
    const preferred = message?.trim() || mail?.trim() || '';
    return preferred || null;
}

/** False once this mail id was already opened, so Back to the list does not reopen it. */
export function shouldOpenMailboxDeepLink(requestedId: string | null, consumedId: string | null): boolean {
    return Boolean(requestedId) && requestedId !== consumedId;
}
