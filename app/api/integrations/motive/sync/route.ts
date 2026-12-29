import { NextResponse } from 'next/server';
import { denyHiddenIntegration, denyManage } from '@/lib/integrations/access';
import { runMotiveSync } from '@/lib/integrations/motive/sync';
import { MotiveReauthError } from '@/lib/integrations/motive/tokens';
import { marketplaceActorFromSession } from '@/lib/integrations/session';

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
        const result = await runMotiveSync(session.actor.tenantId);
        return NextResponse.json({ ok: true, ...result });
    } catch (error) {
        if (error instanceof MotiveReauthError) {
            return NextResponse.json({ error: 'Motive needs to be reconnected.' }, { status: 409 });
        }
        const message = error instanceof Error ? error.message : 'Could not sync Motive.';
        return NextResponse.json({ error: message }, { status: 500 });
    }
}
