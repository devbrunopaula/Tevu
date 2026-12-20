const INBOUND_RECIPIENT_RE = /^loads-([0-9a-f]{24})@in\.tevu\.app$/i;

export function normalizeInboundRecipient(value: string): string {
    const trimmed = value.trim();
    const bracketMatch = /<([^>]+)>/.exec(trimmed);
    return (bracketMatch?.[1] ?? trimmed).trim();
}

export function extractInboundRecipientToken(...values: Array<string | null | undefined>): string | null {
    for (const value of values) {
        if (!value) {
            continue;
        }
        const normalized = normalizeInboundRecipient(value).toLowerCase();
        const match = INBOUND_RECIPIENT_RE.exec(normalized);
        if (match?.[1]) {
            return match[1].toLowerCase();
        }
    }
    return null;
}