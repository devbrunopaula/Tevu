const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const PHONE = /(\+?1[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}/g;
const SECRET = /(password|passwd|secret|token|authorization|api[_-]?key)\s*[:=]\s*\S+/gi;

export function redactErrorText(value: string | null | undefined, max = 2000): string | null {
    if (value == null) {
        return null;
    }
    return value.replace(EMAIL, '[redacted-email]').replace(PHONE, '[redacted-phone]').replace(SECRET, '$1=[redacted]').slice(0, max);
}

export function fingerprintError(input: { name?: string | null; route?: string | null; message?: string | null }): string {
    const raw = `${input.name ?? ''}|${input.route ?? ''}|${redactErrorText(input.message) ?? ''}`;
    let hash = 0;
    for (let index = 0; index < raw.length; index += 1) {
        hash = (hash * 31 + raw.charCodeAt(index)) >>> 0;
    }
    return hash.toString(16).padStart(8, '0');
}

export function shortErrorId(requestId: string): string {
    return requestId.replace(/-/g, '').slice(0, 8).toUpperCase();
}
