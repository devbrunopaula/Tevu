import { NextResponse } from 'next/server';
import { denyHiddenIntegration, denyManage } from '@/lib/integrations/access';
import { marketplaceActorFromSession } from '@/lib/integrations/session';
import { getPublicIntegration, saveMotiveSyncSettings } from '@/lib/integrations/store';
import { parseMotiveSyncSettings } from '@/lib/integrations/sync-settings';

export const dynamic = 'force-dynamic';

export async function GET() {
    const session = await marketplaceActorFromSession();
    if (!session.ok) {
        return session.response;
    }
    const hidden = denyHiddenIntegration(session.actor, 'motive');
    if (hidden) {
        return NextResponse.json({ error: hidden.error }, { status: hidden.status });
    }
    const connection = await getPublicIntegration(session.actor.tenantId, 'motive');
    return NextResponse.json({ connection });
}

export async function PATCH(request: Request) {
    const session = await marketplaceActorFromSession();
    if (!session.ok) {
        return session.response;
    }
    const hidden = denyHiddenIntegration(session.actor, 'motive');
    if (hidden) {
        return NextResponse.json({ error: hidden.error }, { status: hidden.status });
    }
    const manage = denyManage(session.actor);
    if (manage) {
        return NextResponse.json({ error: manage.error }, { status: manage.status });
    }
    let body: unknown;
    try {
        body = await request.json();
    } catch {
        return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
    }
    const settings = parseMotiveSyncSettings(body);
    const saved = await saveMotiveSyncSettings(session.actor.tenantId, settings);
    if (!saved) {
        return NextResponse.json({ error: 'Connect Motive before saving sync settings.' }, { status: 409 });
    }
    return NextResponse.json({ ok: true, connection: saved });
}
