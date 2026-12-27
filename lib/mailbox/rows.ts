export type MailReadRow = {
    id: string;
    type?: string | null;
    isUnread?: boolean | null;
};

/** Inbox badge. Drafts and read inbox rows do not count. */
export function inboxUnreadCount(mails: readonly MailReadRow[]): number {
    let count = 0;
    for (const mail of mails) {
        if (mail.type === 'inbox' && mail.isUnread) {
            count += 1;
        }
    }
    return count;
}

/** Replace the read flag on the given rows and leave every other row as it was. */
export function applyMailboxReadState<T extends MailReadRow>(mails: readonly T[], rowIds: readonly string[], isUnread: boolean): T[] {
    const ids = new Set(rowIds);
    return mails.map((mail) => (ids.has(mail.id) ? { ...mail, isUnread } : mail));
}

export function mailRowClass(isUnread: boolean): string {
    return isUnread ? 'bg-white dark:bg-[#1b2e4b]' : 'bg-[#f4f6f9] dark:bg-[#0e1726]/40';
}

export function mailSenderClass(isUnread: boolean): string {
    return isUnread ? 'font-bold text-gray-800 dark:text-white' : 'font-normal text-gray-500 dark:text-gray-500';
}

export function mailSubjectClass(isUnread: boolean): string {
    return isUnread ? 'font-bold text-gray-800 dark:text-gray-100' : 'font-normal text-gray-500 dark:text-white-dark';
}

export const MAIL_UNREAD_DOT_CLASS = 'h-2 w-2 shrink-0 rounded-full bg-[#4361ee]';
