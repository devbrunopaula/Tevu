import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import sharp from 'sharp';
import type { JwtPayload } from '@supabase/supabase-js';
import { LaunchLoader } from '../components/layouts/launch-loader';
import { userFromAccessClaims } from '../lib/auth/access-claims';
import { decideAccess, isPublicPath, isUngatedAssetPath } from '../lib/auth/access';
import { isEmailVerified } from '../lib/auth/verified-email';
import { documentShellFromAccess } from '../lib/auth/document-shell';
import { startPair } from '../lib/auth/parallel-lookups';
import { APPLE_STARTUP_IMAGES, IPAD_SPLASH_BACKGROUND, IPAD_STARTUP_IMAGES, IPHONE_STARTUP_IMAGES } from '../lib/pwa/ipad-startup-images';
import { DEFAULT_LAYOUT } from '../lib/theme/layout';

const root = process.cwd();

function read(relativePath: string) {
    return readFileSync(path.join(root, relativePath), 'utf8');
}

function pngSize(relativePath: string) {
    const data = readFileSync(path.join(root, relativePath));
    return { width: data.readUInt32BE(16), height: data.readUInt32BE(20), bytes: data.length };
}

test('startup images cover modern iPads in both orientations on the Tevu background', async () => {
    assert.equal(IPAD_SPLASH_BACKGROUND, '#001C56');
    assert.equal(IPAD_STARTUP_IMAGES.length, 39);
    const seen = new Set<string>();
    for (const image of IPAD_STARTUP_IMAGES) {
        const key = `${image.url}|${image.media}`;
        assert.equal(seen.has(key), false);
        seen.add(key);
        assert.match(image.url, /^\/splash\/ipad-.+\.png$/);
        assert.match(image.media, /device-width: \d+px/);
        assert.match(image.media, /device-height: \d+px/);
        assert.match(image.media, /-webkit-device-pixel-ratio: 2/);
        assert.doesNotMatch(image.media, /,/);
        if (image.media.includes('orientation: landscape')) {
            assert.match(image.media, /orientation: landscape/);
            assert.equal(image.width > image.height, true, image.url);
        } else {
            assert.match(image.media, /orientation: portrait/);
            assert.equal(image.height > image.width, true, image.url);
        }
        const declaredRatio = image.width / image.height;
        assert.equal(image.width % 2, 0);
        assert.equal(image.height % 2, 0);
        const file = pngSize(`public${image.url}`);
        assert.deepEqual({ width: file.width, height: file.height }, { width: image.width, height: image.height });
        assert.equal(Math.abs(file.width / file.height - declaredRatio) < 0.001, true, image.url);
        assert.equal(file.bytes < 400_000, true, image.url);
        const corner = await sharp(path.join(root, `public${image.url}`))
            .extract({ left: 0, top: 0, width: 1, height: 1 })
            .raw()
            .toBuffer();
        assert.deepEqual([corner[0], corner[1], corner[2]], [0, 28, 86]);
    }
    assert.equal(IPAD_STARTUP_IMAGES.some((image) => image.media.includes('device-width: 744px')), true);
    assert.equal(IPAD_STARTUP_IMAGES.some((image) => image.media.includes('device-width: 810px')), true);
    assert.equal(IPAD_STARTUP_IMAGES.some((image) => image.media.includes('device-width: 820px')), true);
    assert.equal(IPAD_STARTUP_IMAGES.some((image) => image.media.includes('device-width: 834px') && image.media.includes('device-height: 1194px')), true);
    assert.equal(IPAD_STARTUP_IMAGES.some((image) => image.media.includes('device-height: 1210px')), true);
    assert.equal(IPAD_STARTUP_IMAGES.some((image) => image.media.includes('device-width: 1024px')), true);
    assert.equal(IPAD_STARTUP_IMAGES.some((image) => image.media.includes('device-width: 1032px')), true);
    assert.equal(IPAD_STARTUP_IMAGES.some((image) => image.media.includes('device-width: 954px') && image.media.includes('device-height: 1373px')), true);
    assert.equal(IPAD_STARTUP_IMAGES.some((image) => image.media.includes('device-height: 1384px')), true);
    assert.equal(IPAD_STARTUP_IMAGES.some((image) => image.media.includes('device-width: 1192px')), true);
    assert.equal(IPAD_STARTUP_IMAGES.some((image) => image.media.includes('device-width: 1202px')), true);
    assert.equal(IPAD_STARTUP_IMAGES.some((image) => image.media.includes('device-width: 768px') && image.media.includes('device-height: 1024px')), true);
    assert.equal(IPAD_STARTUP_IMAGES.some((image) => image.media.includes('device-width: 834px') && image.media.includes('device-height: 1112px')), true);
    const landscape11 = IPAD_STARTUP_IMAGES.filter((image) => image.url === '/splash/ipad-11-landscape.png');
    assert.equal(landscape11.length, 2);
    assert.equal(landscape11.some((image) => image.media.includes('device-width: 834px') && image.media.includes('device-height: 1194px')), true);
    assert.equal(landscape11.some((image) => image.media.includes('device-width: 1194px') && image.media.includes('device-height: 834px')), true);
});

