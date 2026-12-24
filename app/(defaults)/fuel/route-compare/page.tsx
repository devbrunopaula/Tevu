import { RouteComparePanel } from '@/components/fuel/route-compare-panel';
import { listSavedTrips } from '@/lib/ifta/handlers';
import { requireAccess } from '@/lib/auth/session';
import { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
    title: 'Route comparison',
};

export const dynamic = 'force-dynamic';

const RouteComparePage = async () => {
    const access = await requireAccess('/fuel');
    if (!access.tenant || !access.role) {
        return (
            <div className="panel">
                <h2 className="text-lg font-semibold text-black dark:text-white-light">Route comparison</h2>
                <p className="mt-2 text-white-dark">Link your account to a company to compare saved trips.</p>
            </div>
        );
    }

    const { trips, orsConfigured } = await listSavedTrips({ tenantId: access.tenant.id, role: access.role });

    return (
        <div>
            <div className="tevu-page-header">
                <Link href="/fuel" className="tevu-page-back">
                    ← Back to Fuel
                </Link>
                <div>
                    <h1 className="tevu-page-title">Direct vs multi-stop routes</h1>
                    <p className="mt-1 max-w-2xl text-sm text-white-dark">
                        Compare heavy-truck mileage for the same saved trip — straight through vs visiting every stop — with a state-by-state
                        breakdown for quarterly fuel tax reporting.
                    </p>
                </div>
            </div>
            <RouteComparePanel initialTrips={trips} orsConfigured={orsConfigured} />
        </div>
    );
};

export default RouteComparePage;