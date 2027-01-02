import ActiveSessionGuard from '@/components/auth/active-session-guard';
import SetupNotice from '@/components/auth/setup-notice';
import { TabUnreadIndicator } from '@/components/notifications/tab-unread-indicator';
import { RegisterServiceWorker } from '@/components/push/register-service-worker';
import { StandalonePushPrompt } from '@/components/push/standalone-push-prompt';
import OnlineProvider from '@/components/presence/online-provider';
import { TevuLoader } from '@/components/elements/tevu-loader';
import BrunoAssistant from '@/components/assistant/bruno-assistant';
import ContentAnimation from '@/components/layouts/content-animation';
import Footer from '@/components/layouts/footer';
import Header from '@/components/layouts/header';
import MainContainer from '@/components/layouts/main-container';
import NavigationProgress from '@/components/layouts/navigation-progress';
import PullToRefresh from '@/components/layouts/pull-to-refresh';
import { SetupChecklistBanner } from '@/components/dashboard/setup-checklist-banner';
import Overlay from '@/components/layouts/overlay';
import RoutePrefetch from '@/components/layouts/route-prefetch';
import Sidebar from '@/components/layouts/sidebar';
import Portals from '@/components/portals';
import { loginRedirect, safeNextPath, type AccountSummary } from '@/lib/auth/access';
import { decodeForwardedSession, FORWARDED_SESSION_HEADER } from '@/lib/auth/forwarded-session';
import { getAccessContext, getShellAccess } from '@/lib/auth/session';
import { loadTenantSubscription } from '@/lib/billing/load-subscription';
import { shellSubscriptionTenantId } from '@/lib/billing/shell-subscription';
import { canSeeTrialBanner, trialBannerFromSnapshot } from '@/lib/billing/trial-banner';
import { membershipLaunchCompleted, mustCompleteLaunchBeforeApp } from '@/lib/onboarding/launch-status';
import { devToolsEnabledForPage } from '@/lib/dev-tools/api';
import { createClient } from '@/lib/supabase/server';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';

export const dynamic = 'force-dynamic';

async function ShellHeader({ userId }: { userId: string }) {
    const access = await getAccessContext();
    const account = access.account;
    const tenantId = account && canSeeTrialBanner(account.role) ? (access.tenant?.id ?? null) : null;
    const subscription = tenantId ? await loadTenantSubscription(tenantId) : null;
    const trial = account && subscription ? trialBannerFromSnapshot(account.role, subscription) : null;
    const pastDue = Boolean(account && subscription && canSeeTrialBanner(account.role) && subscription.status === 'past_due');
    return <Header account={account} trial={trial} pastDue={pastDue} userId={userId} />;
}

export default async function DefaultLayout({ children }: { children: React.ReactNode }) {
    const headerList = headers();
    const forwarded = decodeForwardedSession(headerList.get(FORWARDED_SESSION_HEADER));
    const earlyTenantId = shellSubscriptionTenantId(forwarded?.account.role, forwarded?.account.tenant?.id ?? null);
    if (earlyTenantId) {
        void loadTenantSubscription(earlyTenantId);
    }
    const launchPromise =
        forwarded?.account.role === 'tenant_owner' && forwarded.account.tenant
            ? membershipLaunchCompleted(createClient(), forwarded.userId, forwarded.account.tenant.id)
            : null;
    const access = await getShellAccess();
    if (!access.configured) {
        if (launchPromise) {
            void launchPromise.then(
                () => undefined,
                () => undefined,
            );
        }
        return <SetupNotice />;
    }
    if (!access.user || !access.account) {
        if (launchPromise) {
            void launchPromise.then(
                () => undefined,
                () => undefined,
            );
        }
        redirect(loginRedirect(safeNextPath(headerList.get('x-dashve-pathname'))));
    }
    const pathname = safeNextPath(headerList.get('x-dashve-pathname') ?? '/');
    if (access.role === 'tenant_owner' && access.tenant) {
        const launchCompleted =
            launchPromise && forwarded?.userId === access.user.id && forwarded.account.tenant?.id === access.tenant.id
                ? await launchPromise
                : await membershipLaunchCompleted(createClient(), access.user.id, access.tenant.id);
        if (mustCompleteLaunchBeforeApp(access.role, launchCompleted, pathname)) {
            redirect('/onboarding/launch');
        }
    } else if (launchPromise) {
        void launchPromise.then(
            () => undefined,
            () => undefined,
        );
    }
    const account = access.account;
    try {
        await createClient().rpc('touch_tenant_last_active');
    } catch {
        // Last-active is best-effort.
    }
    return (
        <OnlineProvider userId={access.user.id} tenantId={access.tenant?.id ?? null}>
            <ActiveSessionGuard />
            <TabUnreadIndicator role={access.account.role} />
            <Suspense fallback={null}>
                <NavigationProgress />
            </Suspense>
            <PullToRefresh />
            <RoutePrefetch />
            {/* BEGIN MAIN CONTAINER */}
            <div className="relative">
                <Overlay />
                <BrunoAssistant />

                <MainContainer>
                    {/* BEGIN SIDEBAR */}
                    <Sidebar account={account} devToolsNavVisible={devToolsEnabledForPage()} />
                    {/* END SIDEBAR */}
                    <div className="main-content flex min-h-screen min-w-0 max-w-full flex-col">
                        {/* BEGIN TOP NAVBAR */}
                        <Suspense fallback={<Header account={shellAccount(account)} trial={null} pastDue={false} userId={access.user.id} />}>
                            <ShellHeader userId={access.user.id} />
                        </Suspense>
                        <SetupChecklistBanner />
                        {/* END TOP NAVBAR */}

                        {/* BEGIN CONTENT AREA */}
                        <ContentAnimation>
                            <Suspense fallback={<TevuLoader label="Loading" />}>{children}</Suspense>
                        </ContentAnimation>
                        {/* END CONTENT AREA */}

                        {/* BEGIN FOOTER */}
                        <Footer />
                        {/* END FOOTER */}
                        <Portals />
                        <RegisterServiceWorker />
                        <StandalonePushPrompt />
                    </div>
                </MainContainer>
            </div>
        </OnlineProvider>
    );
}

function shellAccount(account: AccountSummary): AccountSummary {
    return { ...account, avatarUrl: null };
}
