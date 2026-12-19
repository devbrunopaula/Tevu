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

export function chatAvatarSrc(path: string | null | undefined): string {
    if (!path) {
        return '/assets/images/profile-34.jpeg';
    }
    if (path.startsWith('/') || path.startsWith('http://') || path.startsWith('https://')) {
        return path;
    }
    return `/assets/images/${path}`;
}
