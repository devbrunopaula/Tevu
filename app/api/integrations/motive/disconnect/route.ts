import { NextResponse } from 'next/server';
import { denyHiddenIntegration, denyManage } from '@/lib/integrations/access';
import { marketplaceActorFromSession } from '@/lib/integrations/session';
import { disconnectMotive } from '@/lib/integrations/store';

export const dynamic = 'force-dynamic';

export async function POST() {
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
    try {
        await disconnectMotive(session.actor.tenantId);
        return NextResponse.json({ ok: true });
    } catch {
        return NextResponse.json({ error: 'Could not disconnect Motive.' }, { status: 500 });
    }
}
