import { splitPersonName } from '@/lib/mailbox/content';

export type MailTeammate = {
    userId: string;
    name: string;
    email: string;
    /** Membership role when the directory includes it. Empty when the row has none. */
    role: string;
};

type MemberSource = {
    user_id: string;
    full_name: string | null;
    email: string | null;
    role?: string | null;
};

export function mailTeammateLabel(member: MailTeammate): string {
    return `${member.name} — ${member.email}`;
}

export function mailTeammatesFromMembers(members: readonly MemberSource[]): MailTeammate[] {
    const byEmail = new Map<string, MailTeammate>();
    for (const member of members) {
        const email = member.email?.trim().toLowerCase() ?? '';
        if (!email || !email.includes('@')) {
            continue;
        }
        const name = splitPersonName(member.full_name, email);
        const label = `${name.firstName} ${name.lastName}`.trim();
        byEmail.set(email, {
            userId: member.user_id,
            name: label || email,
            email,
            role: (member.role ?? '').trim().toLowerCase(),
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
    return name.includes(needle) || email.startsWith(needle) || local.startsWith(needle) || role === needle || role.startsWith(needle) || role.includes(needle);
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
