import { exchangeQuickBooksToken, QuickBooksApiError } from '@/lib/integrations/quickbooks/client';
import { readQuickBooksConfig } from '@/lib/integrations/quickbooks/config';
import { getSecretIntegration, markQuickBooksNeedsReauth, updateQuickBooksTokens } from '@/lib/integrations/store';

const REFRESH_SKEW_MS = 5 * 60 * 1000;

export class QuickBooksReauthError extends Error {
    constructor() {
        super('QuickBooks needs to be reconnected.');
        this.name = 'QuickBooksReauthError';
    }
}

async function refreshQuickBooksTokens(tenantId: string, refreshToken: string, fetchImpl: typeof fetch): Promise<string> {
    const config = readQuickBooksConfig();
    if (!config) {
        throw new Error('QuickBooks is not configured.');
    }
    try {
        const refreshed = await exchangeQuickBooksToken(config, { grant_type: 'refresh_token', refresh_token: refreshToken }, fetchImpl);
        const expiresIn = typeof refreshed.expires_in === 'number' ? refreshed.expires_in : 3600;
        const nextRefresh = refreshed.refresh_token ?? refreshToken;
        await updateQuickBooksTokens({
            tenantId,
            accessToken: refreshed.access_token,
            refreshToken: nextRefresh,
            expiresAt: new Date(Date.now() + expiresIn * 1000).toISOString(),
        });
        return refreshed.access_token;
    } catch (error) {
        const code = error instanceof QuickBooksApiError ? error.code : '';
        if (code === 'invalid_grant') {
            await markQuickBooksNeedsReauth(tenantId);
            throw new QuickBooksReauthError();
        }
        throw error;
    }
}

export async function refreshQuickBooksAccessTokenForRun(tenantId: string, fetchImpl: typeof fetch = fetch): Promise<string> {
    const connection = await getSecretIntegration(tenantId, 'quickbooks');
    if (!connection || (connection.status !== 'connected' && connection.status !== 'needs_reauth') || !connection.accessToken) {
        throw new Error('QuickBooks is not connected.');
    }
    if (connection.status === 'needs_reauth') {
        throw new QuickBooksReauthError();
    }
    if (!connection.refreshToken) {
        return connection.accessToken;
    }
    return refreshQuickBooksTokens(tenantId, connection.refreshToken, fetchImpl);
}

export async function getValidQuickBooksAccessToken(tenantId: string, fetchImpl: typeof fetch = fetch): Promise<string> {
    const connection = await getSecretIntegration(tenantId, 'quickbooks');
    if (!connection || connection.status !== 'connected' || !connection.accessToken) {
        throw new Error(connection?.status === 'needs_reauth' ? 'QuickBooks needs to be reconnected.' : 'QuickBooks is not connected.');
    }
    const expiresAt = connection.tokenExpiresAt ? new Date(connection.tokenExpiresAt).getTime() : 0;
    if (expiresAt - Date.now() > REFRESH_SKEW_MS) {
        return connection.accessToken;
    }
    if (!connection.refreshToken) {
        return connection.accessToken;
    }
    return refreshQuickBooksTokens(tenantId, connection.refreshToken, fetchImpl);
}
