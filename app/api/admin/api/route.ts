import { mutateAdminControl, readAdminControl } from '@/lib/api/control';
import { runApi, userApiStore } from '@/lib/api/v1/runtime';
import { getAccessContext } from '@/lib/auth/session';

export const dynamic = 'force-dynamic';

function actorFrom(access: Awaited<ReturnType<typeof getAccessContext>>) {
    return { role: access.role, userId: access.user?.id ?? null, tenantId: access.tenant?.id ?? null };
}

export function GET() {
    return runApi(async () => {
        const access = await getAccessContext();
        return readAdminControl(userApiStore(), actorFrom(access));
    });
}

export function POST(request: Request) {
    return runApi(async () => {
        const access = await getAccessContext();
        const body = await request.json().catch(() => null);
        return mutateAdminControl(userApiStore(), actorFrom(access), body);
    });
}
