import { mailboxEmailsForIds, mailboxIdsFromEmails, type MailTeammate } from '@/lib/mailbox/directory';

export type ComposeRecipientParams = {
    to?: string;
    toUserId?: string | null;
    cc?: string;
    ccUserIds?: string[] | null;
};

export type ResolvedComposeRecipients = {
    toIds: string[];
    ccIds: string[];
    toEmail: string;
    ccEmail: string;
};

/**
 * Resolve To/Cc ids and the comma-separated emails sent to the mailbox server action.
 * Keeps the signed-in person's To selection even when the directory row has not loaded yet.
 */
export function resolveComposeRecipients(
    params: ComposeRecipientParams,
    directory: readonly MailTeammate[],
    viewerUserId?: string,
): ResolvedComposeRecipients {
    const toIds = params.toUserId ? [params.toUserId] : mailboxIdsFromEmails(params.to || '', directory);
    const ccIds = Array.isArray(params.ccUserIds) && params.ccUserIds.length > 0 ? [...params.ccUserIds] : mailboxIdsFromEmails(params.cc || '', directory);
    const toFromIds = mailboxEmailsForIds(toIds, directory);
    const rawTo = (params.to || '').trim();
    const toEmail = toFromIds || rawTo || (params.toUserId ? mailboxEmailsForIds([params.toUserId], directory) : '');
    const ccEmail = mailboxEmailsForIds(
        ccIds.filter((userId) => !toIds.includes(userId)),
        directory,
    );
    if (viewerUserId) {
        // Exclude self from cc ids if it slipped in.
        const filteredCc = ccIds.filter((id) => id && id !== viewerUserId && !toIds.includes(id));
        return {
            toIds,
            ccIds: filteredCc,
            toEmail,
            ccEmail: mailboxEmailsForIds(filteredCc, directory),
        };
    }
    return { toIds, ccIds: ccIds.filter((userId) => !toIds.includes(userId)), toEmail, ccEmail };
}

/** RPC args: To ids in p_recipient_ids, Cc ids in p_cc_ids (matches SQL tests). */
export function mailboxRpcRecipientIds(toIds: readonly string[], ccIds: readonly string[]) {
    return {
        p_recipient_ids: [...toIds],
        p_cc_ids: [...ccIds],
    };
}

/** Safe File list for FormData.append (Safari-safe; never assumes FileList stays live in state). */
export function normalizeComposeFiles(fileInput: FileList | File[] | null | undefined): File[] {
    if (!fileInput) {
        return [];
    }
    if (Array.isArray(fileInput)) {
        return fileInput.filter((file): file is File => file instanceof File && file.size > 0);
    }
    try {
        return Array.from(fileInput).filter((file) => file instanceof File && file.size > 0);
    } catch {
        return [];
    }
}

export type PendingComposeAttachment = {
    clientId: string;
    name: string;
    size: string;
    type: string;
    storagePath?: string;
    attachmentId?: string;
    uploading: boolean;
    error?: string;
};

export type ComposeDraftFields = {
    to: string;
    cc: string;
    subject: string;
    html: string;
    parentMailId?: string | null;
    draftMailId?: string | null;
};

export function attachmentPreviewFromFile(file: File): Pick<PendingComposeAttachment, 'name' | 'size' | 'type'> {
    const mime = file.type || '';
    let type = 'file';
    if (mime.includes('image/')) {
        type = 'image';
    } else if (mime.includes('zip')) {
        type = 'zip';
    }
    const size = file.size < 1_000_000 ? `${Math.max(1, Math.floor(file.size / 1000))}KB` : `${Math.floor(file.size / 1_000_000)}MB`;
    return { name: file.name, size, type };
}