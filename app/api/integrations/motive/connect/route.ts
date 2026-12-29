import { NextResponse } from 'next/server';
import { denyHiddenIntegration, denyManage } from '@/lib/integrations/access';
import { motiveAuthorizeUrl, readMotiveConfig } from '@/lib/integrations/motive/config';
import { createMotiveOAuthState } from '@/lib/integrations/oauth-state';
import { marketplaceActorFromSession } from '@/lib/integrations/session';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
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
    const config = readMotiveConfig();
    if (!config) {
        const url = new URL('/settings/marketplace/motive', request.url);
        url.searchParams.set('tab', 'configuration');
        url.searchParams.set('error', 'not_configured');
        return NextResponse.redirect(url);
    }
    const state = createMotiveOAuthState({ tenantId: session.actor.tenantId, userId: session.actor.userId });
    return NextResponse.redirect(motiveAuthorizeUrl(config, state));
}
