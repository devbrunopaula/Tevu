import { NextResponse } from 'next/server';
import { denyHiddenIntegration, denyManage } from '@/lib/integrations/access';
import { verifyMotiveOAuthState } from '@/lib/integrations/oauth-state';
import { exchangeQuickBooksToken } from '@/lib/integrations/quickbooks/client';
import { readQuickBooksConfig, readQuickBooksScopes } from '@/lib/integrations/quickbooks/config';
import { fetchQuickBooksCompany } from '@/lib/integrations/quickbooks/sync';
import { DEFAULT_QUICKBOOKS_SYNC_SETTINGS } from '@/lib/integrations/quickbooks/settings';
import { recordTenantActivity } from '@/lib/activity/tenant';
import { marketplaceActorFromSession } from '@/lib/integrations/session';
import { upsertQuickBooksConnection } from '@/lib/integrations/store';

export const dynamic = 'force-dynamic';

function detailRedirect(request: Request, query: Record<string, string>) {
    const url = new URL('/settings/marketplace/quickbooks', request.url);
    url.searchParams.set('tab', 'configuration');
    for (const [key, value] of Object.entries(query)) {
        url.searchParams.set(key, value);
    }
    return NextResponse.redirect(url);
}

export async function GET(request: Request) {
    const session = await marketplaceActorFromSession();
    if (!session.ok) {
        return NextResponse.redirect(new URL('/auth/login?next=/settings/marketplace/quickbooks', request.url));
    }
    const hidden = denyHiddenIntegration(session.actor, 'quickbooks');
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
        return detailRedirect(request, { error: 'oauth_denied' });
    }
    const code = url.searchParams.get('code');
    const realmId = url.searchParams.get('realmId');
    const state = url.searchParams.get('state');
    const verified = verifyMotiveOAuthState(state, { tenantId: session.actor.tenantId, userId: session.actor.userId });
    if (!code || !realmId || !verified) {
        return detailRedirect(request, { error: 'invalid_state' });
    }
    const config = readQuickBooksConfig();
    if (!config) {
        return detailRedirect(request, { error: 'not_configured' });
    }

    try {
        const token = await exchangeQuickBooksToken(config, { grant_type: 'authorization_code', code });
        const expiresIn = typeof token.expires_in === 'number' ? token.expires_in : 3600;
        const company = await fetchQuickBooksCompany(config, token.access_token, realmId);
        await upsertQuickBooksConnection({
            tenantId: session.actor.tenantId,
            userId: session.actor.userId,
            accessToken: token.access_token,
            refreshToken: token.refresh_token ?? null,
            expiresAt: new Date(Date.now() + expiresIn * 1000).toISOString(),
            scopes: readQuickBooksScopes().split(/[,\s]+/).filter(Boolean),
            companyId: realmId,
            companyName: company.name,
            syncSettings: {
                ...DEFAULT_QUICKBOOKS_SYNC_SETTINGS,
                companyPlan: company.plan,
                classTracking: company.classTracking,
            },
        });
        await recordTenantActivity({
            tenantId: session.actor.tenantId,
            area: 'integrations',
            action: 'integration.connected',
            summary: 'Connected QuickBooks',
            entityType: 'integration',
            target: 'QuickBooks',
            after: { integration: 'quickbooks', company: company.name },
        });
        return detailRedirect(request, { connected: '1' });
    } catch {
        return detailRedirect(request, { error: 'oauth_failed' });
    }
}
