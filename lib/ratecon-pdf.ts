import { extractText, getDocumentProxy } from 'unpdf';

/**
 * Reads text from a PDF with unpdf (serverless PDF.js, no native canvas).
 * Pages are joined with blank lines. unpdf's mergePages option collapses
 * whitespace, which would hide the labels this parser matches.
 */
export async function extractPdfText(bytes: Uint8Array): Promise<string> {
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const pdf = await getDocumentProxy(copy);
    try {
        const extracted = await extractText(pdf, { mergePages: false });
        const pages = Array.isArray(extracted.text) ? extracted.text : [extracted.text];
        return pages
            .map((page) => page.replace(/\u0000/g, '').trim())
            .filter((page) => page.length > 0)
            .join('\n\n');
    } finally {
        await pdf.destroy();
    }
}
