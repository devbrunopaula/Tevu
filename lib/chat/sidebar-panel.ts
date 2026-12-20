import type { ChatContactView } from '@/lib/chat/view';

export type ChatSidebarPanel = 'chats' | 'contacts';

/** Threads that belong on the Chats tab (existing conversations, not the full directory). */
export function isChatSidebarThread(contact: Pick<ChatContactView, 'group' | 'messages' | 'lastMessageAt'>): boolean {
    if (contact.group) {
        return true;
    }
    if (contact.messages.length > 0) {
        return true;
    }
    return Boolean(contact.lastMessageAt.trim());
}

export function filterChatSidebarList(contacts: readonly ChatContactView[], panel: ChatSidebarPanel, search: string): ChatContactView[] {
    const needle = search.trim().toLowerCase();
    const matchesSearch = (contact: ChatContactView) => contact.name.toLowerCase().includes(needle);

    if (panel === 'contacts') {
        return contacts
            .filter((contact) => !contact.group && matchesSearch(contact))
            .slice()
            .sort((left, right) => left.name.localeCompare(right.name));
    }

    return contacts.filter((contact) => isChatSidebarThread(contact) && matchesSearch(contact));
}