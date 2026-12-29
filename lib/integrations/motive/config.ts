export const MOTIVE_AUTHORIZE_URL = 'https://gomotive.com/oauth/authorize';
export const MOTIVE_TOKEN_URL = 'https://keeptruckin.com/oauth/token';
export const MOTIVE_API_BASE = 'https://api.gomotive.com';
export const MOTIVE_DEFAULT_SCOPES = [
    'companies.read',
    'vehicles.read',
    'users.read',
    'locations.vehicle_locations_list',
    'locations.vehicle_locations_single',
    'ifta_reports.trips',
    'ifta_reports.summary',
    'fuel_purchases.read',
    'driving_periods.read',
    'hos_logs.available_time',
    'inspection_reports.read',
    'fault_codes.read',
    'hos_logs.hos_violation',
].join(' ');

/** Motive docs are unclear on the multi-scope separator. Space is tried first. */
export const MOTIVE_SCOPE_SEPARATOR = ' ';

export type MotiveConfig = {
    clientId: string;
    clientSecret: string;
    redirectUri: string;
    scopes: string;
    encryptionKey: string;
};

export function readMotiveScopes(raw = process.env.MOTIVE_SCOPES): string[] {
    const value = (raw?.trim() || MOTIVE_DEFAULT_SCOPES).trim();
    return value.split(/[,\s]+/).map((scope) => scope.trim()).filter(Boolean);
}

export function joinMotiveScopes(scopes: readonly string[], separator = MOTIVE_SCOPE_SEPARATOR): string {
    return scopes.join(separator);
}

export function readMotiveConfig(): MotiveConfig | null {
    const clientId = process.env.MOTIVE_CLIENT_ID?.trim() ?? '';
    const clientSecret = process.env.MOTIVE_CLIENT_SECRET?.trim() ?? '';
    const redirectUri = process.env.MOTIVE_REDIRECT_URI?.trim() ?? '';
    const encryptionKey = process.env.INTEGRATIONS_ENCRYPTION_KEY?.trim() ?? '';
    const scopes = joinMotiveScopes(readMotiveScopes());
    if (!clientId || !clientSecret || !redirectUri || !encryptionKey) {
        return null;
    }
    return { clientId, clientSecret, redirectUri, scopes, encryptionKey };
}

export function motiveIsConfigured(): boolean {
    return readMotiveConfig() !== null;
}

export function motiveAuthorizeUrl(config: MotiveConfig, state: string): string {
    const url = new URL(MOTIVE_AUTHORIZE_URL);
    url.searchParams.set('client_id', config.clientId);
    url.searchParams.set('redirect_uri', config.redirectUri);
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('scope', config.scopes);
    url.searchParams.set('state', state);
    return url.toString();
}
