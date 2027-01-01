import { createHmac, timingSafeEqual } from 'node:crypto';

const PURPOSE = 'setup-email-reminders-v1';

function signingKey(): string | null {
    const dedicated = process.env.SETUP_REMINDER_UNSUBSCRIBE_SECRET?.trim();
    if (dedicated) {
        return dedicated;
    }
    const cron = process.env.CRON_SECRET?.trim();
    return cron || null;
}

export function createSetupReminderUnsubscribeToken(userId: string): string | null {
    const key = signingKey();
    if (!key || !userId) {
        return null;
    }
    const payload = `${PURPOSE}:${userId}`;
    const mac = createHmac('sha256', key).update(payload, 'utf8').digest('base64url');
    return `${Buffer.from(userId, 'utf8').toString('base64url')}.${mac}`;
}

export function verifySetupReminderUnsubscribeToken(token: string): string | null {
    const key = signingKey();
    if (!key) {
        return null;
    }
    const parts = token.split('.');
    if (parts.length !== 2) {
        return null;
    }
    const [userPart, mac] = parts;
    if (!userPart || !mac) {
        return null;
    }
    let userId: string;
    try {
        userId = Buffer.from(userPart, 'base64url').toString('utf8');
    } catch {
        return null;
    }
    const expected = createHmac('sha256', key).update(`${PURPOSE}:${userId}`, 'utf8').digest('base64url');
    const left = Buffer.from(mac, 'utf8');
    const right = Buffer.from(expected, 'utf8');
    if (left.length !== right.length || !timingSafeEqual(left, right)) {
        return null;
    }
    return userId;
}