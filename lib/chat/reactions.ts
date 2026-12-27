import type { ChatContactView, ChatMessageView, MessageReactionsView } from '@/lib/chat/view';

export const CHAT_REACTION_COMPACT = ['❤️', '😂', '😮', '😢', '😠', '👍'] as const;

export const CHAT_REACTION_FACES = ['❤️', '😂', '😮', '😢', '😠', '👍', '🔥', '🎉', '🙏', '💯', '😍', '🤔', '😅', '👏', '🙌', '😎'] as const;

export const CHAT_REACTION_GESTURES = ['🚛', '🚚', '📦', '✅', '❌', '⚠️', '📍', '🛣️', '⛽', '🔧', '📄', '💰', '📞', '⏰', '👌', '🤝'] as const;

export const CHAT_REACTION_ALLOWED = new Set<string>([...CHAT_REACTION_COMPACT, ...CHAT_REACTION_FACES, ...CHAT_REACTION_GESTURES]);

export const CHAT_REACTION_LONG_PRESS_MS = 400;

export type ChatReactionRow = {
    messageId: string;
    userId: string;
    emoji: string;
};

export type ChatReactionDbRow = {
    id: string;
    message_id: string;
    user_id: string;
    emoji: string;
};

export type ReactionRealtimeChange =
    | { kind: 'upsert'; row: ChatReactionRow; id?: string }
    | { kind: 'remove'; row: ChatReactionRow };

type ReactionAggregateRow = {
    emoji: string;
    count: number;
    mine: boolean;
};

export function isAllowedChatReaction(emoji: string): boolean {
    return CHAT_REACTION_ALLOWED.has(emoji.trim());
}

export function summarizeMessageReactions(rows: readonly ChatReactionRow[], messageId: string, viewerId: string): MessageReactionsView | undefined {
    const forMessage = rows.filter((row) => row.messageId === messageId);
    if (forMessage.length === 0) {
        return undefined;
    }
    const byEmoji = new Map<string, ReactionAggregateRow>();
    for (const row of forMessage) {
        const current = byEmoji.get(row.emoji) ?? { emoji: row.emoji, count: 0, mine: false };
        current.count += 1;
        if (row.userId === viewerId) {
            current.mine = true;
        }
        byEmoji.set(row.emoji, current);
    }
    const items = Array.from(byEmoji.values()).sort((left, right) => right.count - left.count || left.emoji.localeCompare(right.emoji));
    const total = items.reduce((sum, item) => sum + item.count, 0);
    return reactionViewFromItems(items, total);
}

export function reactionViewFromItems(items: readonly ReactionAggregateRow[], total: number): MessageReactionsView {
    const badgeEmojis = items.slice(0, 3).map((item) => item.emoji);
    return {
        total,
        items: items.map((item) => ({ emoji: item.emoji, count: item.count, mine: item.mine })),
        badgeEmojis,
        showCount: total > 1,
    };
}

export function mergeMessagesWithReactions(messages: readonly ChatMessageView[], rows: readonly ChatReactionRow[], viewerId: string): ChatMessageView[] {
    if (rows.length === 0) {
        return messages.map((message) => ({ ...message, reactions: undefined }));
    }
    return messages.map((message) => ({
        ...message,
        reactions: summarizeMessageReactions(rows, message.id, viewerId),
    }));
}

export function applyReactionToggleLocal(input: {
    contacts: readonly ChatContactView[];
    contactUserId: string;
    messageId: string;
    emoji: string;
    viewerId: string;
    added: boolean;
}): ChatContactView[] {
    return input.contacts.map((contact) => {
        if (contact.userId !== input.contactUserId) {
            return contact;
        }
        const messages = contact.messages.map((message) => {
            if (message.id !== input.messageId) {
                return message;
            }
            const rows: ChatReactionRow[] = [];
            for (const item of message.reactions?.items ?? []) {
                for (let index = 0; index < item.count; index += 1) {
                    const userId = item.mine && index === 0 ? input.viewerId : `peer:${item.emoji}:${index}`;
                    rows.push({ messageId: message.id, userId, emoji: item.emoji });
                }
            }
            const filtered = rows.filter((row) => !(row.userId === input.viewerId && row.emoji === input.emoji));
            if (input.added) {
                filtered.push({ messageId: message.id, userId: input.viewerId, emoji: input.emoji });
            }
            const reactions = summarizeMessageReactions(filtered, message.id, input.viewerId);
            return { ...message, reactions };
        });
        return { ...contact, messages };
    });
}

type RealtimeChange = {
    eventType?: string;
    table?: string;
    new?: Record<string, unknown> | null;
    old?: Record<string, unknown> | null;
};

