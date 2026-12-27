import { MAX_PDF_BYTES, validatePdfUpload } from '@/lib/loads/files';

export type InboundPdfAttachment = {
    fieldName: string;
    fileName: string;
    mimeType: string;
    bytes: Uint8Array;
};

export type InboundDocumentKind = 'pdf' | 'image';

export type InboundDocumentAttachment = InboundPdfAttachment & {
    kind: InboundDocumentKind;
};

const IMAGE_MIME = {
    'image/jpeg': 'image/jpeg',
    'image/jpg': 'image/jpeg',
    'image/png': 'image/png',
    'image/webp': 'image/webp',
} as const;

function attachmentEntries(formData: FormData): Array<[string, FormDataEntryValue]> {
    return Array.from(formData.entries())
        .filter(([fieldName]) => /^attachment-\d+$/i.test(fieldName))
        .sort(([left], [right]) => left.localeCompare(right, undefined, { numeric: true }));
}

export function imageMimeFromBytes(bytes: Uint8Array): 'image/jpeg' | 'image/png' | 'image/webp' | null {
    if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
        return 'image/jpeg';
    }
    if (
        bytes.length >= 8 &&
        bytes[0] === 0x89 &&
        bytes[1] === 0x50 &&
        bytes[2] === 0x4e &&
        bytes[3] === 0x47 &&
        bytes[4] === 0x0d &&
        bytes[5] === 0x0a &&
        bytes[6] === 0x1a &&
        bytes[7] === 0x0a
    ) {
        return 'image/png';
    }
    if (
        bytes.length >= 12 &&
        bytes[0] === 0x52 &&
        bytes[1] === 0x49 &&
        bytes[2] === 0x46 &&
        bytes[3] === 0x46 &&
        bytes[8] === 0x57 &&
        bytes[9] === 0x45 &&
        bytes[10] === 0x42 &&
        bytes[11] === 0x50
    ) {
        return 'image/webp';
    }
    return null;
}

function extensionOf(fileName: string): string {
    const match = fileName.toLowerCase().match(/\.([a-z0-9]+)$/);
    return match?.[1] ?? '';
}

function extensionMime(extension: string): 'image/jpeg' | 'image/png' | 'image/webp' | null {
    if (extension === 'jpg' || extension === 'jpeg') {
        return 'image/jpeg';
    }
    if (extension === 'png') {
        return 'image/png';
    }
    if (extension === 'webp') {
        return 'image/webp';
    }
    return null;
}

export function validateImageUpload(input: { fileName: string; mimeType: string; size: number; bytes: Uint8Array }): { ok: true; mimeType: 'image/jpeg' | 'image/png' | 'image/webp' } | { ok: false; error: string } {
    if (!Number.isFinite(input.size) || input.size <= 0 || input.bytes.byteLength <= 0) {
        return { ok: false, error: 'That image is empty.' };
    }
    if (input.size > MAX_PDF_BYTES || input.bytes.byteLength > MAX_PDF_BYTES) {
        return { ok: false, error: 'Images must be 10 MB or smaller.' };
    }
    const sniffed = imageMimeFromBytes(input.bytes);
    if (!sniffed) {
        return { ok: false, error: 'That file is not a supported image.' };
    }
    const declared = input.mimeType.trim().toLowerCase();
    const declaredMime = declared in IMAGE_MIME ? IMAGE_MIME[declared as keyof typeof IMAGE_MIME] : null;
    const loose = declared === '' || declared === 'application/octet-stream';
    const extensionMatches = extensionMime(extensionOf(input.fileName)) === sniffed;
    if (declaredMime && declaredMime !== sniffed) {
        return { ok: false, error: 'That image type is not supported.' };
    }
    if (!declaredMime && !(loose && extensionMatches)) {
        return { ok: false, error: 'That image type is not supported.' };
    }
    return { ok: true, mimeType: sniffed };
}

/**
 * Prefer a PDF when both a PDF and an image are attached so rate confirmations
 * keep their existing attachment choice. Images are used when no valid PDF exists.
 */
export async function firstInboundDocumentAttachment(formData: FormData): Promise<InboundDocumentAttachment | null> {
    const pdfs: InboundDocumentAttachment[] = [];
    const images: InboundDocumentAttachment[] = [];

    for (const [fieldName, value] of attachmentEntries(formData)) {
        if (!(value instanceof File) || value.size <= 0) {
            continue;
        }
        const bytes = new Uint8Array(await value.arrayBuffer());
        const fileName = value.name || 'document.pdf';
        const mimeType = value.type || '';
        const pdf = validatePdfUpload({ fileName, mimeType, size: value.size, bytes });
        if (pdf.ok) {
            pdfs.push({
                fieldName,
                fileName,
                mimeType: mimeType || 'application/pdf',
                bytes,
                kind: 'pdf',
            });
            continue;
        }
        const image = validateImageUpload({ fileName, mimeType, size: value.size, bytes });
        if (image.ok) {
            images.push({
                fieldName,
                fileName,
                mimeType: image.mimeType,
                bytes,
                kind: 'image',
            });
        }
    }

    return pdfs[0] ?? images[0] ?? null;
}

export async function firstValidPdfAttachment(formData: FormData): Promise<InboundPdfAttachment | null> {
    const document = await firstInboundDocumentAttachment(formData);
    if (!document || document.kind !== 'pdf') {
        return null;
    }
    return {
        fieldName: document.fieldName,
        fileName: document.fileName,
        mimeType: document.mimeType,
        bytes: document.bytes,
    };
}

export function countAttachmentFields(formData: FormData): number {
    let count = 0;
    for (const [, value] of attachmentEntries(formData)) {
        if (value instanceof File && value.size > 0) {
            count += 1;
        }
    }
    return count;
}
