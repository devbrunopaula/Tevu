import { readMotiveConfig } from '@/lib/integrations/motive/config';
import { exchangeMotiveToken, MotiveApiError } from '@/lib/integrations/motive/client';
import { getSecretIntegration, markMotiveNeedsReauth, updateMotiveTokens } from '@/lib/integrations/store';

const REFRESH_SKEW_MS = 5 * 60 * 1000;

export class MotiveReauthError extends Error {
    constructor() {
        super('Motive needs to be reconnected.');
        this.name = 'MotiveReauthError';
    }
}

async function refreshMotiveTokens(tenantId: string, refreshToken: string, fetchImpl: typeof fetch): Promise<string> {
    const config = readMotiveConfig();
    if (!config) {
        throw new Error('Motive is not configured.');
    }
    try {
        const refreshed = await exchangeMotiveToken(config, { grant_type: 'refresh_token', refresh_token: refreshToken }, fetchImpl);
        const expiresIn = typeof refreshed.expires_in === 'number' ? refreshed.expires_in : 7200;
        await updateMotiveTokens({
            tenantId,
            accessToken: refreshed.access_token,
            refreshToken: refreshed.refresh_token ?? refreshToken,
            expiresAt: new Date(Date.now() + expiresIn * 1000).toISOString(),
        });
        return refreshed.access_token;
    } catch (error) {
        await markMotiveNeedsReauth(tenantId);
        if (error instanceof MotiveApiError || error instanceof Error) {
            throw new MotiveReauthError();
        }
        throw error;
    }
}

/** Refresh the Motive token before a sync run. A failed refresh marks the connection needs_reauth. */
export async function refreshMotiveAccessTokenForRun(tenantId: string, fetchImpl: typeof fetch = fetch): Promise<string> {
    const connection = await getSecretIntegration(tenantId, 'motive');
    if (!connection || (connection.status !== 'connected' && connection.status !== 'needs_reauth') || !connection.accessToken) {
        throw new Error('Motive is not connected.');
    }
    if (connection.status === 'needs_reauth') {
        throw new MotiveReauthError();
    }
    if (!connection.refreshToken) {
        return connection.accessToken;
    }
    return refreshMotiveTokens(tenantId, connection.refreshToken, fetchImpl);
}

export async function getValidMotiveAccessToken(tenantId: string, fetchImpl: typeof fetch = fetch): Promise<string> {
    const config = readMotiveConfig();
    if (!config) {
        throw new Error('Motive is not configured.');
    }
    const connection = await getSecretIntegration(tenantId, 'motive');
    if (!connection || connection.status !== 'connected' || !connection.accessToken) {
        throw new Error(connection?.status === 'needs_reauth' ? 'Motive needs to be reconnected.' : 'Motive is not connected.');
    }
    const expiresAt = connection.tokenExpiresAt ? new Date(connection.tokenExpiresAt).getTime() : 0;
    if (expiresAt - Date.now() > REFRESH_SKEW_MS) {
        return connection.accessToken;
    }
    if (!connection.refreshToken) {
        return connection.accessToken;
    }
    return refreshMotiveTokens(tenantId, connection.refreshToken, fetchImpl);
}
