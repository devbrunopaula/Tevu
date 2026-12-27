import { canAccessPath } from '@/lib/auth/access';
import { getAccessContext, requireVerifiedEmailApi } from '@/lib/auth/session';

export type IftaActor = {
    userId: string;
    tenantId: string;
};

export async function requireIftaRouteCompareApi(): Promise<{ actor: IftaActor; response: null } | { actor: null; response: Response }> {
    const verified = await requireVerifiedEmailApi();
    if (verified.response) {
        return { actor: null, response: verified.response };
    }

    const access = await getAccessContext();
    if (!access.configured) {
        return { actor: null, response: Response.json({ error: 'Route comparison is not available yet.' }, { status: 503 }) };
    }
    if (!access.user || !access.role) {
        return { actor: null, response: Response.json({ error: 'Sign in to continue.' }, { status: 401 }) };
    }
    if (!canAccessPath(access.role, '/fuel') || !access.tenant) {
        return { actor: null, response: Response.json({ error: 'You do not have access to route comparison.' }, { status: 403 }) };
    }

    return { actor: { userId: access.user.id, tenantId: access.tenant.id }, response: null };
}