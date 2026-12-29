import { createHmac, timingSafeEqual } from 'node:crypto';

/** Motive signs the raw JSON body with HMAC-SHA1 and sends the hex digest in X-KT-Webhook-Signature. */
export function motiveWebhookSignature(rawBody: string, secret: string): string {
    return createHmac('sha1', secret).update(rawBody, 'utf8').digest('hex');
}

export function motiveWebhookSignatureMatches(rawBody: string, secret: string, header: string | null): boolean {
    if (!header || !secret) {
        return false;
    }
    const expected = motiveWebhookSignature(rawBody, secret);
    const received = header.trim().toLowerCase();
    const left = Buffer.from(expected, 'utf8');
    const right = Buffer.from(received, 'utf8');
    if (left.length !== right.length) {
        return false;
    }
    return timingSafeEqual(left, right);
}
