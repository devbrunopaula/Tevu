import { validatePdfUpload } from '@/lib/loads/files';

export type InboundPdfAttachment = {
    fieldName: string;
    fileName: string;
    mimeType: string;
    bytes: Uint8Array;
};

export async function firstValidPdfAttachment(formData: FormData): Promise<InboundPdfAttachment | null> {
    const fields = Array.from(formData.entries())
        .filter(([fieldName]) => /^attachment-\d+$/i.test(fieldName))
        .sort(([left], [right]) => left.localeCompare(right, undefined, { numeric: true }));

    for (const [fieldName, value] of fields) {
        if (!(value instanceof File) || value.size <= 0) {
            continue;
        }
        const bytes = new Uint8Array(await value.arrayBuffer());
        const valid = validatePdfUpload({
            fileName: value.name || 'rate-confirmation.pdf',
            mimeType: value.type,
            size: value.size,
            bytes,
        });
        if (!valid.ok) {
            continue;
        }
        return {
            fieldName,
            fileName: value.name || 'rate-confirmation.pdf',
            mimeType: value.type || 'application/pdf',
            bytes,
        };
    }
    return null;
}

export function countAttachmentFields(formData: FormData): number {
    let count = 0;
    for (const [fieldName, value] of Array.from(formData.entries())) {
        if (!/^attachment-\d+$/i.test(fieldName)) {
            continue;
        }
        if (value instanceof File && value.size > 0) {
            count += 1;
        }
    }
    return count;
}