test('iPhone startup images keep portrait and landscape aspect ratios without comma media lists', async () => {
    assert.equal(IPHONE_STARTUP_IMAGES.length, 39);
    assert.equal(APPLE_STARTUP_IMAGES.length, IPAD_STARTUP_IMAGES.length + IPHONE_STARTUP_IMAGES.length);
    for (const image of IPHONE_STARTUP_IMAGES) {
        assert.match(image.url, /^\/splash\/iphone-.+\.png$/);
        assert.doesNotMatch(image.media, /,/);
        assert.match(image.media, /-webkit-device-pixel-ratio: [23]/);
        if (image.media.includes('orientation: landscape')) {
            assert.equal(image.width > image.height, true, image.url);
        } else {
            assert.equal(image.height > image.width, true, image.url);
        }
        const file = pngSize(`public${image.url}`);
        assert.deepEqual({ width: file.width, height: file.height }, { width: image.width, height: image.height });
        const corner = await sharp(path.join(root, `public${image.url}`))
            .extract({ left: 0, top: 0, width: 1, height: 1 })
            .raw()
            .toBuffer();
        assert.deepEqual([corner[0], corner[1], corner[2]], [0, 28, 86]);
    }
    assert.equal(IPHONE_STARTUP_IMAGES.some((image) => image.media.includes('device-width: 390px') && image.media.includes('device-height: 844px')), true);
    assert.equal(IPHONE_STARTUP_IMAGES.some((image) => image.media.includes('device-width: 844px') && image.media.includes('device-height: 390px') && image.media.includes('orientation: landscape')), true);
});

test('the document shell can paint before an access lookup finishes', () => {
    const signedOut = documentShellFromAccess('/auth/login', null);
    assert.equal(signedOut.colorScheme, 'device');
    assert.equal(signedOut.initialProfileTheme, null);

    const unknownHome = documentShellFromAccess('/', null);
    assert.equal(unknownHome.colorScheme, 'light');
    assert.equal(unknownHome.initialProfileTheme, 'light');
    assert.equal(unknownHome.initialHideLeftNav, false);
    assert.deepEqual(unknownHome.initialLayout, DEFAULT_LAYOUT);

    const dark = documentShellFromAccess('/', {
        user: { id: 'user-1' },
        theme: 'dark',
        hideLeftNav: true,
        language: 'en',
        layout: DEFAULT_LAYOUT,
    });
    assert.equal(dark.colorScheme, 'dark');
    assert.equal(dark.initialProfileTheme, 'dark');
    assert.equal(dark.initialHideLeftNav, true);
    assert.equal(dark.initialLanguage, 'en');

    const authWithProfile = documentShellFromAccess('/auth/login', {
        user: { id: 'user-1' },
        theme: 'dark',
        hideLeftNav: true,
        language: 'es',
        layout: DEFAULT_LAYOUT,
    });
    assert.equal(authWithProfile.colorScheme, 'device');
    assert.equal(authWithProfile.initialProfileTheme, null);
    assert.equal(authWithProfile.initialHideLeftNav, true);
});

