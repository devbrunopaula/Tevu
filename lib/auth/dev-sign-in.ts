/**
 * Development-only sign-in words. The login form translates these to demo
 * emails before Supabase password authentication. Full email addresses pass
 * through unchanged.
 *
 * owner and bco both sign in as the Demo BCO Owner (o@tevu.app). A BCO is
 * somebody that owns the truck and drives for himself. He is a solo
 * owner-operator, the owner of the company and the driver.
 *
 * driver signs in as the company-driver test account (d@tevu.app). A driver
 * is a company driver that works for a BCO or a fleet.
 *
 * admin signs in as the Demo Platform Admin (a@tevu.app).
 *
 * Production keeps email login. tevu.app, www.tevu.app, and any deployment
 * whose Vercel environment is production do not translate these words, so
 * merging this file to production still requires an email address.
 */

export const DEV_SIGN_IN_ALIASES = {
    owner: 'o@tevu.app',
    bco: 'o@tevu.app',
    driver: 'd@tevu.app',
    admin: 'a@tevu.app',
} as const;

export const BCO_SIGN_IN_ROLE = 'A BCO is somebody that owns the truck and drives for himself. He is a solo owner-operator, the owner of the company and the driver.';

export const DRIVER_SIGN_IN_ROLE = 'A driver is a company driver that works for a BCO or a fleet.';

const PRODUCTION_HOSTS = new Set(['tevu.app', 'www.tevu.app']);
const DEVELOPMENT_HOST = 'dev.tevu.app';

export type DevSignInContext = {
    host?: string | null;
    forwardedHost?: string | null;
    vercelEnv?: string | null;
};

function normalizeHost(value: string): string {
    let host = value.trim().toLowerCase();
    if (!host) {
        return '';
    }
    host = host.replace(/^[a-z][a-z0-9+.-]*:\/\//, '');
    host = host.split('/')[0] ?? '';
    if (host.startsWith('[')) {
        const end = host.indexOf(']');
        return end === -1 ? host : host.slice(0, end + 1);
    }
    const colon = host.lastIndexOf(':');
    if (colon > -1 && /^\d+$/.test(host.slice(colon + 1))) {
        host = host.slice(0, colon);
    }
    if (host.endsWith('.')) {
        host = host.slice(0, -1);
    }
    return host;
}

function firstHost(value: string | null | undefined): string {
    if (!value) {
        return '';
    }
    return normalizeHost(value.split(',')[0] ?? '');
}

function isProductionHost(host: string): boolean {
    return PRODUCTION_HOSTS.has(host);
}

export function devSignInAliasesEnabled(context: DevSignInContext = {}): boolean {
    const requested = firstHost(context.forwardedHost) || firstHost(context.host);
    const direct = firstHost(context.host);
    if (isProductionHost(requested) || isProductionHost(direct)) {
        return false;
    }

    const env = (context.vercelEnv ?? '').trim().toLowerCase();
    if (env === 'production') {
        return false;
    }
    if (requested === DEVELOPMENT_HOST || direct === DEVELOPMENT_HOST) {
        return true;
    }
    return env === 'preview' || env === 'development';
}

export function resolveDevSignInEmail(value: string, context: DevSignInContext = {}): string {
    const trimmed = value.trim();
    if (!devSignInAliasesEnabled(context)) {
        return trimmed;
    }
    const alias = DEV_SIGN_IN_ALIASES[trimmed.toLowerCase() as keyof typeof DEV_SIGN_IN_ALIASES];
    return alias ?? trimmed;
}
