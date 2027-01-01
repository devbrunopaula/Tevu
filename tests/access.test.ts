import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
    activeNavHref,
    canAccessPath,
    decideAccess,
    homeForRole,
    pickActiveMembership,
    resolveRoleTier,
    roleLabel,
    safeNextPath,
    signInDestination,
    visibleNavHrefs,
    type AppRole,
} from '../lib/auth/access';
import { decodeForwardedSession, encodeForwardedSession } from '../lib/auth/forwarded-session';

const protectedPaths = ['/', '/analytics', '/loads', '/fuel', '/equipment', '/maintenance', '/settlements', '/reports', '/settings', '/admin', '/onboarding', '/bco-driver-test'] as const;

const roles: AppRole[] = ['platform_super_admin', 'tenant_owner', 'dispatcher', 'driver', 'unassigned'];

function decisionFor(role: AppRole | 'unauthenticated', pathname: string) {
    if (role === 'unauthenticated') {
        return decideAccess({ authenticated: false, role: null, pathname });
    }
    return decideAccess({ authenticated: true, role, pathname });
}

test('safeNextPath accepts same-origin relative paths and rejects open redirects', () => {
    assert.equal(safeNextPath(null), '/');
    assert.equal(safeNextPath(''), '/');
    assert.equal(safeNextPath('/loads'), '/loads');
    assert.equal(safeNextPath('/loads?tab=1'), '/loads?tab=1');
    assert.equal(safeNextPath('/bco-driver-test'), '/bco-driver-test');
    assert.equal(safeNextPath('https://evil.example/phish'), '/');
    assert.equal(safeNextPath('//evil.example'), '/');
    assert.equal(safeNextPath('/\\evil.example'), '/');
    assert.equal(safeNextPath('/%2F%2Fevil.example'), '/');
    assert.equal(safeNextPath('javascript:alert(1)'), '/');
    assert.equal(safeNextPath('/loads\n/evil'), '/');
    assert.equal(safeNextPath('https://dashve.example.evil.com'), '/');
    assert.equal(safeNextPath('/%68%74%74%70%73%3A%2F%2Fevil.example'), '/');
});

test('resolveRoleTier prefers platform admin, then the highest active membership', () => {
    assert.equal(resolveRoleTier({ isPlatformSuperAdmin: true, activeRoles: ['driver'] }), 'platform_super_admin');
    assert.equal(resolveRoleTier({ isPlatformSuperAdmin: false, activeRoles: ['driver', 'tenant_owner'] }), 'tenant_owner');
    assert.equal(resolveRoleTier({ isPlatformSuperAdmin: false, activeRoles: ['dispatcher'] }), 'dispatcher');
    assert.equal(resolveRoleTier({ isPlatformSuperAdmin: false, activeRoles: ['driver'] }), 'driver');
    assert.equal(resolveRoleTier({ isPlatformSuperAdmin: false, activeRoles: [] }), 'unassigned');
    assert.equal(resolveRoleTier({ isPlatformSuperAdmin: false, activeRoles: ['platform_super_admin'] }), 'unassigned');
});

test('pickActiveMembership ignores invited rows and picks the highest role', () => {
    const chosen = pickActiveMembership([
        { tenantId: 'tenant-b', role: 'driver', status: 'active' },
        { tenantId: 'tenant-a', role: 'tenant_owner', status: 'invited' },
        { tenantId: 'tenant-a', role: 'dispatcher', status: 'active' },
    ]);
    assert.deepEqual(chosen, { tenantId: 'tenant-a', role: 'dispatcher', status: 'active' });
    assert.equal(pickActiveMembership([{ tenantId: 'tenant-a', role: 'driver', status: 'suspended' }]), null);
});

