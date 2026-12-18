export const MAX_PDF_BYTES = 10 * 1024 * 1024;

/** Signed PDF links expire after two minutes. */
export const SIGNED_URL_TTL_SECONDS = 120;

export const LOAD_DOCUMENTS_BUCKET = 'load-documents';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isUuid(value: string): boolean {
    return UUID_RE.test(value);
}

export function sanitizePdfFileName(fileName: string): string {
    const base = fileName.split(/[/\\]/).pop() ?? '';
    const stem = base.replace(/\.pdf$/i, '');
    const cleaned = stem
        .normalize('NFKD')
        .replace(/[^A-Za-z0-9._-]+/g, '-')
        .replace(/-+/g, '-')
        .replace(/^[-._]+|[-._]+$/g, '')
        .slice(0, 60);
    return `${cleaned || 'rate-confirmation'}.pdf`;
}

export function buildLoadDocumentPath(tenantId: string, folder: 'rate-confirmations' | 'pod', fileName: string, id = crypto.randomUUID()): string {
    if (!isUuid(tenantId)) {
        throw new Error('Invalid tenant id');
    }
    if (!isUuid(id)) {
        throw new Error('Invalid document id');
    }
    return `${tenantId}/${folder}/${id}-${sanitizePdfFileName(fileName)}`;
}

export function buildRateConfirmationPath(tenantId: string, fileName: string, id = crypto.randomUUID()): string {
    return buildLoadDocumentPath(tenantId, 'rate-confirmations', fileName, id);
}

export function isTenantStoragePath(tenantId: string, storagePath: string): boolean {
    if (!isUuid(tenantId) || !storagePath.startsWith(`${tenantId}/`)) {
        return false;
    }
    if (storagePath.includes('..') || storagePath.includes('\\') || storagePath.includes('//')) {
        return false;
    }
    return storagePath.length <= 512;
}

export function looksLikePdf(bytes: Uint8Array): boolean {
    return bytes.length >= 5 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46 && bytes[4] === 0x2d;
}

export function pdfTypeAllowed(fileName: string, mimeType: string): boolean {
    const mime = mimeType.trim().toLowerCase();
    if (mime === 'application/pdf' || mime === 'application/x-pdf') {
        return true;
    }
    const namedPdf = fileName.toLowerCase().endsWith('.pdf');
    return namedPdf && (mime === '' || mime === 'application/octet-stream');
}

export function validatePdfUpload(input: { fileName: string; mimeType: string; size: number; bytes: Uint8Array }): { ok: true } | { ok: false; error: string } {
    if (!pdfTypeAllowed(input.fileName, input.mimeType)) {
        return { ok: false, error: 'Choose a PDF rate confirmation.' };
    }
    if (!Number.isFinite(input.size) || input.size <= 0) {
        return { ok: false, error: 'That PDF is empty.' };
    }
    if (input.size > MAX_PDF_BYTES || input.bytes.byteLength > MAX_PDF_BYTES) {
        return { ok: false, error: 'PDFs must be 10 MB or smaller.' };
    }
    if (!looksLikePdf(input.bytes)) {
        return { ok: false, error: 'That file is not a PDF.' };
    }
    return { ok: true };
}
