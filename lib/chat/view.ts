export type ChatMessageView = {
    fromUserId: string;
    toUserId: string;
    text: string;
    time: string;
};

export type ChatContactView = {
    userId: string;
    conversationId: string | null;
    name: string;
    path: string;
    time: string;
    preview: string;
    messages: ChatMessageView[];
    active: boolean;
    group: boolean;
};

export type ChatViewer = {
    id: string;
    name: string;
    path: string;
    designation: string;
};

/**
 * Vristo paints a bubble on the right when fromUserId equals the selected
 * contact id, and uses the signed-in avatar for that bubble. Messages the
 * caller sent use the contact id. Messages from the other person use the
 * caller id so they stay on the left.
 */
export function chatMessageView(input: { mine: boolean; contactKey: string; callerId: string; body: string; createdAt: string }): ChatMessageView {
    return {
        fromUserId: input.mine ? input.contactKey : input.callerId,
        toUserId: input.mine ? input.callerId : input.contactKey,
        text: input.body,
        time: formatChatClock(input.createdAt),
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