test('role homes and labels', () => {
    assert.equal(homeForRole('platform_super_admin'), '/admin');
    assert.equal(homeForRole('unassigned'), '/onboarding');
    assert.equal(homeForRole('tenant_owner'), '/');
    assert.equal(homeForRole('dispatcher'), '/');
    assert.equal(homeForRole('driver'), '/');
    assert.equal(roleLabel('tenant_owner'), 'BCO Tenant Owner');
    assert.equal(roleLabel('driver'), 'Driver');
    assert.equal(roleLabel('platform_super_admin'), 'Platform Super Admin');
});

test('sign-in destination uses the role home unless a specific next path was requested', () => {
    assert.equal(signInDestination(null, 'tenant_owner'), '/');
    assert.equal(signInDestination(undefined, 'driver'), '/');
    assert.equal(signInDestination('', 'dispatcher'), '/');
    assert.equal(signInDestination('/', 'tenant_owner'), '/');
    assert.equal(signInDestination(null, 'platform_super_admin'), '/admin');
    assert.equal(signInDestination('/', 'platform_super_admin'), '/admin');
    assert.equal(signInDestination(null, 'unassigned'), '/onboarding');
    assert.equal(signInDestination('/loads', 'driver'), '/loads');
    assert.equal(signInDestination('/admin', 'platform_super_admin'), '/admin');
    assert.equal(signInDestination('https://evil.example', 'tenant_owner'), '/');
});

test('a forwarded session round-trips and rejects a forged role', () => {
    const encoded = encodeForwardedSession({
        userId: 'user-1',
        avatarUrl: 'https://cdn.example/a.png',
        account: {
            role: 'tenant_owner',
            name: 'Demo BCO Owner',
            email: 'o@tevu.app',
            tenant: { id: 'tenant-1', name: 'Demo', slug: 'demo' },
            theme: 'dark',
            avatarPath: null,
            hideLeftNav: false,
            language: 'en',
        },
    });
    const decoded = decodeForwardedSession(encoded);
    assert.equal(decoded?.account.role, 'tenant_owner');
    assert.equal(decoded?.account.theme, 'dark');
    assert.equal(decoded?.avatarUrl, 'https://cdn.example/a.png');
    assert.equal(
        decodeForwardedSession(encodeURIComponent(JSON.stringify({ userId: 'user-1', avatarUrl: null, account: { role: 'superuser', name: 'A', email: 'a@tevu.app', tenant: null, theme: null } }))),
        null,
    );
    assert.equal(decodeForwardedSession('not-json'), null);
    assert.equal(decodeForwardedSession(null), null);
});

