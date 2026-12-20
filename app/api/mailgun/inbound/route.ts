import { postInbound } from '@/lib/mailgun/handlers';
import { createInboundMailgunStore } from '@/lib/mailgun/store';
import { createNotificationWriter } from '@/lib/notifications/repository';
import { createServiceRoleClient } from '@/lib/supabase/service-role';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
    return postInbound(request, {
        getStore: () => createInboundMailgunStore(createServiceRoleClient()),
        getServiceClient: () => createServiceRoleClient(),
        getNotifications: () => createNotificationWriter(),
    });
}