import { communicationDisplayName } from '@/lib/communication/display-name';
import { parseRecipientList } from '@/lib/mailbox/content';

export type MailTeammate = {
    userId: string;
    /** Preferred name (display_name, else full_name). The email when both are empty. */
    name: string;
    email: string;
    /** Membership role when the directory includes it. Empty when the row has none. */
    role: string;
    avatarUrl?: string | null;
};

type MemberSource = {
    user_id: string;
    full_name: string | null;
    email: string | null;
    role?: string | null;
    display_name?: string | null;
    avatar_path?: string | null;
};

/**
 * Preferred name for mailbox lists and labels.
 * When the directory RPC already coalesced display_name into `full_name`, pass display_name as null.
 */
export function mailLegalName(
    fullName: string | null | undefined,
    email: string | null | undefined,
    displayName?: string | null | undefined,
): string {
    return communicationDisplayName(displayName, fullName, email);
}

/** Short role shown next to a person. `tenant_owner` is Owner. */
export function mailRoleLabel(role: string | null | undefined): string {
    const key = (role ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_');
    switch (key) {
        case 'tenant_owner':
        case 'owner':
            return 'Owner';
        case 'dispatcher':
            return 'Dispatcher';
        case 'driver':
            return 'Driver';
        case 'platform_super_admin':
            return 'Admin';
        case '':
            return '';
        default:
            return key
                .split('_')
                .filter(Boolean)
                .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
                .join(' ');
    }
}

export function mailTeammateLabel(member: MailTeammate): string {
    return `${member.name} — ${member.email}`;
}

export function mailTeammatesFromMembers(members: readonly MemberSource[], avatars?: ReadonlyMap<string, string>): MailTeammate[] {
    const byEmail = new Map<string, MailTeammate>();
    for (const member of members) {
        const email = member.email?.trim().toLowerCase() ?? '';
        if (!email || !email.includes('@')) {
            continue;
        }
        byEmail.set(email, {
            userId: member.user_id,
            name: mailLegalName(member.full_name, email, member.display_name),
            email,
            role: (member.role ?? '').trim().toLowerCase(),
            avatarUrl: avatars?.get(member.user_id) ?? null,
        });
    }
    return Array.from(byEmail.values()).sort((left, right) => left.name.localeCompare(right.name) || left.email.localeCompare(right.email));
}

function roleText(role: string): string {
    return role.replace(/_/g, ' ').trim().toLowerCase();
}

/** Name, role, or email / local-part prefix. "dispatcher" matches Demo Dispatcher and dispatcher@tevu.app. */
export function mailTeammateMatches(query: string, member: MailTeammate): boolean {
    const needle = query.trim().toLowerCase();
    if (!needle) {
        return false;
    }
    const name = member.name.trim().toLowerCase();
    const email = member.email.trim().toLowerCase();
    const local = email.split('@')[0] ?? '';
    const role = roleText(member.role);
    const label = mailRoleLabel(member.role).toLowerCase();
    return name.includes(needle) || email.startsWith(needle) || local.startsWith(needle) || role === needle || role.startsWith(needle) || role.includes(needle) || label.includes(needle);
}

/** The address still being typed, after the last comma or semicolon. */
export function activeMailboxQuery(value: string): string {
    const comma = Math.max(value.lastIndexOf(','), value.lastIndexOf(';'));
    return (comma === -1 ? value : value.slice(comma + 1)).trim();
}

export function applyMailboxTeammate(value: string, email: string): string {
    const comma = Math.max(value.lastIndexOf(','), value.lastIndexOf(';'));
    if (comma === -1) {
        return email;
    }
    const head = value.slice(0, comma + 1).replace(/\s+$/, '');
    return `${head} ${email}`;
}

export function suggestMailboxTeammates(value: string, members: readonly MailTeammate[]): MailTeammate[] {
    const query = activeMailboxQuery(value);
    if (!query) {
        return [];
    }
    if (members.some((member) => member.email === query.toLowerCase())) {
        return [];
    }
    return members.filter((member) => mailTeammateMatches(query, member)).slice(0, 8);
}

/** People who can be picked. Excluded ids (the signed-in user, or someone already chosen elsewhere) stay out. */
export function filterMailboxPickerMembers(query: string, members: readonly MailTeammate[], excludeIds: readonly string[] = []): MailTeammate[] {
    const hidden = new Set(excludeIds.filter(Boolean));
    const visible = members.filter((member) => !hidden.has(member.userId));
    const needle = query.trim().toLowerCase();
    if (!needle) {
        return visible;
    }
    return visible.filter((member) => mailTeammateMatches(needle, member));
}

export function selectMailboxRecipient(currentIds: readonly string[], userId: string, mode: 'single' | 'multiple'): string[] {
    if (!userId) {
        return [...currentIds];
    }
    if (mode === 'single') {
        return [userId];
    }
    if (currentIds.includes(userId)) {
        return [...currentIds];
    }
    return [...currentIds, userId];
}

export function removeMailboxRecipient(currentIds: readonly string[], userId: string): string[] {
    return currentIds.filter((id) => id !== userId);
}

export function mailboxEmailsForIds(ids: readonly string[], members: readonly MailTeammate[]): string {
    const byId = new Map(members.map((member) => [member.userId, member.email]));
    const emails: string[] = [];
    const seen = new Set<string>();
    for (const id of ids) {
        const email = byId.get(id);
        if (!email || seen.has(email)) {
            continue;
        }
        seen.add(email);
        emails.push(email);
    }
    return emails.join(', ');
}

export function mailboxIdsFromEmails(value: string, members: readonly MailTeammate[]): string[] {
    const byEmail = new Map(members.map((member) => [member.email, member.userId]));
    const ids: string[] = [];
    for (const email of parseRecipientList(value)) {
        const userId = byEmail.get(email);
        if (userId && !ids.includes(userId)) {
            ids.push(userId);
        }
    }
    return ids;
}

function recipientTokens(value: string): string[] {
    const tokens: string[] = [];
    for (const chunk of value.split(/[,;]/)) {
        const trimmed = chunk.trim();
        if (!trimmed) {
            continue;
        }
        if (trimmed.includes('@') && /\s/.test(trimmed)) {
            tokens.push(...trimmed.split(/\s+/).filter(Boolean));
            continue;
        }
        tokens.push(trimmed);
    }
    return tokens;
}

function resolveMailboxToken(token: string, members: readonly MailTeammate[]): { ok: true; email: string } | { ok: false; error: string } {
    const query = token.trim().toLowerCase();
    const exact = members.find((member) => member.email === query);
    if (exact) {
        return { ok: true, email: exact.email };
    }
    const matches = members.filter((member) => mailTeammateMatches(query, member));
    if (matches.length === 1) {
        return { ok: true, email: matches[0].email };
    }
    if (matches.length > 1) {
        return { ok: false, error: 'Several people match that. Pick one from the list.' };
    }
    return { ok: false, error: 'Choose someone in this carrier.' };
}

/**
 * Turn To/Cc text into member emails.
 * A unique name, role, or email prefix such as "dispatcher" becomes that person's address.
 * An empty field stays empty so Cc can be left blank.
 */
export function resolveMailboxRecipients(value: string, members: readonly MailTeammate[]): { ok: true; emails: string[] } | { ok: false; error: string } {
    const emails: string[] = [];
    const seen = new Set<string>();
    for (const token of recipientTokens(value)) {
        const resolved = resolveMailboxToken(token, members);
        if (!resolved.ok) {
            return resolved;
        }
        if (!seen.has(resolved.email)) {
            seen.add(resolved.email);
            emails.push(resolved.email);
        }
    }
    return { ok: true, emails };
}
