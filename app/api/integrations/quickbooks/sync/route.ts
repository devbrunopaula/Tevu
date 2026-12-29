import { NextResponse } from 'next/server';
import { denyHiddenIntegration, denyManage } from '@/lib/integrations/access';
import { runQuickBooksSync } from '@/lib/integrations/quickbooks/sync';
import { QuickBooksReauthError } from '@/lib/integrations/quickbooks/tokens';
import { marketplaceActorFromSession } from '@/lib/integrations/session';

export const dynamic = 'force-dynamic';

export async function POST() {
    const session = await marketplaceActorFromSession();
    if (!session.ok) {
        return session.response;
    }
    const hidden = denyHiddenIntegration(session.actor, 'quickbooks');
    if (hidden) {
        return NextResponse.json({ error: hidden.error }, { status: hidden.status });
    }
    const manage = denyManage(session.actor);
    if (manage) {
        return NextResponse.json({ error: manage.error }, { status: manage.status });
    }
    try {
        const result = await runQuickBooksSync(session.actor.tenantId);
        return NextResponse.json({ ok: true, ...result });
    } catch (error) {
        if (error instanceof QuickBooksReauthError) {
            return NextResponse.json({ error: 'QuickBooks needs to be reconnected.' }, { status: 409 });
        }
        const message = error instanceof Error ? error.message : 'Could not sync QuickBooks.';
        return NextResponse.json({ error: message }, { status: 500 });
    }
}
