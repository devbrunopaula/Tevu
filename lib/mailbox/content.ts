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

export const MAIL_FOLDERS = ['inbox', 'sent', 'draft', 'trash', 'spam', 'archive'] as const;

export type MailFolder = (typeof MAIL_FOLDERS)[number];

export const MAIL_ATTACHMENTS_BUCKET = 'mail-attachments';

/** Signed attachment links expire after two minutes. */
export const MAIL_SIGNED_URL_TTL_SECONDS = 120;

const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;

const ALLOWED_MIME = new Set([
    'image/jpeg',
    'image/png',
    'image/gif',
    'image/webp',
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

export function assertAttachment(file: { name: string; type: string; size: number }): string | null {
    if (!file.name.trim()) {
        return 'Choose a file to attach.';
    }
    if (file.size <= 0 || file.size > MAX_ATTACHMENT_BYTES) {
        return 'Attachments must be 10 MB or smaller.';
    }
    if (!ALLOWED_MIME.has(file.type)) {
        return 'That file type cannot be attached.';
    }
    return null;
}
