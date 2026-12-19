import { getAccessContext } from '@/lib/auth/session';
import { markNotificationsRead, notificationFailureResponse, readMarkReadInput, type NotificationActor } from '@/lib/notifications/handlers';
import { createNotificationRepository } from '@/lib/notifications/repository';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function actorFrom(access: Awaited<ReturnType<typeof getAccessContext>>): NotificationActor {
    return {
        userId: access.user?.id ?? null,
        role: access.role,
        tenantId: access.tenant?.id ?? null,
    };
}

export async function POST(request: Request) {
    try {
        const access = await getAccessContext();
        if (!access.user || !access.role) {
            return Response.json({ error: 'Authentication required.' }, { status: 401 });
        }
        let body: unknown;
        try {
            body = await request.json();
        } catch {
            return Response.json({ error: 'Request body must be JSON.' }, { status: 400 });
        }
        const repository = createNotificationRepository();
        return await markNotificationsRead(actorFrom(access), readMarkReadInput(body), { billing: repository.billing, notifications: repository });
    } catch (error) {
        return notificationFailureResponse(error);
    }
}
