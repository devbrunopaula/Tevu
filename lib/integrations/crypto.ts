import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

const PREFIX = 'v1';
const IV_BYTES = 12;
const TAG_BYTES = 16;

export class IntegrationsCryptoError extends Error {
    constructor(message: string) {
        super(message);
        this.name = 'IntegrationsCryptoError';
    }
}

export function readIntegrationsEncryptionKey(raw = process.env.INTEGRATIONS_ENCRYPTION_KEY): Buffer {
    const value = raw?.trim() ?? '';
    if (!value) {
        throw new IntegrationsCryptoError('INTEGRATIONS_ENCRYPTION_KEY is not set.');
    }
    let key: Buffer;
    try {
        key = Buffer.from(value, 'base64');
    } catch {
        throw new IntegrationsCryptoError('INTEGRATIONS_ENCRYPTION_KEY must be 32-byte base64.');
    }
    if (key.length !== 32) {
        throw new IntegrationsCryptoError('INTEGRATIONS_ENCRYPTION_KEY must decode to 32 bytes.');
    }
    return key;
}

export function encryptSecret(plaintext: string, key = readIntegrationsEncryptionKey()): string {
    const iv = randomBytes(IV_BYTES);
    const cipher = createCipheriv('aes-256-gcm', key, iv);
    const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return `${PREFIX}.${iv.toString('base64url')}.${tag.toString('base64url')}.${encrypted.toString('base64url')}`;
}

export function decryptSecret(payload: string, key = readIntegrationsEncryptionKey()): string {
    const parts = payload.split('.');
    if (parts.length !== 4 || parts[0] !== PREFIX) {
        throw new IntegrationsCryptoError('Encrypted token payload is invalid.');
    }
    const iv = Buffer.from(parts[1] ?? '', 'base64url');
    const tag = Buffer.from(parts[2] ?? '', 'base64url');
    const encrypted = Buffer.from(parts[3] ?? '', 'base64url');
    if (iv.length !== IV_BYTES || tag.length !== TAG_BYTES) {
        throw new IntegrationsCryptoError('Encrypted token payload is invalid.');
    }
    const decipher = createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8');
}
