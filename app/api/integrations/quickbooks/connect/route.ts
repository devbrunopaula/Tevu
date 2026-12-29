import { NextResponse } from 'next/server';
import { denyHiddenIntegration, denyManage } from '@/lib/integrations/access';
import { createMotiveOAuthState } from '@/lib/integrations/oauth-state';
import { quickBooksAuthorizeUrl, readQuickBooksConfig } from '@/lib/integrations/quickbooks/config';
import { marketplaceActorFromSession } from '@/lib/integrations/session';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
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
    const config = readQuickBooksConfig();
    if (!config) {
        const url = new URL('/settings/marketplace/quickbooks', request.url);
        url.searchParams.set('tab', 'configuration');
        url.searchParams.set('error', 'not_configured');
        return NextResponse.redirect(url);
    }
    const state = createMotiveOAuthState({ tenantId: session.actor.tenantId, userId: session.actor.userId });
    return NextResponse.redirect(quickBooksAuthorizeUrl(config, state));
}
