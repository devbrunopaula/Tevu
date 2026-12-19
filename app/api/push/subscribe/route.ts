import { getAccessContext } from '@/lib/auth/session';
import { parsePushEndpoint, parsePushSubscriptionBody, userAgentFrom } from '@/lib/push/subscription';
import { createClient } from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function actor(): Promise<{ userId: string; tenantId: string } | Response> {
    const access = await getAccessContext();
    if (!access.user) {
        return Response.json({ error: 'Authentication required.' }, { status: 401 });
    }
    if (!access.tenant) {
        return Response.json({ error: 'Push subscriptions stay inside a carrier tenant.' }, { status: 403 });
    }
    return { userId: access.user.id, tenantId: access.tenant.id };
}

async function readJson(request: Request): Promise<unknown> {
    try {
        return await request.json();
    } catch {
        return null;
    }
}

export async function POST(request: Request) {
    try {
        const who = await actor();
        if (who instanceof Response) {
            return who;
        }
        const subscription = parsePushSubscriptionBody(await readJson(request));
        if (!subscription) {
            return Response.json({ error: 'Send a push subscription with an endpoint and keys.' }, { status: 400 });
        }
        const supabase = createClient();
        const saved = await supabase.from('push_subscriptions').upsert(
            {
                tenant_id: who.tenantId,
                user_id: who.userId,
                endpoint: subscription.endpoint,
                p256dh: subscription.p256dh,
                auth: subscription.auth,
                user_agent: userAgentFrom(request.headers.get('user-agent')),
            },
            { onConflict: 'user_id,endpoint' },
        );
        if (saved.error) {
            return Response.json({ error: 'Could not save this device.' }, { status: 400 });
        }
        return Response.json({ ok: true });
    } catch {
        return Response.json({ error: 'Could not save this device.' }, { status: 500 });
    }
}

export async function DELETE(request: Request) {
    try {
        const who = await actor();
        if (who instanceof Response) {
            return who;
        }
        const endpoint = parsePushEndpoint(await readJson(request));
        if (!endpoint) {
            return Response.json({ error: 'Send the push endpoint to remove.' }, { status: 400 });
        }
        const supabase = createClient();
        const removed = await supabase.from('push_subscriptions').delete().eq('tenant_id', who.tenantId).eq('user_id', who.userId).eq('endpoint', endpoint);
        if (removed.error) {
            return Response.json({ error: 'Could not remove this device.' }, { status: 400 });
        }
        return Response.json({ ok: true });
    } catch {
        return Response.json({ error: 'Could not remove this device.' }, { status: 500 });
    }
}
