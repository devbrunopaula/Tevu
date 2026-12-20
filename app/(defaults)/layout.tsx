import ActiveSessionGuard from '@/components/auth/active-session-guard';
import SetupNotice from '@/components/auth/setup-notice';
import { TabUnreadIndicator } from '@/components/notifications/tab-unread-indicator';
import { RegisterServiceWorker } from '@/components/push/register-service-worker';
import { StandalonePushPrompt } from '@/components/push/standalone-push-prompt';
import OnlineProvider from '@/components/presence/online-provider';
import ContentAnimation from '@/components/layouts/content-animation';
import Footer from '@/components/layouts/footer';
import Header from '@/components/layouts/header';
import MainContainer from '@/components/layouts/main-container';
import NavigationProgress from '@/components/layouts/navigation-progress';
import Overlay from '@/components/layouts/overlay';
import RoutePrefetch from '@/components/layouts/route-prefetch';
import ScrollToTop from '@/components/layouts/scroll-to-top';
import Sidebar from '@/components/layouts/sidebar';
import Portals from '@/components/portals';
import { loginRedirect, safeNextPath } from '@/lib/auth/access';
import { decodeForwardedSession, FORWARDED_SESSION_HEADER } from '@/lib/auth/forwarded-session';
import { getAccessContext } from '@/lib/auth/session';
import { loadTenantSubscription } from '@/lib/billing/load-subscription';
import { shellSubscriptionTenantId } from '@/lib/billing/shell-subscription';
import { canSeeTrialBanner, trialBannerFromSnapshot } from '@/lib/billing/trial-banner';
import { membershipLaunchCompleted, mustCompleteLaunchBeforeApp } from '@/lib/onboarding/launch-status';
import { createClient } from '@/lib/supabase/server';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';

export const dynamic = 'force-dynamic';

export default async function DefaultLayout({ children }: { children: React.ReactNode }) {
    const headerList = headers();
    const forwarded = decodeForwardedSession(headerList.get(FORWARDED_SESSION_HEADER));
    const earlyTenantId = shellSubscriptionTenantId(forwarded?.account.role, forwarded?.account.tenant?.id ?? null);
    const earlySubscription = earlyTenantId ? loadTenantSubscription(earlyTenantId) : null;
    const access = await getAccessContext();
    if (!access.configured) {
        return <SetupNotice />;
    }
    if (!access.user || !access.account) {
        redirect(loginRedirect(safeNextPath(headerList.get('x-dashve-pathname'))));
    }
    const pathname = safeNextPath(headerList.get('x-dashve-pathname') ?? '/');
    if (access.role === 'tenant_owner' && access.tenant) {
        const supabase = createClient();
        const launchCompleted = await membershipLaunchCompleted(supabase, access.user.id, access.tenant.id);
        if (mustCompleteLaunchBeforeApp(access.role, launchCompleted, pathname)) {
            redirect('/onboarding/launch');
        }
    }
    const subscription =
        earlySubscription && access.tenant?.id === earlyTenantId
            ? await earlySubscription
            : canSeeTrialBanner(access.account.role) && access.tenant
              ? await loadTenantSubscription(access.tenant.id)
              : null;
    const trial = subscription ? trialBannerFromSnapshot(access.account.role, subscription) : null;
    return (
        <OnlineProvider userId={access.user.id} tenantId={access.tenant?.id ?? null}>
            <ActiveSessionGuard />
            <TabUnreadIndicator role={access.account.role} />
            <Suspense fallback={null}>
                <NavigationProgress />
            </Suspense>
            <RoutePrefetch />
            {/* BEGIN MAIN CONTAINER */}
            <div className="relative">
                <Overlay />
                <ScrollToTop />

                <MainContainer>
                    {/* BEGIN SIDEBAR */}
                    <Sidebar account={access.account} />
                    {/* END SIDEBAR */}
                    <div className="main-content flex min-h-screen min-w-0 max-w-full flex-col">
                        {/* BEGIN TOP NAVBAR */}
                        <Header account={access.account} trial={trial} userId={access.user.id} />
                        {/* END TOP NAVBAR */}

                        {/* BEGIN CONTENT AREA */}
                        <ContentAnimation>{children}</ContentAnimation>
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
