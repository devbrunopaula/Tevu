import { canAccessPath, type AccountSummary, type AppRole } from '@/lib/auth/access';
import { getAccessContext } from '@/lib/auth/session';

export type CommunicationAccess = {
    userId: string;
    email: string;
    tenantId: string;
    role: AppRole;
    account: AccountSummary;
};

export async function requireCommunicationAccess(path: '/apps/mailbox' | '/apps/chat'): Promise<{ ok: true; access: CommunicationAccess } | { ok: false; error: string }> {
    const context = await getAccessContext();
    if (!context.configured || !context.user || !context.account) {
        return { ok: false, error: 'Sign in to continue.' };
    }
    if (!context.tenant) {
        return { ok: false, error: 'Messages stay inside a carrier tenant. This account does not have one.' };
    }
    if (!canAccessPath(context.account.role, path)) {
        return { ok: false, error: 'This account cannot open that page.' };
    }
    return {
        ok: true,
        access: {
            userId: context.user.id,
            email: context.user.email,
            tenantId: context.tenant.id,
            role: context.account.role,
            account: context.account,
        },
    };
}
