/** US phone display and validation for signup (no backend jargon in UI). */

const DIGITS_ONLY = /\D/g;

export function stripUsPhoneDigits(value: string): string {
    const digits = value.replace(DIGITS_ONLY, '');
    if (digits.length <= 10) {
        return digits;
    }
    if (digits.length === 11 && digits.startsWith('1')) {
        return digits.slice(1);
    }
    return digits.slice(0, 10);
}

export function formatUsPhoneInput(value: string): string {
    const digits = stripUsPhoneDigits(value);
    if (digits.length === 0) {
        return '';
    }
    if (digits.length <= 3) {
        return `(${digits}`;
    }
    if (digits.length <= 6) {
        return `(${digits.slice(0, 3)}) ${digits.slice(3)}`;
    }
    return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
}

export function isCompleteUsPhone(value: string): boolean {
    return stripUsPhoneDigits(value).length === 10;
}

export function usPhoneDigitsForStorage(value: string): string {
    return stripUsPhoneDigits(value);
}