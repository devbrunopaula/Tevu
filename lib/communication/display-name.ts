function normalized(value: string | null | undefined): string {
    return (value ?? '').replace(/\s+/g, ' ').trim();
}

/** Name shown in Chat and Mailbox. display_name wins, then full_name, then email. */
export function communicationDisplayName(displayName: string | null | undefined, fullName: string | null | undefined, email: string | null | undefined): string {
    const display = normalized(displayName);
    if (display) {
        return display;
    }
    const legal = normalized(fullName);
    if (legal) {
        return legal;
    }
    return (email ?? '').trim();
}