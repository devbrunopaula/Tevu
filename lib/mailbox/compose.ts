import { isUuid } from '@/lib/loads/files';
import { parseRecipientList, sanitizeMailHtml } from '@/lib/mailbox/content';

/** deliver_mail rejects subjects longer than this. */
export const MAIL_SUBJECT_LIMIT = 200;

export type MailComposeSource = {
    id?: string | null;
    mailId?: string | null;
    email?: string | null;
    title?: string | null;
    description?: string | null;
    displayDescription?: string | null;
    firstName?: string | null;
    lastName?: string | null;
};

export type MailComposeDraft = {
    id: string | null;
    mailId: string | null;
    from: string;
    to: string;
    cc: string;
    title: string;
    file: null;
    description: string;
    displayDescription: string;
    parentMailId: string | null;
    /** Only set when editing a saved draft. Reply and forward must stay null so send creates a new row. */
    type: 'draft' | null;
};

export type MailboxSendInput = {
    to: string;
    cc: string;
    subject: string;
    html: string;
    parentMailId: string;
    draft: boolean;
    draftMailId: string;
};

export type MailboxSendReady = {
    ok: true;
    subject: string;
    emails: string[];
    html: string;
    parentMailId: string | null;
    asDraft: boolean;
    draftMailId: string | null;
};

/**
 * One prefix only. "Re: Re: Load" and "re: Load" both become "Re: Load".
 * The result stays inside the database subject limit so send is not rejected.
 */
export function prefixedMailSubject(prefix: 'Re' | 'Fwd', subject: string | null | undefined): string {
    const trimmed = (subject ?? '').replace(/\s+/g, ' ').trim();
    const rest = trimmed.replace(new RegExp(`^(?:${prefix}:\\s*)+`, 'i'), '').trim();
    const next = rest ? `${prefix}: ${rest}` : `${prefix}:`;
    return next.slice(0, MAIL_SUBJECT_LIMIT);
}

function escapeText(value: string): string {
    return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/**
 * A blank paragraph for the note, then a quoted copy of the original.
 * The original body is sanitized before it is placed in the quote.
 */
export function forwardMailBody(mail: MailComposeSource): string {
    const name = [mail.firstName, mail.lastName].filter((part) => part && part.trim()).join(' ').trim();
    const email = (mail.email ?? '').trim();
    const from = name && email ? `${escapeText(name)} &lt;${escapeText(email)}&gt;` : escapeText(name || email);
    const quoted = sanitizeMailHtml(mail.description ?? '');
    return sanitizeMailHtml(
        `<p><br></p><blockquote><p>---------- Forwarded message ----------</p><p>From: ${from}</p><p>Subject: ${escapeText(mail.title ?? '')}</p>${quoted}</blockquote>`,
    );
}

function emptyCompose(from: string): MailComposeDraft {
    return {
        id: null,
        mailId: null,
        from,
        to: '',
        cc: '',
        title: '',
        file: null,
        description: '',
        displayDescription: '',
        parentMailId: null,
        type: null,
    };
}

export function blankMailCompose(from: string): MailComposeDraft {
    return emptyCompose(from);
}

export function replyMailCompose(mail: MailComposeSource, from: string): MailComposeDraft {
    return {
        ...emptyCompose(from),
        to: (mail.email ?? '').trim(),
        title: prefixedMailSubject('Re', mail.title),
        parentMailId: mail.mailId ?? null,
    };
}

export function forwardMailCompose(mail: MailComposeSource, from: string): MailComposeDraft {
    const description = forwardMailBody(mail);
    return {
        ...emptyCompose(from),
        title: prefixedMailSubject('Fwd', mail.title),
        description,
        displayDescription: '',
        parentMailId: mail.mailId ?? null,
    };
}

export function draftMailCompose(mail: MailComposeSource, from: string): MailComposeDraft {
    return {
        ...emptyCompose(from),
        id: mail.id ?? null,
        mailId: mail.mailId ?? null,
        to: (mail.email ?? '').trim(),
        title: (mail.title ?? '').trim(),
        description: mail.description ?? '',
        displayDescription: mail.displayDescription ?? '',
        type: 'draft',
    };
}

/** Shared checks for the compose form and the send server action. */
export function mailboxSendInput(input: MailboxSendInput): MailboxSendReady | { ok: false; error: string } {
    const subject = input.subject.trim().slice(0, MAIL_SUBJECT_LIMIT);
    if (!subject) {
        return { ok: false, error: 'Subject is required.' };
    }
    const emails = [...parseRecipientList(input.to), ...parseRecipientList(input.cc)];
    if (emails.length === 0) {
        return { ok: false, error: 'To email address is required.' };
    }
    const parentRaw = input.parentMailId.trim();
    const parentMailId = parentRaw.length > 0 ? parentRaw : null;
    if (parentMailId && !isUuid(parentMailId)) {
        return { ok: false, error: 'That message is not in this carrier.' };
    }
    const draftRaw = input.draftMailId.trim();
    const draftMailId = draftRaw.length > 0 ? draftRaw : null;
    if (draftMailId && !isUuid(draftMailId)) {
        return { ok: false, error: 'That draft is no longer available.' };
    }
    return {
        ok: true,
        subject,
        emails,
        html: sanitizeMailHtml(input.html),
        parentMailId,
        asDraft: input.draft,
        draftMailId,
    };
}
