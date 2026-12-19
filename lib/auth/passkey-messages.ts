export const PASSKEY_MESSAGE_KEYS = [
    'passkey_cancelled',
    'passkey_unsupported',
    'passkey_not_found',
    'passkey_failed',
    'passkey_not_configured',
    'passkey_register_failed',
    'passkey_already_registered',
    'passkey_remove_failed',
    'passkey_sign_in_required',
    'passkey_no_tenant',
    'passkey_registered',
    'passkey_removed',
] as const;

const KNOWN = new Set<string>(PASSKEY_MESSAGE_KEYS);

export function passkeyMessageKey(code: string | null | undefined, fallback = 'passkey_failed'): string {
    if (code && KNOWN.has(code)) {
        return code;
    }
    return fallback;
}
