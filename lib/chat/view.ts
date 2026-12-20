export type MessageReactionItemView = {
    emoji: string;
    count: number;
    mine: boolean;
};

export type MessageReactionsView = {
    total: number;
    items: MessageReactionItemView[];
    badgeEmojis: string[];
    showCount: boolean;
};

export type ChatMessageView = {
    id: string;
    fromUserId: string;
    toUserId: string;
    text: string;
    /** ISO timestamp. Format it in the browser so the clock is the viewer's timezone, not UTC. */
    createdAt: string;
    pending?: boolean;
    reactions?: MessageReactionsView;
};

export type ChatContactView = {
    userId: string;
    conversationId: string | null;
    name: string;
    /** Lowercase email for search labels in teammate pickers. Empty for group threads. */
    email: string;
    /** Active membership role slug. Empty for group threads. */
    role: string;
    /** Signed avatar URL from the initial load. Later message updates keep this value. */
    path: string;
    /** ISO timestamp of the latest message. Empty when the thread has no messages yet. */
    lastMessageAt: string;
    preview: string;
    messages: ChatMessageView[];
    /** Messages from other people newer than this user's chat_read_state cursor. */
    unreadCount: number;
    /** Manual unread flag. Independent of the read cursor so the peer receipt stays. */
    markedUnread: boolean;
    /** Peer's last_read_at for this direct conversation. Null until they have a cursor. */
    peerLastReadAt: string | null;
    active: boolean;
    group: boolean;
};

export type ChatViewer = {
    id: string;
    name: string;
    path: string;
    designation: string;
};

export function emptyChatViewer(): ChatViewer {
    return { id: '', name: '', path: '', designation: '' };
}

export function chatViewerFromSession(
    user: { id: string },
    account: { name: string; roleLabel: string; avatarUrl: string | null },
): ChatViewer {
    return {
        id: user.id,
        name: account.name,
        path: account.avatarUrl?.trim() ?? '',
        designation: account.roleLabel,
    };
}

/**
 * Vristo paints a bubble on the right when fromUserId equals the selected
 * contact id, and uses the signed-in avatar for that bubble. Messages the
 * caller sent use the contact id. Messages from the other person use the
 * caller id so they stay on the left.
 */
export function chatMessageView(input: { id: string; mine: boolean; contactKey: string; callerId: string; body: string; createdAt: string; pending?: boolean }): ChatMessageView {
    return {
        id: input.id,
        fromUserId: input.mine ? input.contactKey : input.callerId,
        toUserId: input.mine ? input.callerId : input.contactKey,
        text: input.body,
        createdAt: input.createdAt,
        pending: input.pending,
    };
}

export function formatChatClock(iso: string): string {
    const then = new Date(iso);
    if (Number.isNaN(then.getTime())) {
        return '';
    }
    return then.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

/** Neutral circle used when a person has not uploaded a profile photo. */
export const NEUTRAL_AVATAR =
    'data:image/svg+xml,' +
    encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="32" fill="#e0e6ed"/><circle cx="32" cy="26" r="10" fill="#888ea8"/><path d="M16 54c2.2-9 8.5-13 16-13s13.8 4 16 13" fill="#888ea8"/></svg>',
    );

const STOCK_VIEWER_AVATAR = 'profile-34.jpeg';

/**
 * First load replaces the stock placeholder, including when the person has no photo.
 * A later refresh that fails to sign keeps the photo already on screen.
 */
export function nextViewerPath(current: { id: string; path: string }, nextPath: string | null | undefined): string {
    const incoming = nextPath?.trim() ?? '';
    if (incoming) {
        return incoming;
    }
    if (!current.id || current.path === STOCK_VIEWER_AVATAR) {
        return '';
    }
    return current.path;
}

export function chatAvatarSrc(path: string | null | undefined): string {
    const value = path?.trim() ?? '';
    if (!value) {
        return NEUTRAL_AVATAR;
    }
    if (value.startsWith('data:') || value.startsWith('/') || value.startsWith('http://') || value.startsWith('https://')) {
        return value;
    }
    return `/assets/images/${value}`;
}
