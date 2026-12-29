import { NextResponse } from 'next/server';
import { denyHiddenIntegration, denyManage } from '@/lib/integrations/access';
import { revokeQuickBooksToken } from '@/lib/integrations/quickbooks/client';
import { readQuickBooksConfig } from '@/lib/integrations/quickbooks/config';
import { marketplaceActorFromSession } from '@/lib/integrations/session';
import { disconnectQuickBooks, getSecretIntegration } from '@/lib/integrations/store';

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
        const secret = await getSecretIntegration(session.actor.tenantId, 'quickbooks');
        const config = readQuickBooksConfig();
        if (config && secret?.refreshToken) {
            await revokeQuickBooksToken(config, secret.refreshToken);
        }
        await disconnectQuickBooks(session.actor.tenantId);
        return NextResponse.json({ ok: true });
    } catch {
        return NextResponse.json({ error: 'Could not disconnect QuickBooks.' }, { status: 500 });
    }
}
