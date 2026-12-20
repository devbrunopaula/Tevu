import { createHmac, timingSafeEqual } from 'node:crypto';
import { MailgunConfigError, MailgunHttpError } from '@/lib/mailgun/errors';

const MAX_AGE_SECONDS = 15 * 60;
const FUTURE_SKEW_SECONDS = 5 * 60;

export function readMailgunSigningKey(): string {
    const key = process.env.MAILGUN_WEBHOOK_SIGNING_KEY?.trim() ?? '';
    if (!key) {
        throw new MailgunConfigError('MAILGUN_WEBHOOK_SIGNING_KEY is not set.');
    }
    return key;
}

export function verifyMailgunSignature(input: { timestamp: string; token: string; signature: string; signingKey: string }): void {
    const timestamp = input.timestamp.trim();
    const token = input.token.trim();
    const signature = input.signature.trim().toLowerCase();
    if (!timestamp || !token || !signature) {
        throw new MailgunHttpError(401, 'Invalid Mailgun signature.');
    }

    const unix = Number(timestamp);
    if (!Number.isFinite(unix)) {
        throw new MailgunHttpError(401, 'Invalid Mailgun signature.');
    }

    const now = Math.floor(Date.now() / 1000);
    if (unix < now - MAX_AGE_SECONDS || unix > now + FUTURE_SKEW_SECONDS) {
        throw new MailgunHttpError(401, 'Invalid Mailgun signature.');
    }

    const digest = createHmac('sha256', input.signingKey).update(`${timestamp}${token}`).digest('hex');
    const expected = Buffer.from(digest, 'utf8');
    const received = Buffer.from(signature, 'utf8');
    if (expected.length !== received.length || !timingSafeEqual(expected, received)) {
        throw new MailgunHttpError(401, 'Invalid Mailgun signature.');
    }
}

export function signMailgunWebhook(input: { timestamp: string; token: string; signingKey: string }): string {
    return createHmac('sha256', input.signingKey).update(`${input.timestamp}${input.token}`).digest('hex');
}