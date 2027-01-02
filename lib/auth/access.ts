/**
 * Pure route and role rules for Dashve.
 * No Next.js or Supabase imports, so tests and middleware can share them.
 */

import { confirmEmailRedirect, isConfirmEmailPath, isEmailVerificationGatedPath } from '@/lib/auth/verified-email';

export const APP_ROLES = ['platform_super_admin', 'tenant_owner', 'dispatcher', 'driver', 'unassigned'] as const;

export type AppRole = (typeof APP_ROLES)[number];

export const TENANT_ROLES = ['tenant_owner', 'dispatcher', 'driver'] as const;

export type TenantRole = (typeof TENANT_ROLES)[number];

export type AccountSummary = {
    name: string;
    email: string;
    role: AppRole;
    roleLabel: string;
    avatarUrl: string | null;
};

export type MembershipRecord = {
    tenantId: string;
    role: string;
    status: string;
};

export type AccessDecision = { allow: true } | { allow: false; redirectTo: string };

// Stripe signs POST /api/stripe/webhook itself. The route checks that signature.
// Billing APIs stay authenticated. Hosted Checkout and the Customer Portal are retired.
// The service worker and web manifest must load before sign-in so a home-screen
// install can register them.
const PUBLIC_PATHS = [
    '/home',
    '/robots.txt',
    '/sitemap.xml',
    '/auth/login',
    '/auth/boxed-signin',
    '/auth/signup',
    '/auth/signup/confirm-email',
    '/api/onboarding/slug',
    '/api/setup/reminders/unsubscribe',
    '/auth/forgot-password',
    '/auth/reset-password',
    '/auth/callback',
    '/setup',
    '/office',
    '/api/stripe/webhook',
    '/api/webhooks/stripe',
    // Motive signs webhook bodies; the route verifies X-KT-Webhook-Signature.
    '/api/integrations/motive/webhook',
    // Intuit signs webhook bodies; the route verifies intuit-signature when a verifier token is set.
    '/api/integrations/quickbooks/webhook',
    '/api/mailgun/inbound',
    // POST /api/fuel/ocr authenticates Bearer JWT and cookies in the route handler.
    '/api/fuel/ocr',
    // POST /api/documents/scan authenticates Bearer JWT and cookies in the route handler.
    '/api/documents/scan',
    '/api/v1',
    '/docs',
    '/api/auth/passkey/authenticate',
    '/api/auth/session',
    // Cron routes authorize with CRON_SECRET inside the handler.
    '/api/cron',
    '/sw.js',
    '/manifest.webmanifest',
    '/splash',
] as const;

const UNGATED_ASSET_PATHS = ['/sw.js', '/manifest.webmanifest', '/splash'] as const;

/** Files the home-screen install must fetch with no session and no redirect. */
export function isUngatedAssetPath(pathname: string): boolean {
    const path = normalizePath(pathname);
    return UNGATED_ASSET_PATHS.some((entry) => path === entry || path.startsWith(`${entry}/`));
}

const AUTH_ENTRY_PATHS = ['/auth/login', '/auth/boxed-signin', '/auth/signup', '/auth/forgot-password'] as const;

type RouteRule = {
    path: string;
    roles: readonly AppRole[];
};

/**
 * Longer paths are matched first. `/` is exact so it does not swallow every URL.
 * Unknown paths are not listed: signed-in tenant roles may hit them (Next renders 404),
 * and unassigned users are sent to onboarding.
 */
