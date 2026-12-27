import { isUuid } from '@/lib/loads/files';
import sanitizeHtml from 'sanitize-html';

export const MAIL_LABELS = ['dispatch', 'billing', 'safety', 'maintenance'] as const;

export type MailLabel = (typeof MAIL_LABELS)[number];

export const MAIL_LABEL_NAMES: Record<MailLabel, string> = {
    dispatch: 'Dispatch',
    billing: 'Billing',
    safety: 'Safety',
    maintenance: 'Maintenance',
};

/** Vristo category dot colors. Dispatch uses secondary (purple) so it does not match the unread primary dot. */
export function mailLabelDotClass(label: string | null | undefined): string {
    switch (label) {
        case 'dispatch':
            return 'bg-secondary';
        case 'billing':
            return 'bg-warning';
        case 'safety':
            return 'bg-success';
        case 'maintenance':
            return 'bg-danger';
        default:
            return '';
    }
}

export const MAIL_FOLDERS = ['inbox', 'sent', 'draft', 'trash', 'spam', 'archive'] as const;

export type MailFolder = (typeof MAIL_FOLDERS)[number];

export const MAIL_ATTACHMENTS_BUCKET = 'mail-attachments';

/** Signed attachment links expire after two minutes. */
export const MAIL_SIGNED_URL_TTL_SECONDS = 120;

export const MAX_ATTACHMENT_BYTES = 20 * 1024 * 1024;

const ATTACHMENT_EXTENSION_MIME: Record<string, string> = {
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    png: 'image/png',
    gif: 'image/gif',
    webp: 'image/webp',
    heic: 'image/heic',
    heif: 'image/heif',
    pdf: 'application/pdf',
    zip: 'application/zip',
    txt: 'text/plain',
    doc: 'application/msword',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    xls: 'application/vnd.ms-excel',
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};

const ALLOWED_MIME = new Set([
    'image/jpeg',
    'image/png',
    'image/gif',
    'image/webp',
    'image/heic',
    'image/heif',
    'application/pdf',
    'application/zip',
    'application/x-zip-compressed',
    'text/plain',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
]);

export function isMailLabel(value: string | null | undefined): value is MailLabel {
    return Boolean(value && (MAIL_LABELS as readonly string[]).includes(value));
}

export function isMailFolder(value: string | null | undefined): value is MailFolder {
    return Boolean(value && (MAIL_FOLDERS as readonly string[]).includes(value));
}

/** Vristo's sent folder is named sent_mail. Stored rows use sent. */
export function vristoFolder(folder: string): string {
    return folder === 'sent' ? 'sent_mail' : folder;
}

export function storageFolder(folder: string): MailFolder | null {
    if (folder === 'sent_mail') {
        return 'sent';
    }
    return isMailFolder(folder) ? folder : null;
}

const MAIL_HTML: sanitizeHtml.IOptions = {
    allowedTags: ['p', 'br', 'strong', 'b', 'em', 'i', 'u', 's', 'ol', 'ul', 'li', 'a', 'blockquote', 'h1', 'h2', 'h3', 'pre', 'code', 'span', 'div'],
    allowedAttributes: {
        a: ['href', 'title'],
    },
    allowedSchemes: ['http', 'https', 'mailto'],
    allowProtocolRelative: false,
    disallowedTagsMode: 'discard',
    nonTextTags: ['script', 'style', 'textarea', 'option', 'noscript', 'svg', 'math', 'iframe', 'object', 'embed', 'img'],
};

/** Quill markup only. Event handlers, images, svg, and script URLs are removed. */
export function sanitizeMailHtml(value: string): string {
    return sanitizeHtml(value, MAIL_HTML).slice(0, 50000);
}

/** True when the subject line is a forward (single Fwd: prefix or more). */
export function isForwardedMailSubject(subject: string | null | undefined): boolean {
    return /^\s*fwd:/i.test((subject ?? '').trim());
}

export function mailTextPreview(value: string): string {
    const text = value
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    return text.slice(0, 240);
}

export function splitPersonName(name: string | null | undefined, email: string | null | undefined): { firstName: string; lastName: string } {
    const parts = (name ?? '').trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) {
        const local = (email ?? '').split('@')[0]?.trim() || 'Member';
        return { firstName: local, lastName: '' };
    }
    return { firstName: parts[0] ?? 'Member', lastName: parts.slice(1).join(' ') };
}

export function parseRecipientList(value: string | null | undefined): string[] {
    if (!value) {
        return [];
    }
    const seen = new Set<string>();
    const emails: string[] = [];
    for (const part of value.split(/[,;\s]+/)) {
        const email = part.trim().toLowerCase();
        if (!email || seen.has(email) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            continue;
        }
        seen.add(email);
        emails.push(email);
    }
    return emails;
}

export function sanitizeAttachmentName(fileName: string): string {
    const base = fileName.split(/[/\\]/).pop() ?? '';
    const cleaned = base
        .normalize('NFKD')
        .replace(/[^A-Za-z0-9._-]+/g, '-')
        .replace(/-+/g, '-')
        .replace(/^[-.]+|[-.]+$/g, '')
        .slice(0, 80);
    return cleaned || 'attachment';
}

export function buildMailAttachmentPath(tenantId: string, mailId: string, fileName: string, id = crypto.randomUUID()): string {
    if (!isUuid(tenantId) || !isUuid(mailId) || !isUuid(id)) {
        throw new Error('Invalid attachment path');
    }
    return `${tenantId}/${mailId}/${id}-${sanitizeAttachmentName(fileName)}`;
}

export function isMailAttachmentPath(tenantId: string, storagePath: string): boolean {
    return isUuid(tenantId) && storagePath.startsWith(`${tenantId}/`) && !storagePath.includes('..');
}

export function attachmentPresentation(fileName: string, mimeType: string, sizeBytes: number): { name: string; size: string; type: string } {
    const type = mimeType.startsWith('image/') ? 'image' : mimeType.includes('zip') || fileName.toLowerCase().endsWith('.zip') ? 'zip' : 'file';
    const size = sizeBytes < 1_000_000 ? `${Math.max(1, Math.floor(sizeBytes / 1000))}KB` : `${Math.floor(sizeBytes / 1_000_000)}MB`;
    return { name: fileName, size, type };
}

export function resolveAttachmentMimeType(fileName: string, mimeType: string): string {
    const normalized = mimeType.trim().toLowerCase();
    if (normalized && normalized !== 'application/octet-stream') {
        return normalized;
    }
    const extension = fileName.split('.').pop()?.toLowerCase() ?? '';
    return ATTACHMENT_EXTENSION_MIME[extension] ?? 'application/octet-stream';
}

export function isAllowedAttachmentMime(mimeType: string): boolean {
    return ALLOWED_MIME.has(mimeType.trim().toLowerCase());
}

export function assertAttachment(file: { name: string; type: string; size: number }): string | null {
    if (!file.name.trim()) {
        return 'Choose a file to attach.';
    }
    const mimeType = resolveAttachmentMimeType(file.name, file.type);
    if (file.size <= 0 || file.size > MAX_ATTACHMENT_BYTES) {
        return 'Attachments must be 20 MB or smaller.';
    }
    if (!isAllowedAttachmentMime(mimeType)) {
        return 'That file type cannot be attached.';
    }
    return null;
}
