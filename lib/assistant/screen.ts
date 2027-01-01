/** Friendly screen name for the chat header and the model context note. */
export function brunoScreenLabel(pathname: string): string {
    const path = normalizeAssistantPath(pathname) ?? '/';
    if (path === '/' || path === '/analytics') {
        return 'Dashboard';
    }
    if (path.startsWith('/loads/billing')) {
        return 'Billing';
    }
    if (path.startsWith('/reports') || path.startsWith('/loads/reports')) {
        return 'Reports';
    }
    if (path.startsWith('/loads/history')) {
        return 'History';
    }
    if (path.startsWith('/loads/import')) {
        return 'Import rate confirmation';
    }
    if (/^\/loads\/[^/]+$/.test(path)) {
        return 'Load detail';
    }
    if (path === '/loads' || path.startsWith('/loads/')) {
        return 'Loads';
    }
    if (path.startsWith('/fuel')) {
        return 'Fuel & IFTA';
    }
    if (path.startsWith('/equipment') || path.startsWith('/maintenance')) {
        return 'Equipment & Maintenance';
    }
    if (path.startsWith('/settlements')) {
        return 'Settlements';
    }
    if (/^\/contacts\/[^/]+$/.test(path)) {
        return 'Contact';
    }
    if (path.startsWith('/contacts')) {
        return 'Contacts';
    }
    if (path.startsWith('/apps/mailbox')) {
        return 'Mailbox';
    }
    if (path.startsWith('/apps/chat')) {
        return 'Chat';
    }
    if (path.startsWith('/settings/costs')) {
        return 'Cost profile';
    }
    if (path.startsWith('/settings/import')) {
        return 'Import settings';
    }
    if (path.startsWith('/settings/integrations')) {
        return 'Integrations';
    }
    if (path.startsWith('/settings/marketplace')) {
        return 'Marketplace';
    }
    if (path.startsWith('/settings/security')) {
        return 'Security';
    }
    if (path.startsWith('/settings/api')) {
        return 'Company keys';
    }
    if (path.startsWith('/settings')) {
        return 'Settings';
    }
    if (path.startsWith('/users/profile')) {
        return 'Profile';
    }
    return 'Tevu';
}

export function screenContextNote(pathname: string | undefined): string | null {
    const path = pathname ? normalizeAssistantPath(pathname) : null;
    if (!path) {
        return null;
    }
    const label = brunoScreenLabel(path);
    return `The person currently has the ${label} screen open (${path}). Tailor steps to that screen when it helps. You still cannot see their records.`;
}

/** Accepts an in-app path and drops a query string. Returns null when the value is not a safe path. */
export function normalizeAssistantPath(value: string): string | null {
    const trimmed = value.trim();
    if (!trimmed || trimmed.length > 200 || !trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.includes('\\') || trimmed.includes('://')) {
        return null;
    }
    const withoutHash = trimmed.split('#')[0] ?? '';
    const path = withoutHash.split('?')[0] ?? '';
    if (!path.startsWith('/') || path.includes(' ') || /[\u0000-\u001F\u007F]/.test(path)) {
        return null;
    }
    return path;
}
