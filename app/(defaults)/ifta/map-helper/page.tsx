import { SmartIftaMapHelper } from '@/components/ifta/smart-ifta-map-helper';
import { listSavedTrips } from '@/lib/ifta/handlers';
import { motiveFeedLocks } from '@/lib/integrations/motive/locks';
import { requireAccess } from '@/lib/auth/session';
import { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
    title: 'Smart IFTA Map Helper',
};

export const dynamic = 'force-dynamic';

const SmartIftaMapHelperPage = async () => {
    const access = await requireAccess('/ifta/map-helper');
    if (!access.tenant || !access.role) {
        return (
            <div className="panel">
                <h2 className="text-lg font-semibold text-black dark:text-white-light">Smart IFTA Map Helper</h2>
                <p className="mt-2 text-white-dark">Link your account to a company to plan fuel stops and IFTA tax.</p>
            </div>
        );
    }

    const { trips, orsConfigured } = await listSavedTrips({ tenantId: access.tenant.id, role: access.role });

    return (
        <div>
            <div className="tevu-page-header">
                <Link href="/fuel" className="tevu-page-back">
                    ← Back to IFTA
                </Link>
                <div>
                    <h1 className="tevu-page-title">Smart IFTA Map Helper</h1>
                    <p className="mt-1 max-w-2xl text-sm text-white-dark">
                        Color-coded truck routes, smart fuel stops, and net-of-tax diesel prices for every state on the trip.
                    </p>
                </div>
            </div>
            <SmartIftaMapHelper trips={trips} orsConfigured={orsConfigured} iftaLocked={(await motiveFeedLocks(access.tenant.id)).ifta} />
        </div>
    );
};

export default SmartIftaMapHelperPage;
