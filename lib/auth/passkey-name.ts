const LABELS = [
    { pattern: /iPad/i, name: 'iPad — Face ID' },
    { pattern: /iPhone/i, name: 'iPhone — Face ID' },
    { pattern: /Android/i, name: 'Android — Passkey' },
    { pattern: /Macintosh|Mac OS X/i, name: 'Mac — Touch ID' },
    { pattern: /Windows/i, name: 'Windows — Passkey' },
] as const;

/**
 * A short device label for a newly registered passkey. iPad is checked before
 * Mac because iPadOS includes "Mac OS X" in the User-Agent.
 */
export function friendlyPasskeyName(userAgent: string | null | undefined): string {
    const agent = (userAgent ?? '').slice(0, 512);
    for (const label of LABELS) {
        if (label.pattern.test(agent)) {
            return label.name;
        }
    }
    return 'Passkey';
}

export function formatPasskeyDate(iso: string, locale: string): string {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) {
        return '';
    }
    return new Intl.DateTimeFormat(locale, { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' }).format(date);
}