test('route access matrix for every role and the BCO/driver test page', () => {
    const expected: Record<AppRole | 'unauthenticated', Record<(typeof protectedPaths)[number], string | null>> = {
        unauthenticated: {
            '/': null,
            '/analytics': '/auth/login?next=%2Fanalytics',
            '/loads': '/auth/login?next=%2Floads',
            '/fuel': '/auth/login?next=%2Ffuel',
            '/equipment': '/auth/login?next=%2Fequipment',
            '/maintenance': '/auth/login?next=%2Fmaintenance',
            '/settlements': '/auth/login?next=%2Fsettlements',
            '/reports': '/auth/login?next=%2Freports',
            '/settings': '/auth/login?next=%2Fsettings',
            '/admin': '/auth/login?next=%2Fadmin',
            '/onboarding': '/auth/login?next=%2Fonboarding',
            '/bco-driver-test': '/auth/login?next=%2Fbco-driver-test',
        },
        platform_super_admin: {
            '/': null,
            '/analytics': null,
            '/loads': null,
            '/fuel': null,
            '/equipment': null,
            '/maintenance': null,
            '/settlements': null,
            '/reports': null,
            '/settings': null,
            '/admin': null,
            '/onboarding': '/admin',
            '/bco-driver-test': '/admin',
        },
        tenant_owner: {
            '/': null,
            '/analytics': null,
            '/loads': null,
            '/fuel': null,
            '/equipment': null,
            '/maintenance': null,
            '/settlements': null,
            '/reports': null,
            '/settings': null,
            '/admin': '/',
            '/onboarding': '/',
            '/bco-driver-test': null,
        },
        dispatcher: {
            '/': null,
            '/analytics': null,
            '/loads': null,
            '/fuel': null,
            '/equipment': null,
            '/maintenance': null,
            '/settlements': null,
            '/reports': null,
            '/settings': null,
            '/admin': '/',
            '/onboarding': '/',
            '/bco-driver-test': '/',
        },
        driver: {
            '/': null,
            '/analytics': null,
            '/loads': null,
            '/fuel': null,
            '/equipment': null,
            '/maintenance': null,
            '/settlements': null,
            '/reports': '/',
            '/settings': '/',
            '/admin': '/',
            '/onboarding': '/',
            '/bco-driver-test': null,
        },
        unassigned: {
            '/': '/onboarding',
            '/analytics': '/onboarding',
            '/loads': '/onboarding',
            '/fuel': '/onboarding',
            '/equipment': '/onboarding',
            '/maintenance': '/onboarding',
            '/settlements': '/onboarding',
            '/reports': '/onboarding',
            '/settings': '/onboarding',
            '/admin': '/onboarding',
            '/onboarding': null,
            '/bco-driver-test': '/onboarding',
        },
    };

    for (const role of ['unauthenticated', ...roles] as const) {
        for (const pathname of protectedPaths) {
            const decision = decisionFor(role, pathname);
            const redirectTo = expected[role][pathname];
            if (redirectTo === null) {
                assert.equal(decision.allow, true, `${role} should open ${pathname}`);
            } else {
                assert.equal(decision.allow, false, `${role} should leave ${pathname}`);
                if (!decision.allow) {
                    assert.equal(decision.redirectTo, redirectTo, `${role} ${pathname}`);
                }
            }
        }
    }
});

test('public auth routes stay reachable and signed-in users leave the login screen', () => {
    assert.equal(decideAccess({ authenticated: false, role: null, pathname: '/auth/login' }).allow, true);
    assert.equal(decideAccess({ authenticated: false, role: null, pathname: '/auth/signup' }).allow, true);
    assert.equal(decideAccess({ authenticated: false, role: null, pathname: '/auth/forgot-password' }).allow, true);
    assert.equal(decideAccess({ authenticated: false, role: null, pathname: '/auth/reset-password' }).allow, true);
    assert.equal(decideAccess({ authenticated: false, role: null, pathname: '/auth/callback' }).allow, true);
    assert.equal(decideAccess({ authenticated: false, role: null, pathname: '/' }).allow, true);
    assert.equal(decideAccess({ authenticated: false, role: null, pathname: '/robots.txt' }).allow, true);
    assert.equal(decideAccess({ authenticated: false, role: null, pathname: '/sitemap.xml' }).allow, true);
    assert.equal(decideAccess({ authenticated: false, role: null, pathname: '/setup' }).allow, true);
    assert.equal(decideAccess({ authenticated: false, role: null, pathname: '/office' }).allow, true);
    assert.equal(decideAccess({ authenticated: false, role: null, pathname: '/office?tv=1' }).allow, true);
    assert.equal(decideAccess({ authenticated: true, role: 'driver', pathname: '/office' }).allow, true);

    const signedInLogin = decideAccess({ authenticated: true, role: 'driver', pathname: '/auth/login' });
    assert.equal(signedInLogin.allow, false);
    if (!signedInLogin.allow) {
        assert.equal(signedInLogin.redirectTo, '/');
    }

    assert.equal(decideAccess({ authenticated: true, role: 'tenant_owner', pathname: '/auth/reset-password' }).allow, true);
    assert.equal(decideAccess({ authenticated: true, role: 'platform_super_admin', pathname: '/auth/callback' }).allow, true);
});

