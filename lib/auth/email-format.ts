/** Client-side email shape check (blur/submit); not a deliverability guarantee. */

const EMAIL_FORMAT = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isValidEmailFormat(value: string): boolean {
    const trimmed = value.trim();
    if (!trimmed) {
        return false;
    }
    return EMAIL_FORMAT.test(trimmed);
}