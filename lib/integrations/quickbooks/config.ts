export const QUICKBOOKS_AUTHORIZE_URL = 'https://appcenter.intuit.com/connect/oauth2';
export const QUICKBOOKS_TOKEN_URL = 'https://oauth.platform.intuit.com/oauth2/v1/tokens/bearer';
export const QUICKBOOKS_REVOKE_URL = 'https://developer.api.intuit.com/v2/oauth2/tokens/revoke';
export const QUICKBOOKS_DEFAULT_SCOPES = 'com.intuit.quickbooks.accounting';
export const QUICKBOOKS_MINOR_VERSION = '75';
export const QUICKBOOKS_SANDBOX_BASE = 'https://sandbox-quickbooks.api.intuit.com';
export const QUICKBOOKS_PRODUCTION_BASE = 'https://quickbooks.api.intuit.com';

export type QuickBooksEnvironment = 'sandbox' | 'production';

export type QuickBooksConfig = {
    clientId: string;
    clientSecret: string;
    redirectUri: string;
    scopes: string;
    encryptionKey: string;
    environment: QuickBooksEnvironment;
    apiBase: string;
};

export function readQuickBooksEnvironment(raw = process.env.QUICKBOOKS_ENVIRONMENT): QuickBooksEnvironment {
    return raw?.trim().toLowerCase() === 'production' ? 'production' : 'sandbox';
}

export function quickBooksApiBase(environment = readQuickBooksEnvironment()): string {
    return environment === 'production' ? QUICKBOOKS_PRODUCTION_BASE : QUICKBOOKS_SANDBOX_BASE;
}

export function readQuickBooksScopes(raw = process.env.QUICKBOOKS_SCOPES): string {
    return (raw?.trim() || QUICKBOOKS_DEFAULT_SCOPES).trim();
}

export function readQuickBooksConfig(): QuickBooksConfig | null {
    const clientId = process.env.QUICKBOOKS_CLIENT_ID?.trim() ?? '';
    const clientSecret = process.env.QUICKBOOKS_CLIENT_SECRET?.trim() ?? '';
    const redirectUri = process.env.QUICKBOOKS_REDIRECT_URI?.trim() ?? '';
    const encryptionKey = process.env.INTEGRATIONS_ENCRYPTION_KEY?.trim() ?? '';
    const scopes = readQuickBooksScopes();
    const environment = readQuickBooksEnvironment();
    if (!clientId || !clientSecret || !redirectUri || !encryptionKey) {
        return null;
    }
    return {
        clientId,
        clientSecret,
        redirectUri,
        scopes,
        encryptionKey,
        environment,
        apiBase: quickBooksApiBase(environment),
    };
}

export function quickBooksIsConfigured(): boolean {
    return readQuickBooksConfig() !== null;
}

export function quickBooksAuthorizeUrl(config: QuickBooksConfig, state: string): string {
    const url = new URL(QUICKBOOKS_AUTHORIZE_URL);
    url.searchParams.set('client_id', config.clientId);
    url.searchParams.set('redirect_uri', config.redirectUri);
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('scope', config.scopes);
    url.searchParams.set('state', state);
    return url.toString();
}