test('independent session lookups start together', async () => {
    const started: string[] = [];
    let releaseNonce: (value: string) => void = () => undefined;
    let releaseAccount: (value: string) => void = () => undefined;
    const pending = startPair(
        () => {
            started.push('nonce');
            return new Promise<string>((resolve) => {
                releaseNonce = resolve;
            });
        },
        () => {
            started.push('account');
            return new Promise<string>((resolve) => {
                releaseAccount = resolve;
            });
        },
    );
    assert.deepEqual(started, ['nonce', 'account']);
    releaseAccount('profile');
    releaseNonce('nonce-1');
    const [nonce, account] = await pending;
    assert.deepEqual(nonce, { status: 'fulfilled', value: 'nonce-1' });
    assert.deepEqual(account, { status: 'fulfilled', value: 'profile' });

    const failed = await startPair(
        async () => {
            throw new Error('nonce down');
        },
        async () => 'profile',
    );
    assert.equal(failed[0].status, 'rejected');
    assert.equal(failed[1].status, 'fulfilled');
    if (failed[1].status === 'fulfilled') {
        assert.equal(failed[1].value, 'profile');
    }
});

test('splash images, the service worker, and the manifest stay public', () => {
    for (const pathname of ['/splash/ipad-13-portrait.png', '/sw.js', '/manifest.webmanifest']) {
        assert.equal(isUngatedAssetPath(pathname), true, pathname);
        assert.equal(isPublicPath(pathname), true, pathname);
        assert.equal(decideAccess({ authenticated: false, role: null, pathname }).allow, true, pathname);
        assert.equal(decideAccess({ authenticated: true, role: 'tenant_owner', pathname }).allow, true, pathname);
    }
    assert.equal(isUngatedAssetPath('/brand/tevu-logo/tevu-tab-icon-180.png'), false);
    assert.equal(isPublicPath('/splash-not-really'), false);
    assert.equal(decideAccess({ authenticated: false, role: null, pathname: '/' }).allow, false);

    const middleware = read('middleware.ts');
    const allow = middleware.indexOf('isUngatedAssetPath');
    const env = middleware.indexOf('getSupabaseEnv');
    assert.ok(allow > -1 && env > allow, 'public launch files return before session checks');
    assert.match(middleware, /auth\.getClaims\(hinted\.accessToken\)/);
    assert.match(middleware, /auth\.getClaims\(\)/);
    assert.doesNotMatch(middleware, /auth\.getUser\(/);
    assert.match(middleware, /userFromAccessClaims/);
    assert.match(middleware, /withSessionCookies\(client\.getResponse\(\)/);
    assert.match(middleware, /settleTwo\(noncePromise, accountPromise\)/);
    const vercel = JSON.parse(read('vercel.json')) as { regions: string[]; crons: { path: string; schedule: string }[] };
    assert.deepEqual(vercel.regions, ['pdx1']);
    assert.equal(vercel.crons[0]?.path, '/api/cron/sync-eia-diesel');
    assert.equal(vercel.crons[0]?.schedule, '0 23 * * 1,2');
    assert.match(middleware, /splash\(\?:\/\|\$\)/);
    assert.match(read('lib/auth/session.ts'), /settleTwo\(/);
    assert.match(read('lib/auth/session.ts'), /const loadAccessRecord = cache\(/);
    assert.match(read('lib/auth/session.ts'), /cache\(loadAccount\)/);
    assert.match(read('lib/onboarding/launch-status.ts'), /const readLaunchCompleted = cache\(/);
    assert.match(read('lib/billing/load-subscription.ts'), /cache\(loadTenantSubscriptionUncached\)/);
    assert.match(read('lib/account/avatar-url.ts'), /cache\(signedAvatarUrlUncached\)/);
});

function accessClaims(overrides: Record<string, unknown> = {}): JwtPayload {
    return {
        iss: 'https://example.supabase.co/auth/v1',
        sub: 'user-1',
        aud: 'authenticated',
        exp: 1_800_000_000,
        iat: 1_700_000_000,
        role: 'authenticated',
        aal: 'aal1',
        session_id: 'session-1',
        email: 'ada@example.com',
        user_metadata: { full_name: 'Ada' },
        ...overrides,
    } as JwtPayload;
}

test('local JWT claims keep the signed-in user and the email gate', () => {
    const user = userFromAccessClaims(accessClaims());
    assert.equal(user?.id, 'user-1');
    assert.equal(user?.email, 'ada@example.com');
    assert.equal(user?.user_metadata.full_name, 'Ada');
    assert.equal(isEmailVerified(user), true);
    assert.equal(userFromAccessClaims(null), null);
    assert.equal(userFromAccessClaims(accessClaims({ sub: '   ' })), null);

    assert.equal(isEmailVerified(userFromAccessClaims(accessClaims({ email_verified: false }))), false);
    assert.equal(isEmailVerified(userFromAccessClaims(accessClaims({ user_metadata: { email_verified: false } }))), false);
    assert.equal(userFromAccessClaims(accessClaims({ email_confirmed_at: '2026-01-01T00:00:00.000Z', email_verified: false }))?.email_confirmed_at, '2026-01-01T00:00:00.000Z');
    assert.equal(isEmailVerified(userFromAccessClaims(accessClaims({ email_verified: true }))), true);
});

test('the first HTML shell streams the Option 1 Tevu loader instead of waiting on the dashboard', () => {
    const html = renderToStaticMarkup(createElement(LaunchLoader));
    assert.match(html, /data-launch-loader="true"/);
    assert.match(html, /role="status"/);
    assert.match(html, /data-tevu-t-mark="animated"/);
    assert.match(html, /tevu-loader-animated/);
    assert.match(html, /bg-\[#001C56\]/);
    assert.match(html, /fill="#FFFFFF"/);
    assert.doesNotMatch(html, /bg-white/);
    assert.doesNotMatch(html, /animate-spin/);
    assert.doesNotMatch(html, /bg-\[#fafafa\]/);
    assert.doesNotMatch(html, /#4361ee/);
    assert.equal(html.includes('>Loading...<'), false);
    assert.doesNotMatch(html, /Landstar/);

    const root = read('app/layout.tsx');
    assert.match(root, /export default function RootLayout/);
    assert.doesNotMatch(root, /export default async function RootLayout/);
    assert.doesNotMatch(root, /await getAccessContext|await getShellAccess/);
    assert.match(root, /peekShellAccess/);
    assert.match(root, /<Suspense fallback=\{<LaunchLoader/);
    assert.match(root, /startupImage: APPLE_STARTUP_IMAGES/);
    assert.match(read('app/loading.tsx'), /LaunchLoader/);
    assert.doesNotMatch(read('app/loading.tsx'), />Loading\.\.\.</);

    const home = read('app/(defaults)/page.tsx');
    const suspenseAt = home.indexOf('<Suspense fallback={<TevuLoader label="Loading fleet overview"');
    const fleetAt = home.indexOf('loadFleetOverview(');
    assert.ok(suspenseAt > -1 && fleetAt > suspenseAt);
    assert.match(home, /requireAccess\('\/'\)/);
    assert.match(home, /getShellAccess/);

    const shell = read('app/(defaults)/layout.tsx');
    const billingAt = shell.indexOf('loadTenantSubscription');
    const shellAt = shell.indexOf('await getShellAccess');
    assert.ok(billingAt > -1 && shellAt > billingAt);
    assert.match(shell, /mustCompleteLaunchBeforeApp/);
    assert.match(shell, /redirect\(loginRedirect/);
    assert.match(shell, /redirect\('\/onboarding\/launch'\)/);
    assert.equal(statSync(path.join(process.cwd(), 'public/splash')).isDirectory(), true);
});
