import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { formatAuthError } from '../components/auth/auth-field';

const root = process.cwd();

function read(relativePath: string) {
    return readFileSync(path.join(root, relativePath), 'utf8');
}

test('auth screens call Supabase and no longer describe a placeholder submit', () => {
    assert.equal(existsSync(path.join(root, 'components/auth/auth-placeholder-form.tsx')), false);
    assert.match(read('components/auth/login-form.tsx'), /signInWithPassword/);
    assert.match(read('components/auth/signup-form.tsx'), /signUp/);
    assert.match(read('components/auth/forgot-password-form.tsx'), /resetPasswordForEmail/);
    assert.match(read('components/auth/sign-out-button.tsx'), /signOut/);
    assert.doesNotMatch(read('app/(auth)/auth/login/page.tsx'), /not wired/i);
    assert.doesNotMatch(read('app/(auth)/auth/signup/page.tsx'), /not wired/i);
    assert.doesNotMatch(read('app/(auth)/auth/forgot-password/page.tsx'), /not wired/i);
});

test('protected pages enforce access on the server with a literal path', () => {
    const pages: Array<[string, string]> = [
        ['app/(defaults)/page.tsx', "requireAccess('/')"],
        ['app/(defaults)/analytics/page.tsx', "requireAccess('/analytics')"],
        ['app/(defaults)/loads/page.tsx', "requireAccess('/loads')"],
        ['app/(defaults)/loads/[id]/page.tsx', "requireAccess('/loads')"],
        ['app/(defaults)/loads/import/page.tsx', "requireAccess('/loads/import')"],
        ['app/(defaults)/loads/create/page.tsx', "requireAccess('/loads/create')"],
        ['app/(defaults)/fuel/page.tsx', "requireAccess('/fuel')"],
        ['app/(defaults)/profit-map/page.tsx', "requireAccess('/profit-map')"],
        ['app/(defaults)/freight-intel/calculator/page.tsx', "requireAccess('/freight-intel/calculator')"],
        ['app/(defaults)/freight-intel/states/page.tsx', "requireAccess('/freight-intel/states')"],
        ['app/(defaults)/freight-intel/agents/page.tsx', "requireAccess('/freight-intel/agents')"],
        ['app/(defaults)/freight-intel/in-out/page.tsx', "requireAccess('/freight-intel/in-out')"],
        ['app/(defaults)/freight-intel/market/page.tsx', "requireAccess('/freight-intel/market')"],
        ['app/(defaults)/equipment/page.tsx', "requireAccess('/equipment')"],
        ['app/(defaults)/maintenance/page.tsx', "requireAccess('/maintenance')"],
        ['app/(defaults)/maintenance/page.tsx', "redirect('/equipment')"],
        ['app/(defaults)/settlements/page.tsx', "requireAccess('/settlements')"],
        ['app/(defaults)/settlements/new/page.tsx', "requireAccess('/settlements')"],
        ['app/(defaults)/settlements/[id]/page.tsx', "requireAccess('/settlements')"],
        ['app/(defaults)/settlements/deductions/page.tsx', "requireAccess('/settlements')"],
        ['app/(defaults)/settlements/fuel-deductions/page.tsx', "requireAccess('/settlements')"],
        ['app/(defaults)/settlements/pay-plans/page.tsx', "requireAccess('/settlements')"],
        ['app/(defaults)/settlements/reports/page.tsx', "requireAccess('/settlements')"],
        ['app/(defaults)/reports/page.tsx', "requireAccess('/reports')"],
        ['app/(defaults)/reports/print/page.tsx', "requireAccess('/reports')"],
        ['app/(defaults)/settings/page.tsx', "requireAccess('/settings')"],
        ['app/(defaults)/settings/account/page.tsx', "requireAccess('/settings/account')"],
        ['app/(defaults)/settings/costs/page.tsx', "requireAccess('/settings/costs')"],
        ['app/(defaults)/settings/import/page.tsx', "requireAccess('/settings/import')"],
        ['app/(defaults)/settings/integrations/page.tsx', "requireAccess('/settings/integrations')"],
        ['app/(defaults)/settings/marketplace/page.tsx', "requireAccess('/settings/marketplace')"],
        ['app/(defaults)/settings/marketplace/[slug]/page.tsx', "requireAccess(`/settings/marketplace/${params.slug}`)"],
        ['app/(defaults)/settings/security/page.tsx', "requireAccess('/settings/security')"],
        ['app/(defaults)/admin/page.tsx', "requireAccess('/admin')"],
        ['app/(defaults)/admin/bruno-ai/page.tsx', "requireAccess('/admin/bruno-ai')"],
        ['app/(defaults)/admin/api/page.tsx', "requireAccess('/admin/api')"],
        ['app/(onboarding)/onboarding/page.tsx', "requireAccess('/onboarding')"],
        ['app/(onboarding)/onboarding/launch/page.tsx', "requireAccess('/onboarding/launch')"],
        ['app/(defaults)/bco-driver-test/page.tsx', "requireAccess('/bco-driver-test')"],
        ['app/(defaults)/users/profile/page.tsx', "requireAccess('/users/profile')"],
        ['app/(defaults)/users/user-account-settings/page.tsx', "requireAccess('/users/user-account-settings')"],
    ];

    for (const [file, call] of pages) {
        assert.match(read(file), new RegExp(call.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), file);
    }

    const roleTest = read('app/(defaults)/bco-driver-test/page.tsx');
    assert.match(roleTest, /platform_super_admin/);
    assert.match(roleTest, /redirect\(access\.role === 'platform_super_admin' \? '\/admin'/);
    assert.match(roleTest, /BCO and Driver roles only/);
});

test('analytics keeps the Vristo sample data in the page component', () => {
    const source = read('components/dashboard/components-dashboard-analytics.tsx');
    assert.match(source, /423,964/);
    assert.match(source, /7,929/);
    assert.match(source, /\$ 45,141/);
    assert.match(source, /41,741\.42/);
    assert.match(source, /t\('dash_direct'\)/);
    assert.match(source, /t\('dash_organic'\)/);
    const english = read('public/locales/en.json');
    assert.match(english, /"dash_direct": "Direct"/);
    assert.match(english, /"dash_organic": "Organic"/);
    assert.match(source, /31\.6K/);
    assert.match(source, /1,900/);
    assert.match(source, /18\.2%/);
    assert.match(source, /Jimmy Turner/);
    assert.match(source, /Dev Summit - New York/);
    assert.match(source, /Figma Design/);
    assert.doesNotMatch(source, /supabase/i);
    assert.doesNotMatch(read('app/(defaults)/analytics/page.tsx'), /supabase/i);
});

test('the home dashboard loads fleet overview data while analytics keeps the Vristo sample', () => {
    const home = read('app/(defaults)/page.tsx');
    assert.match(home, /ComponentsDashboardFleetOverview/);
    assert.match(home, /loadFleetOverview/);
    assert.match(home, /showBreadcrumb=\{false\}/);
    assert.match(home, /requireAccess\('\/'\)/);
    assert.doesNotMatch(home, /ComponentsDashboardAnalytics/);
    assert.doesNotMatch(home, /PlaceholderPage/);
    const analytics = read('app/(defaults)/analytics/page.tsx');
    assert.match(analytics, /ComponentsDashboardAnalytics/);
    assert.doesNotMatch(analytics, /showBreadcrumb=\{false\}/);
    assert.match(read('components/dashboard/components-dashboard-analytics.tsx'), /showBreadcrumb \? '' : 'invisible'/);
    assert.doesNotMatch(read('components/layouts/nav-items.tsx'), /\/analytics/);
});

test('sign-in shows the button spinner only after credentials are accepted', () => {
    const source = read('components/auth/login-form.tsx');
    const requestAt = source.indexOf('signInWithPassword');
    const failureAt = source.indexOf('if (signInError)');
    const spinnerAt = source.indexOf('setAccepted(true)');
    assert.ok(requestAt > -1 && failureAt > requestAt && spinnerAt > failureAt);
    assert.equal(source.slice(0, failureAt).includes('setAccepted(true)'), false);
    assert.match(source, /pending=\{accepted\}/);
    assert.match(source, /pendingLabel=\{t\('sign_in'\)\}/);
    assert.doesNotMatch(source, /pending=\{false\}/);
    assert.doesNotMatch(source, /SigningInOverlay|screen_loader/);
    const passwordNavigateAt = source.indexOf('navigateAfterSignIn(signInDestination(');
    assert.ok(spinnerAt < passwordNavigateAt && passwordNavigateAt > -1);
    assert.match(source, /window\.location\.replace\(destination\)/);
    assert.equal(source.includes('router.refresh('), false);
    assert.equal(source.includes('router.push('), false);
    assert.equal(source.includes('router.replace('), false);
    assert.equal(source.includes('useRouter'), false);
    const passkeyBlock = source.slice(source.indexOf('const signInWithPasskey'));
    assert.match(passkeyBlock, /navigateAfterSignIn\(redirectTo\)/);
    assert.match(source, /signInDestination\(/);
    assert.match(read('middleware.ts'), /requestHeaders\.delete\(FORWARDED_SESSION_HEADER\)/);
    assert.match(read('lib/auth/session.ts'), /decodeForwardedSession\(headers\(\)\.get\(FORWARDED_SESSION_HEADER\)\)/);
});

test('post-login navigation uses a full page load so "/" does not reuse the signed-out redirect cache', () => {
    const access = read('lib/auth/access.ts');
    assert.match(access, /\/auth\/login\?next=\$\{encodeURIComponent\(next\)\}/);
    assert.match(read('tests/access.test.ts'), /'\/': null/);

    const login = read('components/auth/login-form.tsx');
    assert.match(login, /function navigateAfterSignIn\(destination: string\)/);
    assert.match(login, /window\.location\.replace\(destination\)/);
    assert.doesNotMatch(login, /router\.replace\(/);

    assert.match(access, /SAFE_NEXT_BASE/);
    assert.match(login, /navigateAfterSignIn\(signInDestination\(/);
    assert.match(login, /navigateAfterSignIn\(redirectTo\)/);
});

test('sign-in layout locks to the viewport on tablet and reserves space above the copyright footer', () => {
    const cover = read('components/auth/auth-cover.tsx');
    assert.match(cover, /'sign-in' \| 'sign-up'/);
    assert.match(cover, /compactViewport/);
    assert.match(cover, /h-dvh max-h-dvh/);
    assert.match(cover, /overflow-y-hidden/);
    assert.match(cover, /document\.documentElement/);
    assert.match(cover, /html\.style\.overflow = 'hidden'/);
    assert.match(cover, /md:px-10 md:py-8/);
    assert.match(cover, /pb-28/);
    assert.match(cover, /sm:pb-32/);
    assert.match(cover, /isSignIn \? 'h-16 sm:h-20 md:h-24'/);
    assert.match(cover, /isSignIn \? 'mt-4 mb-8 pt-4 pb-6 sm:mt-5 sm:mb-10 sm:pt-5 sm:pb-8 md:mt-\[55px\]'/);
    assert.match(cover, /isSignIn \? \([\s\S]*block w-max max-w-full shrink-0 self-center pt-2 pb-6/);
    assert.match(cover, /SIGN_IN_PANEL_LOGO_CLASS/);
    assert.match(read('components/brand/tevu-mark.tsx'), /TevuLockupSvg/);
    const wordmark = read('components/brand/tevu-wordmark-svg.tsx');
    assert.match(wordmark, /TEVU_LOCKUP_E_PATH/);
    assert.match(wordmark, /data-tevu-wordmark=""/);
    assert.doesNotMatch(wordmark, /<text/);
    assert.doesNotMatch(wordmark, />\s*tevu\s*</);
    assert.doesNotMatch(cover, /isSignIn[\s\S]*!h-\[8rem\]/);
});

test('the auth copyright line stays centered', () => {
    assert.match(read('components/auth/auth-cover.tsx'), /z-10 w-full text-center/);
    assert.match(read('components/auth/auth-cover.tsx'), /AppVersionLabel/);
});

test('auth shells paint edge-to-edge viewport backdrops with safe-area padding', () => {
    const cover = read('components/auth/auth-cover.tsx');
    assert.match(cover, /AuthCoverBackdrop/);
    assert.match(cover, /min-h-dvh/);
    assert.doesNotMatch(cover, /min-h-screen/);
    assert.match(cover, /lg:self-stretch/);
    assert.match(cover, /ltr:lg:skew-x-\[14deg\]/);
    assert.match(cover, /ltr:lg:-skew-x-\[14deg\]/);
    assert.match(cover, /pt-\[env\(safe-area-inset-top\)\]/);
    assert.match(cover, /pb-\[env\(safe-area-inset-bottom\)\]/);

    const shell = read('components/onboarding/tevu-brand-shell.tsx');
    assert.match(shell, /AuthCoverBackdrop/);
    assert.match(shell, /min-h-dvh/);
    assert.doesNotMatch(shell, /min-h-screen/);
    assert.doesNotMatch(shell, /3B82F6/);
    assert.match(shell, /pt-\[env\(safe-area-inset-top\)\]/);
    assert.match(shell, /pb-\[env\(safe-area-inset-bottom\)\]/);
    assert.doesNotMatch(shell, /html\.style\.overflow = 'hidden'/);
    assert.match(shell, /text-slate-600/);
    assert.match(shell, /flex flex-1 flex-col items-center justify-center/);
    assert.doesNotMatch(shell, /overflow-y-auto/);
    assert.match(shell, /TevuLockup/);
    assert.doesNotMatch(shell, /TevuLockupOnDark/);
    assert.match(read('components/auth/auth-cover-backdrop.tsx'), /bg-gradient\.png/);

    const signupPage = read('app/(auth)/auth/signup/page.tsx');
    assert.match(signupPage, /AuthCover/);
    assert.match(signupPage, /variant="sign-up"/);
    assert.match(signupPage, /copyrightKey="auth_independent_footer"/);
    assert.doesNotMatch(signupPage, /TevuBrandShell/);

    assert.match(read('app/(auth)/layout.tsx'), /min-h-dvh/);
    assert.doesNotMatch(read('app/(auth)/layout.tsx'), /min-h-screen/);
});

test('network failures become a readable Supabase message', () => {
    assert.equal(formatAuthError('Failed to fetch'), 'Could not reach Supabase. Check the project URL and try again.');
    assert.equal(formatAuthError('Invalid login credentials'), 'Invalid login credentials');
});

test('env example names the public keys and does not contain a real secret', () => {
    const example = read('.env.example');
    assert.match(example, /NEXT_PUBLIC_SUPABASE_URL/);
    assert.match(example, /NEXT_PUBLIC_SUPABASE_ANON_KEY/);
    assert.match(example, /SUPABASE_SERVICE_ROLE_KEY/);
    assert.match(example, /SEED_TEST_PASSWORD/);
    assert.doesNotMatch(example, /eyJ[A-Za-z0-9_-]{20,}/);
});
