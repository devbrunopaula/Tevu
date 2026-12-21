const REPLACEMENTS: Array<[RegExp, string]> = [
    [/tenant slug/gi, 'company address'],
    [/\bsupabase\b/gi, ''],
    [/\brls\b/gi, ''],
    [/x\.ai/gi, ''],
    [/\bxai\b/gi, ''],
    [/\bgrok\b/gi, 'Bruno'],
    [/\blandstar\b/gi, 'rate confirmation'],
    [/\btenant\b/gi, 'company'],
    [/\bapi\b/gi, 'keys'],
];

/** Last-line cleanup so a model reply cannot surface internal names in the product. */
export function sanitizeAssistantText(input: string): string {
    let text = input;
    for (const [pattern, replacement] of REPLACEMENTS) {
        text = text.replace(pattern, replacement);
    }
    return text
        .replace(/[ \t]{2,}/g, ' ')
        .replace(/ +\n/g, '\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
}
