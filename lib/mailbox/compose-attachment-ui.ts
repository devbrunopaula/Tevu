import { resolveAttachmentMimeType } from '@/lib/mailbox/content';

export type ComposeAttachmentChipKind = 'image' | 'pdf' | 'spreadsheet' | 'zip' | 'file';

export function formatComposeAttachmentSize(sizeBytes: number): string {
    if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) {
        return '0 KB';
    }
    if (sizeBytes < 1_000_000) {
        const kb = sizeBytes / 1000;
        return kb < 10 ? `${kb.toFixed(1)} KB` : `${Math.round(kb)} KB`;
    }
    const mb = sizeBytes / 1_000_000;
    return mb < 10 ? `${mb.toFixed(1)} MB` : `${Math.round(mb)} MB`;
}

export function resolveComposeAttachmentChipKind(fileName: string, mimeType = ''): ComposeAttachmentChipKind {
    const mime = resolveAttachmentMimeType(fileName, mimeType);
    const extension = fileName.split('.').pop()?.toLowerCase() ?? '';
    if (mime.startsWith('image/')) {
        return 'image';
    }
    if (mime === 'application/pdf' || extension === 'pdf') {
        return 'pdf';
    }
    if (
        mime.includes('spreadsheet') ||
        mime.includes('excel') ||
        mime === 'text/csv' ||
        extension === 'xls' ||
        extension === 'xlsx' ||
        extension === 'csv'
    ) {
        return 'spreadsheet';
    }
    if (mime.includes('zip') || extension === 'zip') {
        return 'zip';
    }
    return 'file';
}

export function composeAttachmentCountLabel(count: number): string {
    return count > 99 ? '99+' : String(count);
}

export function composeAttachmentsUploadedToast(count: number): string {
    if (count <= 0) {
        return 'Attachments uploaded';
    }
    return count === 1 ? 'Attachments uploaded' : `${count} files uploaded`;
}

export function composeAttachmentUploadingToast(): string {
    return 'Uploading attachments…';
}

export function isComposeSendBlocked(uploadingCount: number, composeSubmitting: boolean): boolean {
    return uploadingCount > 0 || composeSubmitting;
}

export function filterNewComposeFiles<T extends { name: string; size: number }>(files: T[], existing: Array<{ name: string; size: string }>, sizeFor: (file: T) => string): T[] {
    const seen = new Set(existing.map((row) => `${row.name}\0${row.size}`));
    return files.filter((file) => {
        const key = `${file.name}\0${sizeFor(file)}`;
        if (seen.has(key)) {
            return false;
        }
        seen.add(key);
        return true;
    });
}