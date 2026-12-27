import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { hintedUserFromAuthCookies, supabaseAuthCookieName } from '../lib/auth/session-hint';
import { resolveVerifiedAccount } from '../lib/auth/verified-account';
import { shellSubscriptionTenantId } from '../lib/billing/shell-subscription';
import { CORE_SIGNED_IN_ROUTES, isCoreSignedInRoute } from '../lib/navigation/core-routes';
import { shouldCloseMobileDrawer } from '../lib/navigation/mobile-sidebar';
import {
    NAV_PROGRESS_COLOR,
    NAV_PROGRESS_HEIGHT_PX,
    NAV_PROGRESS_TIMEOUT_MS,
    isModifiedNavigationClick,
    navigationHrefFromAnchor,
    navigationPhaseAfterClick,
    navigationPhaseAfterLocationChange,
    navigationPhaseAfterTimeout,
    type NavigationAnchor,
} from '../lib/navigation/progress';
import { ChatRouteSkeleton, ContentRouteSkeleton, MailboxRouteSkeleton } from '../components/layouts/route-skeletons';

const root = process.cwd();

function read(relativePath: string) {
    return readFileSync(path.join(root, relativePath), 'utf8');
}

function jwt(payload: Record<string, unknown>) {
    const part = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
    return `${part({ alg: 'none', typ: 'JWT' })}.${part(payload)}.sig`;
}

function authCookie(token: string) {
    return `base64-${Buffer.from(JSON.stringify({ access_token: token })).toString('base64url')}`;
}

const here = { origin: 'https://dashve.test', pathname: '/', search: '' };

function anchor(overrides: Partial<NavigationAnchor> = {}): NavigationAnchor {
    return {
        protocol: 'https:',
        origin: 'https://dashve.test',
        pathname: '/apps/chat',
        search: '',
        target: null,
        download: false,
        ...overrides,
    };
}

test('the progress bar starts only for a real same-origin navigation', () => {
    assert.equal(navigationHrefFromAnchor(anchor(), here), '/apps/chat');
    assert.equal(navigationHrefFromAnchor(anchor({ pathname: '/apps/mailbox', search: '?mail=1' }), here), '/apps/mailbox?mail=1');
    assert.equal(navigationHrefFromAnchor(anchor({ pathname: '/', search: '' }), here), null);
    assert.equal(navigationHrefFromAnchor(anchor({ pathname: '/apps/chat', search: '' }), { ...here, pathname: '/apps/chat' }), null);
    assert.equal(navigationHrefFromAnchor(anchor({ origin: 'https://vristo.sbthemes.com' }), here), null);
    assert.equal(navigationHrefFromAnchor(anchor({ protocol: 'mailto:' }), here), null);
    assert.equal(navigationHrefFromAnchor(anchor({ target: '_blank' }), here), null);
    assert.equal(navigationHrefFromAnchor(anchor({ download: true }), here), null);
    assert.equal(isModifiedNavigationClick({ button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false }), false);
    assert.equal(isModifiedNavigationClick({ button: 0, metaKey: true, ctrlKey: false, shiftKey: false, altKey: false }), true);
    assert.equal(isModifiedNavigationClick({ button: 1, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false }), true);
    assert.equal(navigationPhaseAfterClick('idle', '/apps/chat'), 'loading');
    assert.equal(navigationPhaseAfterClick('loading', null), 'loading');
    assert.equal(navigationPhaseAfterLocationChange('loading', true), 'done');
    assert.equal(navigationPhaseAfterLocationChange('idle', true), 'idle');
    assert.equal(navigationPhaseAfterTimeout('loading'), 'done');
    assert.equal(navigationPhaseAfterTimeout('idle'), 'idle');
    assert.equal(NAV_PROGRESS_COLOR, '#4361ee');
    assert.equal(NAV_PROGRESS_HEIGHT_PX, 2.5);
    assert.equal(NAV_PROGRESS_TIMEOUT_MS >= 4000, true);
});

