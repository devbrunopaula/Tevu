/**
 * Envelope and mailbox routes. A message with a mail id opens that row.
 * Older message notifications that have no mail id still open the mailbox.
 */

export const MAILBOX_PATH = '/apps/mailbox';

export const CHAT_PATH = '/apps/chat';

const MAIL_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function mailboxMessagePath(mailId: string): string {
    return `${MAILBOX_PATH}?mail=${encodeURIComponent(mailId)}`;
}

export function isMailboxMessagePath(href: string): boolean {
    if (!href.startsWith(`${MAILBOX_PATH}?`)) {
        return false;
    }
    const query = href.slice(MAILBOX_PATH.length + 1);
    const mail = new URLSearchParams(query).get('mail');
    return Boolean(mail && MAIL_ID.test(mail));
}

/**
 * Where the envelope row should go.
 * Mailbox rows store /apps/mailbox or /apps/mailbox?mail=<id>.
 * Chat rows store /apps/chat. Any other in-app path is kept.
 * A missing or non-path href opens the mailbox index so older rows stay usable.
 */
export function messageNoticePath(href: string | null | undefined): string {
    const value = href?.trim() ?? '';
    if (!value) {
        return MAILBOX_PATH;
    }
    if (value.startsWith('/apps/mailbox')) {
        return value;
    }
    if (value.startsWith('/') && !value.startsWith('//') && !value.startsWith('/\\')) {
        return value;
    }
    return MAILBOX_PATH;
}
