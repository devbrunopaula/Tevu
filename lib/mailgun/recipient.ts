const INBOUND_LOCAL_PART_RE = /^[a-z0-9](?:[a-z0-9-]{0,23})-[a-z0-9]{4}$/i;
const INBOUND_RECIPIENT_RE = /^([a-z0-9](?:[a-z0-9-]{0,23})-[a-z0-9]{4})@in\.tevu\.app$/i;

export function formatInboundEmailAddress(token: string): string {
    return `${token}@in.tevu.app`;
}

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
        if (match?.[1] && INBOUND_LOCAL_PART_RE.test(match[1])) {
            return match[1].toLowerCase();
        }
    }
    return null;
}