test('a fresh auth cookie can start profile loading, and a stale one cannot', () => {
    const now = Date.parse('2026-12-19T18:00:00.000Z');
    const url = 'https://abcd123.supabase.co';
    assert.equal(supabaseAuthCookieName(url), 'sb-abcd123-auth-token');
    const fresh = jwt({ sub: 'user-1', email: 'ada@tevu.app', exp: Math.floor(now / 1000) + 3600 });
    const hint = hintedUserFromAuthCookies([{ name: 'sb-abcd123-auth-token', value: authCookie(fresh) }], url, now);
    assert.equal(hint?.id, 'user-1');
    assert.equal(hint?.email, 'ada@tevu.app');
    assert.equal(hint?.accessToken, fresh);

    const chunks = authCookie(fresh);
    const split = Math.floor(chunks.length / 2);
    const chunked = hintedUserFromAuthCookies(
        [
            { name: 'sb-abcd123-auth-token.0', value: chunks.slice(0, split) },
            { name: 'sb-abcd123-auth-token.1', value: chunks.slice(split) },
        ],
        url,
        now,
    );
    assert.equal(chunked?.id, 'user-1');

    const expired = jwt({ sub: 'user-1', email: 'ada@tevu.app', exp: Math.floor(now / 1000) - 10 });
    assert.equal(hintedUserFromAuthCookies([{ name: 'sb-abcd123-auth-token', value: authCookie(expired) }], url, now), null);
    const expiring = jwt({ sub: 'user-1', email: 'ada@tevu.app', exp: Math.floor(now / 1000) + 30 });
    assert.equal(hintedUserFromAuthCookies([{ name: 'sb-abcd123-auth-token', value: authCookie(expiring) }], url, now), null);
    assert.equal(hintedUserFromAuthCookies([{ name: 'sb-other-auth-token', value: authCookie(fresh) }], url, now), null);
    assert.equal(hintedUserFromAuthCookies([], 'not a url', now), null);
});

test('a hinted profile is used only after the auth server confirms that user', async () => {
    let loads = 0;
    const load = async () => {
        loads += 1;
        return 'fresh';
    };
    assert.equal(await resolveVerifiedAccount('user-1', 'user-1', Promise.resolve('hinted'), load), 'hinted');
    assert.equal(loads, 0);
    assert.equal(await resolveVerifiedAccount('user-2', 'user-1', Promise.resolve('hinted'), load), 'fresh');
    assert.equal(loads, 1);
    assert.equal(await resolveVerifiedAccount(null, 'user-1', Promise.resolve('hinted'), load), null);
    assert.equal(loads, 1);
    assert.equal(await resolveVerifiedAccount('user-1', 'user-1', Promise.reject(new Error('stale token')), async () => 'retried'), 'retried');
});

test('billing for the shell starts only for roles that can see the trial banner', () => {
    assert.equal(shellSubscriptionTenantId('tenant_owner', 'tenant-1'), 'tenant-1');
    assert.equal(shellSubscriptionTenantId('platform_super_admin', 'tenant-1'), 'tenant-1');
    assert.equal(shellSubscriptionTenantId('platform_super_admin', null), null);
    assert.equal(shellSubscriptionTenantId('driver', 'tenant-1'), null);
    assert.equal(shellSubscriptionTenantId('dispatcher', 'tenant-1'), null);
    assert.equal(shellSubscriptionTenantId('unassigned', 'tenant-1'), null);
    assert.equal(shellSubscriptionTenantId(null, 'tenant-1'), null);
});

test('the mobile drawer closes below the desktop sidebar breakpoint', () => {
    assert.equal(shouldCloseMobileDrawer(1023), true);
    assert.equal(shouldCloseMobileDrawer(390), true);
    assert.equal(shouldCloseMobileDrawer(1024), false);
    assert.equal(shouldCloseMobileDrawer(1440), false);
    assert.equal(shouldCloseMobileDrawer(Number.NaN), false);
});

test('core signed-in routes are the ones prefetched before a click', () => {
    assert.deepEqual(CORE_SIGNED_IN_ROUTES, ['/', '/apps/chat', '/apps/mailbox', '/loads']);
    assert.equal(isCoreSignedInRoute('/apps/chat'), true);
    assert.equal(isCoreSignedInRoute('/fuel'), false);
});

