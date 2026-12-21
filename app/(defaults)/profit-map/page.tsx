import FleetProfitMapPage from '@/components/dashboard/fleet-overview/fleet-profit-map-page';
import { requireAccess } from '@/lib/auth/session';
import { loadFleetOverview } from '@/lib/fleet-overview/queries';
import { Metadata } from 'next';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: 'Profit Map' };

const ProfitMap = async ({ searchParams }: { searchParams?: { state?: string } }) => {
    const access = await requireAccess('/profit-map');
    const overview = access.tenant ? await loadFleetOverview(access.tenant.id) : null;
    const requested = (searchParams?.state ?? '').trim().toUpperCase();
    const selectedState = /^[A-Z]{2}$/.test(requested) ? requested : null;

    return <FleetProfitMapPage stateProfit={overview?.metrics.stateProfit ?? []} selectedState={selectedState} error={overview?.error ?? null} hasCompany={Boolean(access.tenant)} />;
};

export default ProfitMap;
