import { mailRoleLabel } from '@/lib/mailbox/directory';
import type { ChatContactView } from '@/lib/chat/view';

/** Display name or email substring match for the new-message teammate picker. */
export function chatTeammateMatchesQuery(query: string, contact: Pick<ChatContactView, 'name' | 'email'>): boolean {
    const needle = query.trim().toLowerCase();
    if (!needle) {
        return true;
    }
    const name = contact.name.trim().toLowerCase();
    const email = contact.email.trim().toLowerCase();
    return name.includes(needle) || email.includes(needle);
}

/** Direct-message teammates only (no group threads). */
export function filterChatNewMessageTeammates(contacts: readonly ChatContactView[], query: string): ChatContactView[] {
    const direct = contacts.filter((contact) => !contact.group);
    const needle = query.trim();
    if (!needle) {
        return direct;
    }
    return direct.filter((contact) => chatTeammateMatchesQuery(needle, contact));
}

export function chatRoleBadgeLabel(role: string | null | undefined): string {
    const label = mailRoleLabel(role);
    if (label) {
        return label;
    }
    const key = (role ?? '').trim().toLowerCase();
    if (key === 'accounting') {
        return 'Accounting';
    }
    return '';
}

export function chatRoleBadgeClass(role: string | null | undefined): string {
    const key = (role ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_');
    switch (key) {
        case 'dispatcher':
        case 'tenant_owner':
        case 'owner':
            return 'badge badge-outline-primary';
        case 'accounting':
        case 'platform_super_admin':
        case 'admin':
            return 'badge badge-outline-info';
        case 'driver':
            return 'badge badge-outline-success';
        default:
            return key ? 'badge badge-outline-dark' : '';
    }
}