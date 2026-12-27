/** Tailwind `md` — docked split view and desktop auto-select from this width up. */
export const CHAT_SPLIT_MIN_WIDTH_PX = 768;

export const CHAT_CONTACT_SIDEBAR_DATA = 'data-chat-contact-sidebar';

export function isChatWideLayout(viewportWidth: number): boolean {
    return viewportWidth >= CHAT_SPLIT_MIN_WIDTH_PX;
}

export function shouldAutoSelectFirstConversation(input: {
    threadsReady: boolean;
    isWideLayout: boolean;
    openUserId: string | null;
    firstContactUserId: string | null;
    awaitingDeepLink: boolean;
}): boolean {
    if (!input.threadsReady || !input.isWideLayout || input.awaitingDeepLink) {
        return false;
    }
    if (input.openUserId) {
        return false;
    }
    return Boolean(input.firstContactUserId);
}

/** Conversation list panel — full-width list-first on mobile; docked from `md` up. */
export function chatContactSidebarClass(isShowUserChat: boolean): string {
    const mobileList = isShowUserChat ? 'max-md:hidden' : 'max-md:relative max-md:z-auto max-md:flex max-md:w-full max-md:max-w-none max-md:flex-1';
    return `panel flex h-full min-h-0 shrink-0 flex-col space-y-4 overflow-hidden p-4 md:relative md:z-auto md:flex md:w-80 ${mobileList}`;
}

/** Thread pane — hidden on mobile until a conversation is open; always shown from `md` up. */
export function chatThreadPaneClass(isShowUserChat: boolean): string {
    const hiddenPart = isShowUserChat ? '' : 'max-md:hidden';
    return `relative z-0 flex min-h-0 min-w-0 flex-1 flex-col ${hiddenPart}`;
}

export function hasChatDeepLinkParams(contactId: string | null | undefined, messageId: string | null | undefined): boolean {
    return Boolean(contactId?.trim() || messageId?.trim());
}