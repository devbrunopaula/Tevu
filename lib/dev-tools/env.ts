import type { DevSignInContext } from '@/lib/auth/dev-sign-in';
import { devSignInAliasesEnabled } from '@/lib/auth/dev-sign-in';

export type DevToolsContext = DevSignInContext;

function firstHeader(value: string | null): string | null {
    if (!value) {
        return null;
    }
    return value.split(',')[0]?.trim() ?? null;
}

/** Request host context for dev-only UI and APIs (mirrors login dev detection). */
export function devToolsContextFromHeaders(headerGetter: { get(name: string): string | null }): DevToolsContext {
    return {
        host: firstHeader(headerGetter.get('host')),
        forwardedHost: firstHeader(headerGetter.get('x-forwarded-host')),
        vercelEnv: process.env.VERCEL_ENV ?? null,
    };
}

/**
 * True only on dev/preview deployments and local development — never on tevu.app,
 * www.tevu.app, or VERCEL_ENV=production.
 */
export function isDevToolsEnabled(context: DevToolsContext = {}): boolean {
    if (devSignInAliasesEnabled(context)) {
        return true;
    }
    if (process.env.NODE_ENV === 'development') {
        const vercelEnv = (context.vercelEnv ?? process.env.VERCEL_ENV ?? '').trim().toLowerCase();
        if (vercelEnv === 'production') {
            return false;
        }
        return true;
    }
    return false;
}

export function canUseDevToolsRole(role: string | null | undefined): boolean {
    return role === 'tenant_owner' || role === 'platform_super_admin';
}