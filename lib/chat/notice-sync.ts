/**
 * Rules for keeping public.notifications in step with chat_read_state.
 * The database triggers in 20261222100000_chat_notification_read_sync.sql
 * apply the same tenant, user, and conversation filters.
 */

export type ChatNoticeRow = {
    id: string;
    tenantId: string;
    userId: string | null;
    type: string;
    href: string | null;
    conversationId: string | null;
    read: boolean;
    createdAt: string;
};

export type ChatNoticeScope = {
    tenantId: string;
    userId: string;
    conversationId: string;
};

/** A chat envelope row is a message addressed to one person in one conversation. Mailbox rows have no conversation. */
export function isChatThreadNotice(row: Pick<ChatNoticeRow, 'type' | 'userId' | 'conversationId'>): boolean {
    return row.type === 'message' && row.userId !== null && row.conversationId !== null;
}

export function chatThreadNotices<T extends ChatNoticeRow>(rows: readonly T[], scope: ChatNoticeScope): T[] {
    return rows.filter(
        (row) =>
            isChatThreadNotice(row) &&
            row.tenantId === scope.tenantId &&
            row.userId === scope.userId &&
            row.conversationId === scope.conversationId,
    );
}

function byNewest(left: ChatNoticeRow, right: ChatNoticeRow): number {
    const delta = Date.parse(right.createdAt) - Date.parse(left.createdAt);
    if (delta !== 0 && !Number.isNaN(delta)) {
        return delta;
    }
    return right.id.localeCompare(left.id);
}

/**
 * Reading a conversation marks every unread chat notice in that conversation.
 * Marking the conversation unread restores only the newest chat notice.
 * Other tenants, users, conversations, and mailbox notices stay as they are.
 */
export function applyChatReadToNotices<T extends ChatNoticeRow>(rows: readonly T[], scope: ChatNoticeScope, read: boolean): T[] {
    const matches = chatThreadNotices(rows, scope);
    if (matches.length === 0) {
        return rows.slice();
    }
    if (!read) {
        const latest = matches.slice().sort(byNewest)[0];
        if (!latest) {
            return rows.slice();
        }
        return rows.map((row) => (row.id === latest.id ? { ...row, read: false } : row));
    }
    const unreadIds = new Set(matches.filter((row) => !row.read).map((row) => row.id));
    if (unreadIds.size === 0) {
        return rows.slice();
    }
    return rows.map((row) => (unreadIds.has(row.id) ? { ...row, read: true } : row));
}

export type NoticeReadPlan = 'ignore' | 'mark-unread' | 'clear-flag' | 'advance-cursor';

/**
 * Opening a chat notice from the envelope updates that person's cursor.
 * A caught-up thread only clears the manual unread flag. Unread incoming
 * messages advance last_read_at. A notice that is not this chat is ignored.
 */
export function planChatReadFromNotice(input: {
    type: string;
    conversationId: string | null;
    userId: string | null;
    tenantMatches: boolean;
    isParticipant: boolean;
    read: boolean;
    readChanged: boolean;
    hasUnreadIncoming: boolean;
}): NoticeReadPlan {
    if (!input.readChanged || !input.tenantMatches || !input.isParticipant) {
        return 'ignore';
    }
    if (!isChatThreadNotice({ type: input.type, userId: input.userId, conversationId: input.conversationId })) {
        return 'ignore';
    }
    if (!input.read) {
        return 'mark-unread';
    }
    return input.hasUnreadIncoming ? 'advance-cursor' : 'clear-flag';
}
