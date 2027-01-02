import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { ApiScope } from '@/lib/api/v1/types';

const PREFIX = 'tv_live_';

export function newId(): string {
    return randomUUID();
}

export function hashApiKey(plaintext: string): string {
    return createHash('sha256').update(plaintext, 'utf8').digest('hex');
}

export function generateApiKey(): { plaintext: string; keyPrefix: string; keyHash: string } {
    const secret = randomBytes(16).toString('hex');
    const plaintext = `${PREFIX}${secret}`;
    return {
        plaintext,
        keyPrefix: plaintext.slice(0, PREFIX.length + 4),
        keyHash: hashApiKey(plaintext),
    };
}

export function isApiScope(value: string): value is ApiScope {
    return (
        value === 'loads:read' ||
        value === 'loads:write' ||
        value === 'documents:read' ||
        value === 'documents:write' ||
        value === 'costs:read' ||
        value === 'costs:write' ||
        value === 'settlements:read' ||
        value === 'settlements:write' ||
        value === 'equipment:read' ||
        value === 'equipment:write' ||
        value === 'ifta:read' ||
        value === 'eld:write' ||
        value === 'telematics:write' ||
        value === 'freight_intel:read' ||
        value === 'freight_intel:write' ||
        value === 'integrations:read' ||
        value === 'reports:read' ||
        value === 'audit:read' ||
        value === 'contacts:read' ||
        value === 'contacts:write' ||
        value === 'billing:read' ||
        value === 'metrics:read'
    );
}

export function expirationFromChoice(choice: 'never' | '90d' | '1y', now: Date): string | null {
    if (choice === 'never') {
        return null;
    }
    const next = new Date(now.getTime());
    next.setUTCDate(next.getUTCDate() + (choice === '90d' ? 90 : 365));
    return next.toISOString();
}

export function effectiveRateLimit(keyLimit: number, planLimit: number | null): number {
    if (planLimit == null) {
        return keyLimit;
    }
    return Math.min(keyLimit, planLimit);
}
