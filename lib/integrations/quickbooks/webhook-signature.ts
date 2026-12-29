import { createHmac, timingSafeEqual } from 'node:crypto';

/** Intuit signs the raw body with HMAC-SHA256 and sends a base64 digest in intuit-signature. */
export function quickBooksWebhookSignature(rawBody: string, verifierToken: string): string {
    return createHmac('sha256', verifierToken).update(rawBody, 'utf8').digest('base64');
}

export function quickBooksWebhookSignatureMatches(rawBody: string, verifierToken: string, header: string | null): boolean {
    if (!header || !verifierToken) {
        return false;
    }
    const expected = quickBooksWebhookSignature(rawBody, verifierToken);
    const received = header.trim();
    const left = Buffer.from(expected, 'utf8');
    const right = Buffer.from(received, 'utf8');
    if (left.length !== right.length) {
        return false;
    }
    return timingSafeEqual(left, right);
}