function readReactionRecord(record: Record<string, unknown> | null | undefined): ChatReactionRow | null {
    if (!record) {
        return null;
    }
    const messageId = typeof record.message_id === 'string' ? record.message_id : '';
    const userId = typeof record.user_id === 'string' ? record.user_id : '';
    const emoji = typeof record.emoji === 'string' ? record.emoji : '';
    if (!messageId || !userId || !emoji || !isAllowedChatReaction(emoji)) {
        return null;
    }
    return { messageId, userId, emoji };
}

function readReactionId(record: Record<string, unknown> | null | undefined): string | null {
    if (!record || typeof record.id !== 'string') {
        return null;
    }
    const id = record.id.trim();
    return id.length > 0 ? id : null;
}

/** Supabase RLS DELETE payloads often include only `{ id }` in `payload.old`. */
export function reactionDeleteIdFromRealtime(payload: RealtimeChange | null | undefined): string | null {
    if (!payload || payload.table !== 'chat_message_reactions' || payload.eventType !== 'DELETE') {
        return null;
    }
    return readReactionId(payload.old);
}

export function reactionRowIndexFromDbRows(rows: readonly ChatReactionDbRow[]): Map<string, ChatReactionRow> {
    const byId = new Map<string, ChatReactionRow>();
    for (const row of rows) {
        const id = typeof row.id === 'string' ? row.id.trim() : '';
        if (!id || !isAllowedChatReaction(row.emoji)) {
            continue;
        }
        byId.set(id, { messageId: row.message_id, userId: row.user_id, emoji: row.emoji });
    }
    return byId;
}

export function removeReactionRowFromIndex(byId: Map<string, ChatReactionRow>, row: ChatReactionRow): void {
    for (const [id, entry] of Array.from(byId.entries())) {
        if (entry.messageId === row.messageId && entry.userId === row.userId && entry.emoji === row.emoji) {
            byId.delete(id);
        }
    }
}

export function resolveReactionRemoveFromId(byId: ReadonlyMap<string, ChatReactionRow>, reactionId: string): ReactionRealtimeChange | null {
    const row = byId.get(reactionId);
    return row ? { kind: 'remove', row } : null;
}

/** INSERT or DELETE on chat_message_reactions for live updates. */
export function reactionChangeFromRealtime(payload: RealtimeChange | null | undefined): ReactionRealtimeChange | null {
    if (!payload || payload.table !== 'chat_message_reactions') {
        return null;
    }
    if (payload.eventType === 'INSERT') {
        const row = readReactionRecord(payload.new);
        if (!row) {
            return null;
        }
        const id = readReactionId(payload.new) ?? undefined;
        return { kind: 'upsert', row, id };
    }
    if (payload.eventType === 'DELETE') {
        const row = readReactionRecord(payload.old);
        return row ? { kind: 'remove', row } : null;
    }
    return null;
}

function applyReactionItemChange(items: readonly ReactionAggregateRow[], change: { kind: 'upsert' | 'remove'; row: ChatReactionRow }, viewerId: string): ReactionAggregateRow[] {
    const { emoji, userId } = change.row;
    const current = [...items];
    const index = current.findIndex((item) => item.emoji === emoji);

    if (change.kind === 'remove') {
        if (index < 0) {
            return current;
        }
        const item = current[index];
        if (item.count <= 1) {
            current.splice(index, 1);
            return current;
        }
        const mine = userId === viewerId ? false : item.mine;
        current[index] = { ...item, count: item.count - 1, mine };
        return current;
    }

    if (userId === viewerId) {
        if (index >= 0 && current[index].mine) {
            return current;
        }
        if (index >= 0) {
            current[index] = { ...current[index], count: current[index].count + 1, mine: true };
            return current;
        }
        current.push({ emoji, count: 1, mine: true });
        return current;
    }

    if (index >= 0) {
        current[index] = { ...current[index], count: current[index].count + 1 };
        return current;
    }
    current.push({ emoji, count: 1, mine: false });
    return current;
}

export function applyReactionRealtime(contacts: readonly ChatContactView[], viewerId: string, change: { kind: 'upsert' | 'remove'; row: ChatReactionRow }): ChatContactView[] {
    return contacts.map((contact) => {
        const hit = contact.messages.some((message) => message.id === change.row.messageId);
        if (!hit) {
            return contact;
        }
        const messages = contact.messages.map((message) => {
            if (message.id !== change.row.messageId) {
                return message;
            }
            const items = applyReactionItemChange(message.reactions?.items ?? [], change, viewerId);
            const total = items.reduce((sum, item) => sum + item.count, 0);
            if (total === 0) {
                return { ...message, reactions: undefined };
            }
            return { ...message, reactions: reactionViewFromItems(items, total) };
        });
        return { ...contact, messages };
    });
}

export function reactionsFromDbRows(rows: readonly ChatReactionDbRow[]): ChatReactionRow[] {
    const out: ChatReactionRow[] = [];
    for (const row of rows) {
        if (!isAllowedChatReaction(row.emoji)) {
            continue;
        }
        out.push({ messageId: row.message_id, userId: row.user_id, emoji: row.emoji });
    }
    return out;
}