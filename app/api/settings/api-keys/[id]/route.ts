import { revokeCompanyKey } from '@/lib/api/control';
import { runApi, userApiStore } from '@/lib/api/v1/runtime';
import { getAccessContext } from '@/lib/auth/session';

export const dynamic = 'force-dynamic';

type Context = { params: { id: string } };

export function DELETE(_request: Request, context: Context) {
    return runApi(async () => {
        const access = await getAccessContext();
        return revokeCompanyKey(userApiStore(), { role: access.role, userId: access.user?.id ?? null, tenantId: access.tenant?.id ?? null }, context.params.id);
    });
}
