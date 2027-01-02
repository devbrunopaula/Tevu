import { canAccessPath, type AppRole } from '@/lib/auth/access';
import { getAccessContext, requireVerifiedEmailApi } from '@/lib/auth/session';
import { canManageContacts } from '@/lib/contacts/access-manage';

export type ContactsActor = {
    userId: string;
    tenantId: string;
};

export async function requireContactsApi(): Promise<{ actor: ContactsActor; response: null } | { actor: null; response: Response }> {
    const verified = await requireVerifiedEmailApi();
    if (verified.response) {
        return { actor: null, response: verified.response };
    }

    const access = await getAccessContext();
    if (!access.configured) {
        return { actor: null, response: Response.json({ error: 'Contacts are not available yet.' }, { status: 503 }) };
    }
    if (!access.user || !access.role) {
        return { actor: null, response: Response.json({ error: 'Sign in to continue.' }, { status: 401 }) };
    }
    if (!canAccessPath(access.role, '/contacts') || !access.tenant) {
        return { actor: null, response: Response.json({ error: 'You do not have access to contacts.' }, { status: 403 }) };
    }

    return { actor: { userId: access.user.id, tenantId: access.tenant.id }, response: null };
}

export async function requireContactsManageApi(): Promise<
    { actor: ContactsActor & { role: AppRole }; response: null } | { actor: null; response: Response }
> {
    const gate = await requireContactsApi();
    if (gate.response) {
        return { actor: null, response: gate.response };
    }
    const access = await getAccessContext();
    const role = access.role;
    if (!role || !canManageContacts(role)) {
        return { actor: null, response: Response.json({ error: 'You do not have permission to manage contacts.' }, { status: 403 }) };
    }
    return { actor: { ...gate.actor, role }, response: null };
}
