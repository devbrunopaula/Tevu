import { getAccessContext } from '@/lib/auth/session';
import { getNotifications, notificationFailureResponse, type NotificationActor } from '@/lib/notifications/handlers';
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

export async function GET() {
    try {
        const access = await getAccessContext();
        if (!access.user || !access.role) {
            return Response.json({ error: 'Authentication required.' }, { status: 401 });
        }
        const repository = createNotificationRepository();
        return await getNotifications(actorFrom(access), { billing: repository.billing, notifications: repository }, Date.now());
    } catch (error) {
        return notificationFailureResponse(error);
    }
}
