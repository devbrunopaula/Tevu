'use client';

import { browserSupportsWebAuthn, startAuthentication, startRegistration, WebAuthnError } from '@simplewebauthn/browser';
import type { AuthenticationResponseJSON, PublicKeyCredentialCreationOptionsJSON, PublicKeyCredentialRequestOptionsJSON, RegistrationResponseJSON } from '@simplewebauthn/browser';
import { passkeyMessageKey } from '@/lib/auth/passkey-messages';

export type PasskeyRecord = {
    id: string;
    friendlyName: string;
    deviceType: string | null;
    createdAt: string;
    lastUsedAt: string | null;
};

export class PasskeyClientError extends Error {
    readonly code: string;

    constructor(code: string) {
        super(code);
        this.name = 'PasskeyClientError';
        this.code = code;
    }
}

export function passkeysSupported(): boolean {
    return typeof window !== 'undefined' && browserSupportsWebAuthn();
}

export function passkeyClientMessage(error: unknown, fallback = 'passkey_failed'): string {
    if (error instanceof PasskeyClientError) {
        return passkeyMessageKey(error.code, fallback);
    }
    return fallback;
}

function ceremonyCode(error: unknown, fallback: string): string {
    const name = error instanceof Error ? error.name : '';
    const code = error instanceof WebAuthnError ? error.code : '';
    if (code === 'ERROR_CEREMONY_ABORTED' || name === 'NotAllowedError' || name === 'AbortError') {
        return 'passkey_cancelled';
    }
    if (code === 'ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED' || name === 'InvalidStateError') {
        return 'passkey_already_registered';
    }
    if (name === 'NotSupportedError' || code === 'ERROR_INVALID_DOMAIN' || code === 'ERROR_INVALID_RP_ID') {
        return 'passkey_unsupported';
    }
    return fallback;
}

async function readJson(response: Response): Promise<Record<string, unknown>> {
    const text = await response.text();
    if (!text) {
        return {};
    }
    try {
        const parsed = JSON.parse(text) as unknown;
        return typeof parsed === 'object' && parsed !== null ? (parsed as Record<string, unknown>) : {};
    } catch {
        return {};
    }
}

function errorCode(body: Record<string, unknown>, fallback: string): string {
    return passkeyMessageKey(typeof body.error === 'string' ? body.error : null, fallback);
}

function asPasskey(value: unknown): PasskeyRecord {
    if (typeof value !== 'object' || value === null) {
        throw new PasskeyClientError('passkey_failed');
    }
    const row = value as Record<string, unknown>;
    if (typeof row.id !== 'string' || typeof row.friendlyName !== 'string' || typeof row.createdAt !== 'string') {
        throw new PasskeyClientError('passkey_failed');
    }
    return {
        id: row.id,
        friendlyName: row.friendlyName,
        deviceType: typeof row.deviceType === 'string' ? row.deviceType : null,
        createdAt: row.createdAt,
        lastUsedAt: typeof row.lastUsedAt === 'string' ? row.lastUsedAt : null,
    };
}

export async function registerPasskey(): Promise<PasskeyRecord> {
    if (!passkeysSupported()) {
        throw new PasskeyClientError('passkey_unsupported');
    }
    const optionsResponse = await fetch('/api/auth/passkey/register/options', { method: 'POST', cache: 'no-store' });
    const optionsBody = await readJson(optionsResponse);
    if (!optionsResponse.ok) {
        throw new PasskeyClientError(errorCode(optionsBody, 'passkey_register_failed'));
    }
    let attestation: RegistrationResponseJSON;
    try {
        attestation = await startRegistration({ optionsJSON: optionsBody as unknown as PublicKeyCredentialCreationOptionsJSON });
    } catch (error) {
        throw new PasskeyClientError(ceremonyCode(error, 'passkey_register_failed'));
    }
    const verifyResponse = await fetch('/api/auth/passkey/register/verify', {
        method: 'POST',
        cache: 'no-store',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ response: attestation }),
    });
    const verifyBody = await readJson(verifyResponse);
    if (!verifyResponse.ok) {
        throw new PasskeyClientError(errorCode(verifyBody, 'passkey_register_failed'));
    }
    return asPasskey(verifyBody.passkey);
}

export async function listSavedPasskeys(): Promise<PasskeyRecord[]> {
    const response = await fetch('/api/auth/passkey/list', { cache: 'no-store' });
    const body = await readJson(response);
    if (!response.ok) {
        throw new PasskeyClientError(errorCode(body, 'passkey_failed'));
    }
    if (!Array.isArray(body.passkeys)) {
        throw new PasskeyClientError('passkey_failed');
    }
    return body.passkeys.map((row) => asPasskey(row));
}

export async function removePasskey(id: string): Promise<void> {
    const response = await fetch(`/api/auth/passkey/${encodeURIComponent(id)}`, { method: 'DELETE', cache: 'no-store' });
    const body = await readJson(response);
    if (!response.ok) {
        throw new PasskeyClientError(errorCode(body, 'passkey_remove_failed'));
    }
}

export async function authenticateWithPasskey(input: { email?: string | null; nextPath?: string | null }): Promise<string> {
    if (!passkeysSupported()) {
        throw new PasskeyClientError('passkey_unsupported');
    }
    const optionsResponse = await fetch('/api/auth/passkey/authenticate/options', {
        method: 'POST',
        cache: 'no-store',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: input.email ?? '' }),
    });
    const optionsBody = await readJson(optionsResponse);
    if (!optionsResponse.ok) {
        throw new PasskeyClientError(errorCode(optionsBody, 'passkey_failed'));
    }
    let assertion: AuthenticationResponseJSON;
    try {
        assertion = await startAuthentication({ optionsJSON: optionsBody as unknown as PublicKeyCredentialRequestOptionsJSON });
    } catch (error) {
        throw new PasskeyClientError(ceremonyCode(error, 'passkey_failed'));
    }
    const verifyResponse = await fetch('/api/auth/passkey/authenticate/verify', {
        method: 'POST',
        cache: 'no-store',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ response: assertion, next: input.nextPath ?? '' }),
    });
    const verifyBody = await readJson(verifyResponse);
    if (!verifyResponse.ok) {
        throw new PasskeyClientError(errorCode(verifyBody, 'passkey_failed'));
    }
    if (typeof verifyBody.redirectTo !== 'string' || !verifyBody.redirectTo.startsWith('/') || verifyBody.redirectTo.startsWith('//')) {
        throw new PasskeyClientError('passkey_failed');
    }
    return verifyBody.redirectTo;
}