const ROUTE_RULES: readonly RouteRule[] = [
    { path: '/api/admin', roles: ['platform_super_admin'] },
    { path: '/api/settings/api-keys', roles: ['platform_super_admin', 'tenant_owner'] },
    { path: '/api/dev-tools', roles: ['platform_super_admin', 'tenant_owner'] },
    { path: '/settings/dev-tools', roles: ['platform_super_admin', 'tenant_owner'] },
    { path: '/api/onboarding/workspace', roles: ['unassigned'] },
    { path: '/api/onboarding/draft', roles: ['unassigned'] },
    { path: '/api/onboarding/complete', roles: ['unassigned'] },
    { path: '/api/setup/checklist', roles: ['platform_super_admin', 'tenant_owner'] },
    { path: '/api/onboarding/truck-setup', roles: ['tenant_owner'] },
    { path: '/api/onboarding/launch', roles: ['unassigned', 'tenant_owner'] },
    { path: '/admin', roles: ['platform_super_admin'] },
    { path: '/bco-driver-test', roles: ['tenant_owner', 'driver'] },
    { path: '/onboarding/launch', roles: ['unassigned'] },
    { path: '/onboarding/setup', roles: ['unassigned'] },
    { path: '/onboarding', roles: ['unassigned'] },
    { path: '/settlements', roles: ['platform_super_admin', 'tenant_owner', 'dispatcher', 'driver'] },
    { path: '/reports', roles: ['platform_super_admin', 'tenant_owner', 'dispatcher'] },
    { path: '/api/reports', roles: ['platform_super_admin', 'tenant_owner', 'dispatcher'] },
    { path: '/settings/security', roles: ['platform_super_admin', 'tenant_owner', 'dispatcher', 'driver'] },
    { path: '/settings/account', roles: ['platform_super_admin', 'tenant_owner', 'dispatcher', 'driver'] },
    { path: '/settings/marketplace', roles: ['platform_super_admin', 'tenant_owner', 'dispatcher'] },
    { path: '/api/integrations', roles: ['platform_super_admin', 'tenant_owner', 'dispatcher'] },
    { path: '/settings', roles: ['platform_super_admin', 'tenant_owner', 'dispatcher'] },
    { path: '/equipment', roles: ['platform_super_admin', 'tenant_owner', 'dispatcher', 'driver'] },
    { path: '/maintenance', roles: ['platform_super_admin', 'tenant_owner', 'dispatcher', 'driver'] },
    { path: '/fuel', roles: ['platform_super_admin', 'tenant_owner', 'dispatcher', 'driver'] },
    { path: '/ifta', roles: ['platform_super_admin', 'tenant_owner', 'dispatcher', 'driver'] },
    { path: '/api/ifta', roles: ['platform_super_admin', 'tenant_owner', 'dispatcher', 'driver'] },
    { path: '/api/contacts', roles: ['platform_super_admin', 'tenant_owner', 'dispatcher', 'driver'] },
    { path: '/contacts', roles: ['platform_super_admin', 'tenant_owner', 'dispatcher', 'driver'] },
    { path: '/loads', roles: ['platform_super_admin', 'tenant_owner', 'dispatcher', 'driver'] },
    { path: '/profit-map', roles: ['platform_super_admin', 'tenant_owner', 'dispatcher', 'driver'] },
    { path: '/freight-intel', roles: ['platform_super_admin', 'tenant_owner', 'dispatcher', 'driver'] },
    { path: '/api/freight-intel', roles: ['platform_super_admin', 'tenant_owner', 'dispatcher', 'driver'] },
    { path: '/analytics', roles: ['platform_super_admin', 'tenant_owner', 'dispatcher', 'driver'] },
    { path: '/users/user-account-settings', roles: ['platform_super_admin', 'tenant_owner', 'dispatcher', 'driver'] },
    { path: '/users/profile', roles: ['platform_super_admin', 'tenant_owner', 'dispatcher', 'driver'] },
    { path: '/apps/mailbox', roles: ['platform_super_admin', 'tenant_owner', 'dispatcher', 'driver'] },
    { path: '/apps/chat', roles: ['platform_super_admin', 'tenant_owner', 'dispatcher', 'driver'] },
    { path: '/', roles: ['platform_super_admin', 'tenant_owner', 'dispatcher', 'driver'] },
];

export const NAV_HREFS = ['/', '/loads', '/fuel', '/equipment', '/settlements', '/reports', '/settings', '/bco-driver-test', '/admin', '/onboarding'] as const;

const ROLE_RANK: Record<TenantRole, number> = {
    tenant_owner: 3,
    dispatcher: 2,
    driver: 1,
};

const SAFE_NEXT_BASE = 'http://dashve.local';

export function isTenantRole(value: string): value is TenantRole {
    return (TENANT_ROLES as readonly string[]).includes(value);
}

export function roleLabel(role: AppRole): string {
    switch (role) {
        case 'platform_super_admin':
            return 'Platform Super Admin';
        case 'tenant_owner':
            return 'Account Owner';
        case 'dispatcher':
            return 'Dispatcher';
        case 'driver':
            return 'Driver';
        case 'unassigned':
            return 'Unassigned';
        default: {
            const exhaustive: never = role;
            return exhaustive;
        }
    }
}

/**
 * `/analytics` still opens the same dashboard, so that address highlights Dashboard.
 */
export function activeNavHref(pathname: string): string {
    const path = normalizePath(pathname);
    if (path === '/analytics') {
        return '/';
    }
    return path;
}

export function homeForRole(role: AppRole): string {
    if (role === 'platform_super_admin') {
        return '/admin';
    }
    if (role === 'unassigned') {
        return '/onboarding';
    }
    return '/';
}

/**
 * After sign-in, an explicit next path wins. A missing next path, or the generic
 * home, uses the role home so a platform admin does not stop on `/`.
 */
export function signInDestination(nextPath: string | null | undefined, role: AppRole): string {
    const requested = safeNextPath(nextPath);
    const genericHome = nextPath == null || nextPath.trim() === '' || requested === '/';
    if (genericHome) {
        return homeForRole(role);
    }
    return requested;
}

export function normalizePath(pathname: string): string {
    const withoutHash = pathname.split('#')[0] ?? '/';
    const withoutQuery = withoutHash.split('?')[0] ?? '/';
    if (!withoutQuery || withoutQuery === '/') {
        return '/';
    }
    const trimmed = withoutQuery.replace(/\/+$/, '');
    return trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
}

export function isPublicPath(pathname: string): boolean {
    const path = normalizePath(pathname);
    return PUBLIC_PATHS.some((entry) => path === entry || path.startsWith(`${entry}/`));
}

