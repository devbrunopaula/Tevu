import type { InboundDocumentAttachment } from '@/lib/mailgun/attachments';
import type { InboundOcrExtractor } from '@/lib/mailgun/ocr';

export type InboundOcrStatus = 'not_needed' | 'used' | 'unavailable' | 'failed';

export type InboundTextSource = 'pdf' | 'ocr' | 'email_body';

export type InboundDocumentText = {
    text: string;
    source: InboundTextSource;
    ocrStatus: InboundOcrStatus;
};

function clean(value: string): string {
    return value.replace(/\u0000/g, '').trim();
}

/**
 * PDFs use the existing text extractor. Images, and PDFs whose text layer is empty,
 * call the injected OCR hook. With no hook and no OCR key, the email body is used
 * and the status stays `unavailable` so offline tests do not touch a network.
 */
export async function extractInboundDocumentText(input: {
    document: InboundDocumentAttachment;
    emailBody: string;
    extractPdfText: (bytes: Uint8Array) => Promise<string>;
    extractOcr?: InboundOcrExtractor | null;
    ocrConfigured: boolean;
}): Promise<InboundDocumentText> {
    if (input.document.kind === 'pdf') {
        const pdfText = clean(await input.extractPdfText(input.document.bytes));
        if (pdfText) {
            return { text: pdfText, source: 'pdf', ocrStatus: 'not_needed' };
        }
    }
    return readOcrOrEmailBody(input);
}

async function readOcrOrEmailBody(input: {
    document: InboundDocumentAttachment;
    emailBody: string;
    extractOcr?: InboundOcrExtractor | null;
    ocrConfigured: boolean;
}): Promise<InboundDocumentText> {
    const body = clean(input.emailBody);
    let ocrStatus: InboundOcrStatus = input.ocrConfigured ? 'failed' : 'unavailable';

    if (input.extractOcr) {
        try {
            const ocrText = clean(await input.extractOcr({ bytes: input.document.bytes, mimeType: input.document.mimeType, fileName: input.document.fileName }));
            if (ocrText) {
                return { text: ocrText, source: 'ocr', ocrStatus: 'used' };
            }
            ocrStatus = 'failed';
        } catch {
            ocrStatus = 'failed';
        }
    }

    return { text: body, source: 'email_body', ocrStatus };
}
