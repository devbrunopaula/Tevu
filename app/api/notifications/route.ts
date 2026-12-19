import { getAccessContext } from '@/lib/auth/session';
import { getNotifications, notificationFailureResponse, type NotificationActor } from '@/lib/notifications/handlers';
import { isNotificationsPayload } from '@/lib/notifications/presentation';
import { withNotificationSubscriber } from '@/lib/notifications/realtime';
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
        const response = await getNotifications(actorFrom(access), { billing: repository.billing, notifications: repository }, Date.now());
        const body: unknown = await response.json();
        if (!response.ok || !isNotificationsPayload(body)) {
            return Response.json(body, { status: response.status });
        }
        return Response.json(
            withNotificationSubscriber(body, {
                userId: access.user.id,
                tenantId: access.tenant?.id ?? null,
            }),
            { status: response.status },
        );
    } catch (error) {
        return notificationFailureResponse(error);
    }
}
