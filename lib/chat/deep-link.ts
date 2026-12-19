export function chatDeepLink(search: string): { contactId: string | null; messageId: string | null } {
    const queryIndex = search.indexOf('?');
    const raw = queryIndex >= 0 ? search.slice(queryIndex + 1) : search.replace(/^\?/, '');
    const params = new URLSearchParams(raw);
    const contactId = params.get('contact')?.trim() || null;
    const messageId = params.get('message')?.trim() || null;
    return { contactId, messageId };
}
