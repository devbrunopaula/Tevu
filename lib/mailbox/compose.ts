import { isUuid } from '@/lib/loads/files';
import { parseRecipientList, sanitizeMailHtml } from '@/lib/mailbox/content';
import { mailboxEmailsForIds, type MailTeammate } from '@/lib/mailbox/directory';
import { formatMailboxOpenedStamp } from '@/lib/mailbox/time';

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
    date?: string | null;
    senderId?: string | null;
    /** Legal name of the person who wrote the message being quoted. */
    senderName?: string | null;
    toUserIds?: string[] | null;
    ccUserIds?: string[] | null;
};

export type MailComposeDraft = {
    id: string | null;
    mailId: string | null;
    from: string;
    to: string;
    cc: string;
    toUserId: string | null;
    ccUserIds: string[];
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

export type MailComposeAddress = {
    to: string;
    cc: string;
    toUserId: string | null;
    ccUserIds: string[];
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

export function mailQuoteAttribution(stamp: string, senderName: string): string {
    const name = senderName.trim() || 'Someone';
    const when = stamp.trim();
    return when ? `On ${when}, ${name} wrote:` : `${name} wrote:`;
}

/**
 * Blank lines for the new note, a divider, then "On <local time>, <name> wrote:"
 * and the previous message inside a blockquote. The previous body is sanitized.
 */
export function quotedMailBody(input: { description?: string | null; senderName?: string | null; stamp?: string | null }): string {
    const line = mailQuoteAttribution(input.stamp ?? '', input.senderName ?? '');
    return sanitizeMailHtml(`<p><br></p><p><br></p><p>----------</p><p>${line}</p><blockquote>${input.description ?? ''}</blockquote>`);
}

function quoteSenderName(mail: MailComposeSource, members: readonly MailTeammate[]): string {
    if (mail.senderId) {
        const sender = members.find((member) => member.userId === mail.senderId);
        if (sender?.name.trim()) {
            return sender.name.trim();
        }
    }
    const stored = (mail.senderName ?? '').trim();
    if (stored) {
        return stored;
    }
    const parts = [mail.firstName, mail.lastName].filter((part) => part && part.trim());
    if (parts.length > 0) {
        return parts.join(' ').trim();
    }
    const email = (mail.email ?? '').split(/[,;]/)[0]?.trim() ?? '';
    return email || 'Someone';
}

function quotedFrom(mail: MailComposeSource, members: readonly MailTeammate[]): string {
    return quotedMailBody({
        description: mail.description,
        senderName: quoteSenderName(mail, members),
        stamp: mail.date ? formatMailboxOpenedStamp(mail.date) : '',
    });
}

function quoteSenderEmail(mail: MailComposeSource, members: readonly MailTeammate[]): string {
    if (mail.senderId) {
        const sender = members.find((member) => member.userId === mail.senderId);
        if (sender?.email.trim()) {
            return sender.email.trim().toLowerCase();
        }
    }
    const emails = parseRecipientList(mail.email);
    return emails[0] ?? '';
}

/**
 * Plain-text lines for the standard forwarded-message header (tests and prefill).
 * Uses sender_id when present so Sent-folder rows still attribute the original author, not the To: recipient shown in the list.
 */
export function forwardMailAttribution(mail: MailComposeSource, members: readonly MailTeammate[] = []): { from: string; date: string; subject: string } {
    const name = quoteSenderName(mail, members);
    const email = quoteSenderEmail(mail, members);
    const from = email ? `${name} &lt;${email}&gt;` : name;
    const date = mail.date ? formatMailboxOpenedStamp(mail.date) : '';
    const subject = (mail.title ?? '').replace(/\s+/g, ' ').trim() || '(no subject)';
    return { from, date, subject };
}

/** Blank note room, a forwarded-message header, then the previous body in a blockquote. */
export function forwardMailBody(mail: MailComposeSource, members: readonly MailTeammate[] = []): string {
    const { from, date, subject } = forwardMailAttribution(mail, members);
    const header = [
        '<p>---------- Forwarded message ----------</p>',
        `<p>From: ${from}</p>`,
        date ? `<p>Date: ${date}</p>` : '',
        `<p>Subject: ${subject}</p>`,
    ]
        .filter(Boolean)
        .join('');
    return sanitizeMailHtml(`<p><br></p><p><br></p>${header}<blockquote>${mail.description ?? ''}</blockquote>`);
}

function emptyCompose(from: string): MailComposeDraft {
    return {
        id: null,
        mailId: null,
        from,
        to: '',
        cc: '',
        toUserId: null,
        ccUserIds: [],
        title: '',
        file: null,
        description: '',
        displayDescription: '',
        parentMailId: null,
        type: null,
    };
}

function viewerEmail(from: string): string {
    return from.trim().toLowerCase();
}

function memberOrNull(userId: string | null | undefined, members: readonly MailTeammate[], selfEmail: string, selfId: string): MailTeammate | null {
    if (!userId || userId === selfId) {
        return null;
    }
    const member = members.find((person) => person.userId === userId);
    if (!member || member.email === selfEmail) {
        return null;
    }
    return member;
}

/**
 * Who the compose form should select.
 * Reply selects the sender. Reply All also copies everyone else.
 * A draft restores its saved To and Cc. Forward starts empty.
 * The signed-in person is never selected.
 */
export function mailboxComposeAddress(
    kind: 'reply' | 'reply_all' | 'forward' | 'draft',
    mail: MailComposeSource,
    from: string,
    members: readonly MailTeammate[] = [],
    viewerId?: string | null,
): MailComposeAddress {
    if (kind === 'forward') {
        return { to: '', cc: '', toUserId: null, ccUserIds: [] };
    }
    const selfEmail = viewerEmail(from);
    const selfId = viewerId ?? '';
    const known = (userId: string | null | undefined) => memberOrNull(userId, members, selfEmail, selfId);

    if (kind === 'draft') {
        const rawTo = (mail.toUserIds ?? []).find((id) => id && id !== selfId) ?? null;
        const toMember = known(rawTo);
        let to = toMember?.email ?? '';
        let toUserId = toMember?.userId ?? rawTo;
        if (!to && !toUserId) {
            const ccEmails = new Set((mail.ccUserIds ?? []).map((id) => members.find((member) => member.userId === id)?.email).filter((email): email is string => Boolean(email)));
            const legacy = parseRecipientList(mail.email).find((email) => email !== selfEmail && !ccEmails.has(email));
            if (legacy) {
                to = legacy;
                toUserId = members.find((member) => member.email === legacy)?.userId ?? null;
            }
        }
        const ccUserIds = (mail.ccUserIds ?? []).filter((id) => {
            if (!id || id === selfId || id === toUserId) {
                return false;
            }
            const member = members.find((person) => person.userId === id);
            return !member || member.email !== selfEmail;
        });
        return { to, cc: mailboxEmailsForIds(ccUserIds, members), toUserId, ccUserIds };
    }

    const sender = known(mail.senderId);
    let toMember = sender;
    if (!toMember) {
        toMember = (mail.toUserIds ?? []).map((id) => known(id)).find((member): member is MailTeammate => Boolean(member)) ?? null;
    }
    let to = toMember?.email ?? '';
    let toUserId = toMember?.userId ?? null;
    if (!to) {
        const legacy = parseRecipientList(mail.email).find((email) => email !== selfEmail);
        if (legacy) {
            to = legacy;
            toUserId = toUserId ?? members.find((member) => member.email === legacy)?.userId ?? null;
        }
    }
    if (!to && !toUserId && mail.senderId && mail.senderId !== selfId) {
        const senderMember = members.find((person) => person.userId === mail.senderId);
        const senderIsViewer = senderMember ? senderMember.email === selfEmail : parseRecipientList(mail.email)[0] === selfEmail;
        if (!senderIsViewer) {
            toUserId = mail.senderId;
        }
    }
    if (kind === 'reply') {
        return { to, cc: '', toUserId, ccUserIds: [] };
    }

    const ordered = [mail.senderId, ...(mail.toUserIds ?? []), ...(mail.ccUserIds ?? [])];
    const ccUserIds: string[] = [];
    for (const id of ordered) {
        if (!id || ccUserIds.includes(id) || id === toUserId || id === selfId) {
            continue;
        }
        const member = members.find((person) => person.userId === id);
        if (member?.email === selfEmail) {
            continue;
        }
        if (!member && members.length > 0) {
            continue;
        }
        ccUserIds.push(member?.userId ?? id);
    }
    return { to, cc: mailboxEmailsForIds(ccUserIds, members), toUserId, ccUserIds };
}

function addressed(base: MailComposeDraft, address: MailComposeAddress): MailComposeDraft {
    return { ...base, to: address.to, cc: address.cc, toUserId: address.toUserId, ccUserIds: address.ccUserIds };
}

export function blankMailCompose(from: string): MailComposeDraft {
    return emptyCompose(from);
}

export function replyMailCompose(mail: MailComposeSource, from: string, members: readonly MailTeammate[] = []): MailComposeDraft {
    return addressed(
        {
            ...emptyCompose(from),
            title: prefixedMailSubject('Re', mail.title),
            description: quotedFrom(mail, members),
            parentMailId: mail.mailId ?? null,
        },
        mailboxComposeAddress('reply', mail, from, members),
    );
}

export function replyAllMailCompose(mail: MailComposeSource, from: string, members: readonly MailTeammate[] = []): MailComposeDraft {
    return addressed(
        {
            ...emptyCompose(from),
            title: prefixedMailSubject('Re', mail.title),
            description: quotedFrom(mail, members),
            parentMailId: mail.mailId ?? null,
        },
        mailboxComposeAddress('reply_all', mail, from, members),
    );
}

export function forwardMailCompose(mail: MailComposeSource, from: string, members: readonly MailTeammate[] = []): MailComposeDraft {
    return addressed(
        {
            ...emptyCompose(from),
            title: prefixedMailSubject('Fwd', mail.title),
            description: forwardMailBody(mail, members),
            parentMailId: mail.mailId ?? null,
        },
        mailboxComposeAddress('forward', mail, from, members),
    );
}

export function draftMailCompose(mail: MailComposeSource, from: string, members: readonly MailTeammate[] = []): MailComposeDraft {
    return addressed(
        {
            ...emptyCompose(from),
            id: mail.id ?? null,
            mailId: mail.mailId ?? null,
            title: (mail.title ?? '').trim(),
            description: mail.description ?? '',
            displayDescription: mail.displayDescription ?? '',
            type: 'draft',
        },
        mailboxComposeAddress('draft', mail, from, members),
    );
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