test('route skeletons use the Vristo panel treatment in light and dark', () => {
    for (const node of [createElement(ContentRouteSkeleton), createElement(ChatRouteSkeleton), createElement(MailboxRouteSkeleton)]) {
        const html = renderToStaticMarkup(node);
        assert.match(html, /data-route-skeleton=/);
        assert.match(html, /dark:bg-\[#1b2e4b\]/);
        assert.match(html, /animate-pulse/);
        assert.equal(html.includes('screen_loader'), false);
    }
    assert.match(renderToStaticMarkup(createElement(ChatRouteSkeleton)), /data-route-skeleton="chat"/);
    assert.match(renderToStaticMarkup(createElement(MailboxRouteSkeleton)), /data-route-skeleton="mailbox"/);
});

test('signed-in navigation shows a progress bar and skeletons without touching sign-in', () => {
    const layout = read('app/(defaults)/layout.tsx');
    const early = layout.indexOf('shellSubscriptionTenantId');
    const awaited = layout.indexOf('await getShellAccess');
    assert.ok(early > -1 && awaited > early, 'billing starts before the shell access context is awaited');
    const header = layout.slice(layout.indexOf('async function ShellHeader'), layout.indexOf('export default async function DefaultLayout'));
    assert.match(header, /await getAccessContext/);
    assert.match(layout, /<Suspense fallback=\{<Header[\s\S]*<ShellHeader/);
    assert.match(layout, /loadTenantSubscription/);
    assert.match(layout, /canSeeTrialBanner/);
    assert.match(layout, /trialBannerFromSnapshot/);
    assert.match(layout, /NavigationProgress/);
    assert.match(layout, /RoutePrefetch/);
    assert.match(read('lib/billing/load-subscription.ts'), /cache\(loadTenantSubscriptionUncached\)/);
    assert.match(read('lib/account/avatar-url.ts'), /cache\(signedAvatarUrlUncached\)/);
    assert.match(read('lib/auth/session.ts'), /cache\(loadAccount\)/);
    assert.match(read('lib/react-cache.ts'), /React as \{ cache\?: ReactCache \}/);

    const middleware = read('middleware.ts');
    const hint = middleware.indexOf('hintedUserFromAuthCookies');
    const verified = middleware.indexOf('auth.getClaims');
    assert.ok(hint > -1 && verified > hint, 'the profile hint starts before session verification');
    assert.match(middleware, /auth\.getClaims\(hinted\.accessToken\)/);
    assert.match(middleware, /auth\.getClaims\(\)/);
    assert.doesNotMatch(middleware, /auth\.getUser\(/);
    assert.match(middleware, /resolveVerifiedAccount/);
    assert.match(middleware, /decideAccess/);
    assert.match(middleware, /requestHeaders\.delete\(FORWARDED_SESSION_HEADER\)/);

    const progress = read('components/layouts/navigation-progress.tsx');
    assert.match(progress, /usePathname/);
    assert.match(progress, /useSearchParams/);
    assert.match(progress, /NAV_PROGRESS_TIMEOUT_MS/);
    assert.match(progress, /addEventListener\('click', onClick, true\)/);
    const css = read('styles/tailwind.css');
    assert.match(css, /height:\s*2\.5px/);
    assert.match(css, /#4361ee/);

    const sidebar = read('components/layouts/sidebar.tsx');
    assert.match(sidebar, /onClick=\{onSidebarShellClick\}/);
    assert.match(sidebar, /onSidebarNavigate\(event\)/);
    assert.match(sidebar, /requestAnimationFrame\(\(\) => \{[\s\S]*closeMobileDrawer\(\)/);
    assert.doesNotMatch(sidebar, /PerfectScrollbar/);
    assert.match(sidebar, /shouldCloseMobileDrawer/);
    assert.match(sidebar, /resetToggleSidebar/);
    assert.match(sidebar, /href="\/apps\/chat" prefetch/);
    assert.match(sidebar, /href="\/apps\/mailbox" prefetch/);
    assert.match(sidebar, /LOADS_SECTION_PATHS\[item\.tab\]/);
    assert.match(read('components/layouts/route-prefetch.tsx'), /CORE_SIGNED_IN_ROUTES/);
    assert.match(read('components/layouts/header.tsx'), /isCoreSignedInRoute/);

    for (const file of ['app/(defaults)/loading.tsx', 'app/(defaults)/apps/chat/loading.tsx', 'app/(defaults)/apps/mailbox/loading.tsx']) {
        const source = read(file);
        assert.match(source, /RouteSkeleton|ContentRouteSkeleton/);
        assert.doesNotMatch(source, /screen_loader/);
    }
    for (const file of ['app/(defaults)/apps/chat/page.tsx', 'app/(defaults)/apps/mailbox/page.tsx']) {
        const source = read(file);
        assert.match(source, /ssr:\s*false/);
        assert.match(source, /loading:/);
    }
    assert.doesNotMatch(read('app/(defaults)/apps/mailbox/page.tsx'), /fallback=\{null\}/);
    assert.match(read('app/(defaults)/apps/chat/actions.ts'), /avatarsPromise/);
    assert.match(read('components/apps/chat/components-apps-chat.tsx'), /ChatThreadRowsSkeleton/);
    assert.match(read('components/apps/chat/components-apps-chat.tsx'), /OnlineStatusDot/);
    assert.match(read('components/apps/chat/components-apps-chat.tsx'), /data-chat-back/);
    assert.doesNotMatch(read('components/auth/login-form.tsx'), /screen_loader|NavigationProgress/);
    assert.doesNotMatch(read('app/(auth)/layout.tsx'), /NavigationProgress|screen_loader/);
});
