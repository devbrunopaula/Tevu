import { createCompanyKey } from '@/lib/api/control';
import { runApi, userApiStore } from '@/lib/api/v1/runtime';
import { getAccessContext } from '@/lib/auth/session';

export const dynamic = 'force-dynamic';

export function POST(request: Request) {
    return runApi(async () => {
        const access = await getAccessContext();
        const body = await request.json().catch(() => null);
        return createCompanyKey(
            userApiStore(),
            { role: access.role, userId: access.user?.id ?? null, tenantId: access.tenant?.id ?? null },
            body,
        );
    });
}
