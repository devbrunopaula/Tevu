import SetupNotice from '@/components/auth/setup-notice';
import { RegisterServiceWorker } from '@/components/push/register-service-worker';
import { StandalonePushPrompt } from '@/components/push/standalone-push-prompt';
import OnlineProvider from '@/components/presence/online-provider';
import ContentAnimation from '@/components/layouts/content-animation';
import Footer from '@/components/layouts/footer';
import Header from '@/components/layouts/header';
import MainContainer from '@/components/layouts/main-container';
import Overlay from '@/components/layouts/overlay';
import ScrollToTop from '@/components/layouts/scroll-to-top';
import Sidebar from '@/components/layouts/sidebar';
import Portals from '@/components/portals';
import { loginRedirect, safeNextPath } from '@/lib/auth/access';
import { getAccessContext } from '@/lib/auth/session';
import { canSeeTrialBanner, trialBannerFromSnapshot } from '@/lib/billing/trial-banner';
import { loadTenantSubscription } from '@/lib/billing/load-subscription';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';

export const dynamic = 'force-dynamic';

export default async function DefaultLayout({ children }: { children: React.ReactNode }) {
    const access = await getAccessContext();
    if (!access.configured) {
        return <SetupNotice />;
    }
    if (!access.user || !access.account) {
        redirect(loginRedirect(safeNextPath(headers().get('x-dashve-pathname'))));
    }
    const subscription = canSeeTrialBanner(access.account.role) && access.tenant ? await loadTenantSubscription(access.tenant.id) : null;
    const trial = subscription ? trialBannerFromSnapshot(access.account.role, subscription) : null;
    return (
        <OnlineProvider userId={access.user.id} tenantId={access.tenant?.id ?? null}>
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