export function isAuthEntryPath(pathname: string): boolean {
    const path = normalizePath(pathname);
    return (AUTH_ENTRY_PATHS as readonly string[]).includes(path) || AUTH_ENTRY_PATHS.some((entry) => path.startsWith(`${entry}/`));
}

export function safeNextPath(input: string | null | undefined, fallback = '/'): string {
    if (input == null) {
        return fallback;
    }
    const trimmed = input.trim();
    if (!trimmed || trimmed.includes('\\') || trimmed.includes('\0')) {
        return fallback;
    }

    let decoded = trimmed;
    try {
        decoded = decodeURIComponent(trimmed);
    } catch {
        return fallback;
    }

    if (!decoded.startsWith('/') || decoded.startsWith('//') || decoded.startsWith('/\\') || decoded.includes('\\') || decoded.includes('://') || /[\u0000-\u001F\u007F]/.test(decoded)) {
        return fallback;
    }

    let url: URL;
    try {
        url = new URL(decoded, SAFE_NEXT_BASE);
    } catch {
        return fallback;
    }

    if (url.origin !== SAFE_NEXT_BASE || !url.pathname.startsWith('/') || url.pathname.startsWith('//')) {
        return fallback;
    }

    return `${url.pathname}${url.search}${url.hash}`;
}

export function loginRedirect(pathname: string): string {
    const next = safeNextPath(pathname);
    return `/auth/login?next=${encodeURIComponent(next)}`;
}

export function resolveRoleTier(input: { isPlatformSuperAdmin: boolean; activeRoles: readonly string[] }): AppRole {
    if (input.isPlatformSuperAdmin) {
        return 'platform_super_admin';
    }

    let best: TenantRole | null = null;
    for (const role of input.activeRoles) {
        if (!isTenantRole(role)) {
            continue;
        }
        if (!best || ROLE_RANK[role] > ROLE_RANK[best]) {
            best = role;
        }
    }

    return best ?? 'unassigned';
}

export function pickActiveMembership(memberships: readonly MembershipRecord[]): (MembershipRecord & { role: TenantRole }) | null {
    const active = memberships.filter((row): row is MembershipRecord & { role: TenantRole } => row.status === 'active' && isTenantRole(row.role));
    active.sort((left, right) => ROLE_RANK[right.role] - ROLE_RANK[left.role] || left.tenantId.localeCompare(right.tenantId));
    return active[0] ?? null;
}

export function matchRoute(pathname: string): RouteRule | undefined {
    const path = normalizePath(pathname);
    const ranked = [...ROUTE_RULES].sort((left, right) => right.path.length - left.path.length);
    return ranked.find((route) => {
        if (route.path === '/') {
            return path === '/';
        }
        return path === route.path || path.startsWith(`${route.path}/`);
    });
}

export function canAccessPath(role: AppRole, pathname: string): boolean {
    const path = normalizePath(pathname);
    const rule = matchRoute(path);
    if (!rule) {
        return role !== 'unassigned';
    }
    return rule.roles.includes(role);
}

export function visibleNavHrefs(role: AppRole): string[] {
    return NAV_HREFS.filter((href) => canAccessPath(role, href));
}

export function decideAccess(input: {
    authenticated: boolean;
    role: AppRole | null;
    pathname: string;
    /** When omitted, treated as verified so existing callers stay unchanged. */
    emailVerified?: boolean;
    userEmail?: string | null;
}): AccessDecision {
    const pathname = normalizePath(input.pathname);
    const emailVerified = input.emailVerified !== false;

    if (!input.authenticated) {
        if (pathname === '/' || isPublicPath(pathname)) {
            return { allow: true };
        }
        return { allow: false, redirectTo: loginRedirect(input.pathname) };
    }

    const role = input.role ?? 'unassigned';

    if (!emailVerified) {
        if (isConfirmEmailPath(pathname) || pathname === '/auth/callback' || pathname.startsWith('/auth/callback/')) {
            return { allow: true };
        }
        if (isEmailVerificationGatedPath(pathname)) {
            return { allow: false, redirectTo: confirmEmailRedirect(input.userEmail) };
        }
    }

    if (isPublicPath(pathname)) {
        if (pathname === '/auth/callback' || pathname === '/auth/reset-password' || pathname === '/setup' || pathname.startsWith('/auth/callback/')) {
            return { allow: true };
        }
        if (isConfirmEmailPath(pathname)) {
            return { allow: true };
        }
        if ((AUTH_ENTRY_PATHS as readonly string[]).includes(pathname) || AUTH_ENTRY_PATHS.some((entry) => pathname.startsWith(`${entry}/`))) {
            if (!emailVerified) {
                return { allow: false, redirectTo: confirmEmailRedirect(input.userEmail) };
            }
            return { allow: false, redirectTo: homeForRole(role) };
        }
        return { allow: true };
    }

    if (pathname === '/pending-approval') {
        return { allow: true };
    }

    if (canAccessPath(role, pathname)) {
        return { allow: true };
    }

    return { allow: false, redirectTo: homeForRole(role) };
}