test('nested routes follow the parent rule, including the BCO/driver page', () => {
    assert.equal(canAccessPath('driver', '/loads/42'), true);
    assert.equal(canAccessPath('driver', '/loads/import'), true);
    assert.equal(canAccessPath('dispatcher', '/loads/import'), true);
    assert.equal(canAccessPath('tenant_owner', '/loads/import'), true);
    assert.equal(canAccessPath('unassigned', '/loads/import'), false);
    assert.equal(canAccessPath('driver', '/loads/create'), true);
    assert.equal(canAccessPath('dispatcher', '/loads/create'), true);
    assert.equal(canAccessPath('tenant_owner', '/loads/create'), true);
    assert.equal(canAccessPath('unassigned', '/loads/create'), false);
    assert.equal(canAccessPath('driver', '/bco-driver-test/detail'), true);
    assert.equal(canAccessPath('platform_super_admin', '/bco-driver-test/detail'), false);
    assert.equal(canAccessPath('dispatcher', '/bco-driver-test'), false);
    assert.equal(canAccessPath('tenant_owner', '/admin/teams'), false);
    assert.equal(canAccessPath('platform_super_admin', '/admin/teams'), true);
    assert.equal(canAccessPath('unassigned', '/reports'), false);
    assert.equal(canAccessPath('driver', '/reports'), false);
    assert.equal(canAccessPath('tenant_owner', '/reports'), true);
    assert.equal(canAccessPath('dispatcher', '/reports/print'), true);

    const superAdminDetail = decideAccess({ authenticated: true, role: 'platform_super_admin', pathname: '/bco-driver-test/detail' });
    assert.equal(superAdminDetail.allow, false);
    if (!superAdminDetail.allow) {
        assert.equal(superAdminDetail.redirectTo, '/admin');
    }
});

test('the profile and account settings pages are open to every signed-in role except unassigned', () => {
    for (const path of ['/users/profile', '/users/user-account-settings', '/settings/account', '/settings/security']) {
        assert.equal(canAccessPath('platform_super_admin', path), true, path);
        assert.equal(canAccessPath('tenant_owner', path), true, path);
        assert.equal(canAccessPath('dispatcher', path), true, path);
        assert.equal(canAccessPath('driver', path), true, path);
        assert.equal(canAccessPath('unassigned', path), false, path);
    }
});

test('the analytics address highlights the dashboard and keeps the same role access', () => {
    assert.equal(activeNavHref('/analytics'), '/');
    assert.equal(activeNavHref('/analytics/'), '/');
    assert.equal(activeNavHref('/'), '/');
    assert.equal(activeNavHref('/loads'), '/loads');
    assert.equal(canAccessPath('tenant_owner', '/analytics'), true);
    assert.equal(canAccessPath('dispatcher', '/analytics'), true);
    assert.equal(canAccessPath('driver', '/analytics'), true);
    assert.equal(canAccessPath('unassigned', '/analytics'), false);
});

test('sidebar hrefs match the role matrix and hide the role test from platform admins and dispatchers', () => {
    assert.deepEqual(visibleNavHrefs('platform_super_admin'), ['/', '/loads', '/fuel', '/equipment', '/settlements', '/reports', '/settings', '/admin']);
    assert.deepEqual(visibleNavHrefs('tenant_owner'), ['/', '/loads', '/fuel', '/equipment', '/settlements', '/reports', '/settings', '/bco-driver-test']);
    assert.deepEqual(visibleNavHrefs('dispatcher'), ['/', '/loads', '/fuel', '/equipment', '/settlements', '/reports', '/settings']);
    assert.deepEqual(visibleNavHrefs('driver'), ['/', '/loads', '/fuel', '/equipment', '/settlements', '/bco-driver-test']);
    assert.deepEqual(visibleNavHrefs('unassigned'), ['/onboarding']);
    assert.equal(visibleNavHrefs('platform_super_admin').includes('/bco-driver-test'), false);
    assert.equal(visibleNavHrefs('dispatcher').includes('/bco-driver-test'), false);
    assert.equal(visibleNavHrefs('tenant_owner').includes('/bco-driver-test'), true);
    assert.equal(visibleNavHrefs('driver').includes('/bco-driver-test'), true);
});
