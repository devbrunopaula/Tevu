import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { readIntegrationsEncryptionKey } from '@/lib/integrations/crypto';

const STATE_TTL_MS = 10 * 60 * 1000;

export type MotiveOAuthState = {
    tenantId: string;
    userId: string;
    nonce: string;
    exp: number;
};

function sign(payload: string, key: Buffer): string {
    return createHmac('sha256', key).update(payload, 'utf8').digest('base64url');
}

export function createMotiveOAuthState(input: { tenantId: string; userId: string; now?: Date; key?: Buffer }): string {
    const now = input.now ?? new Date();
    const body: MotiveOAuthState = {
        tenantId: input.tenantId,
        userId: input.userId,
        nonce: randomBytes(16).toString('base64url'),
        exp: now.getTime() + STATE_TTL_MS,
    };
    const payload = Buffer.from(JSON.stringify(body), 'utf8').toString('base64url');
    const key = input.key ?? readIntegrationsEncryptionKey();
    return `${payload}.${sign(payload, key)}`;
}

export function verifyMotiveOAuthState(
    state: string | null | undefined,
    expected: { tenantId: string; userId: string; now?: Date; key?: Buffer },
): MotiveOAuthState | null {
    if (!state) {
        return null;
    }
    const split = state.lastIndexOf('.');
    if (split <= 0) {
        return null;
    }
    const payload = state.slice(0, split);
    const signature = state.slice(split + 1);
    const key = expected.key ?? readIntegrationsEncryptionKey();
    const expectedSig = sign(payload, key);
    const left = Buffer.from(signature);
    const right = Buffer.from(expectedSig);
    if (left.length !== right.length || !timingSafeEqual(left, right)) {
        return null;
    }
    let parsed: MotiveOAuthState;
    try {
        parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as MotiveOAuthState;
    } catch {
        return null;
    }
    if (!parsed?.tenantId || !parsed.userId || !parsed.nonce || typeof parsed.exp !== 'number') {
        return null;
    }
    const now = expected.now ?? new Date();
    if (parsed.exp <= now.getTime()) {
        return null;
    }
    if (parsed.tenantId !== expected.tenantId || parsed.userId !== expected.userId) {
        return null;
    }
    return parsed;
}
