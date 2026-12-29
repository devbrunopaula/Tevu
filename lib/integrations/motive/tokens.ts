import { readMotiveConfig } from '@/lib/integrations/motive/config';
import { exchangeMotiveToken } from '@/lib/integrations/motive/client';
import { getSecretIntegration, updateMotiveTokens } from '@/lib/integrations/store';

const REFRESH_SKEW_MS = 5 * 60 * 1000;

export async function getValidMotiveAccessToken(tenantId: string, fetchImpl: typeof fetch = fetch): Promise<string> {
    const config = readMotiveConfig();
    if (!config) {
        throw new Error('Motive is not configured.');
    }
    const connection = await getSecretIntegration(tenantId, 'motive');
    if (!connection || connection.status !== 'connected' || !connection.accessToken) {
        throw new Error('Motive is not connected.');
    }
    const expiresAt = connection.tokenExpiresAt ? new Date(connection.tokenExpiresAt).getTime() : 0;
    if (expiresAt - Date.now() > REFRESH_SKEW_MS) {
        return connection.accessToken;
    }
    if (!connection.refreshToken) {
        return connection.accessToken;
    }
    const refreshed = await exchangeMotiveToken(
        config,
        { grant_type: 'refresh_token', refresh_token: connection.refreshToken },
        fetchImpl,
    );
    const expiresIn = typeof refreshed.expires_in === 'number' ? refreshed.expires_in : 7200;
    await updateMotiveTokens({
        tenantId,
        accessToken: refreshed.access_token,
        refreshToken: refreshed.refresh_token ?? connection.refreshToken,
        expiresAt: new Date(Date.now() + expiresIn * 1000).toISOString(),
    });
    return refreshed.access_token;
}
