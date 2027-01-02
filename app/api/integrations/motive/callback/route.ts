import { NextResponse } from 'next/server';
import { denyHiddenIntegration, denyManage } from '@/lib/integrations/access';
import { exchangeMotiveToken } from '@/lib/integrations/motive/client';
import { readMotiveConfig, readMotiveScopes } from '@/lib/integrations/motive/config';
import { fetchMotiveCompany } from '@/lib/integrations/motive/sync';
import { verifyMotiveOAuthState } from '@/lib/integrations/oauth-state';
import { marketplaceActorFromSession } from '@/lib/integrations/session';
import { recordTenantActivity } from '@/lib/activity/tenant';
import { upsertMotiveConnection } from '@/lib/integrations/store';

export const dynamic = 'force-dynamic';

function detailRedirect(request: Request, query: Record<string, string>) {
    const url = new URL('/settings/marketplace/motive', request.url);
    url.searchParams.set('tab', 'configuration');
    for (const [key, value] of Object.entries(query)) {
        url.searchParams.set(key, value);
    }
    return NextResponse.redirect(url);
}

export async function GET(request: Request) {
    const session = await marketplaceActorFromSession();
    if (!session.ok) {
        return NextResponse.redirect(new URL('/auth/login?next=/settings/marketplace/motive', request.url));
    }
    const hidden = denyHiddenIntegration(session.actor, 'motive');
    if (hidden) {
        return NextResponse.json({ error: hidden.error }, { status: hidden.status });
    }
    const manage = denyManage(session.actor);
    if (manage) {
        return NextResponse.json({ error: manage.error }, { status: manage.status });
    }

    const url = new URL(request.url);
    const error = url.searchParams.get('error');
    if (error) {
        return detailRedirect(request, { error: error === 'invalid_scope' ? 'invalid_scope' : 'oauth_denied' });
    }
    const code = url.searchParams.get('code');
    const state = url.searchParams.get('state');
    const verified = verifyMotiveOAuthState(state, { tenantId: session.actor.tenantId, userId: session.actor.userId });
    if (!code || !verified) {
        return detailRedirect(request, { error: 'invalid_state' });
    }
    const config = readMotiveConfig();
    if (!config) {
        return detailRedirect(request, { error: 'not_configured' });
    }

    try {
        const token = await exchangeMotiveToken(config, { grant_type: 'authorization_code', code });
        const expiresIn = typeof token.expires_in === 'number' ? token.expires_in : 7200;
        const company = await fetchMotiveCompany(token.access_token);
        const scopes = token.scope ? token.scope.split(/[,\s]+/).filter(Boolean) : readMotiveScopes();
        await upsertMotiveConnection({
            tenantId: session.actor.tenantId,
            userId: session.actor.userId,
            accessToken: token.access_token,
            refreshToken: token.refresh_token ?? null,
            expiresAt: new Date(Date.now() + expiresIn * 1000).toISOString(),
            scopes,
            companyId: company.id,
            companyName: company.name,
        });
        await recordTenantActivity({
            tenantId: session.actor.tenantId,
            area: 'integrations',
            action: 'integration.connected',
            summary: 'Connected Motive',
            entityType: 'integration',
            target: 'Motive',
            after: { integration: 'motive', company: company.name },
        });
        return detailRedirect(request, { connected: '1' });
    } catch (caught) {
        const codeName = caught && typeof caught === 'object' && 'code' in caught ? String((caught as { code: string }).code) : 'oauth_failed';
        if (codeName === 'invalid_scope') {
            console.error('Motive OAuth callback failed with invalid_scope.');
        }
        return detailRedirect(request, { error: codeName === 'invalid_scope' ? 'invalid_scope' : 'oauth_failed' });
    }
}
