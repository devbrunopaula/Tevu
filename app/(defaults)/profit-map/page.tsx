import FleetMiniProfitMap from '@/components/dashboard/fleet-overview/fleet-mini-profit-map';
import { requireAccess } from '@/lib/auth/session';
import { loadFleetOverview } from '@/lib/fleet-overview/queries';
import { Metadata } from 'next';
import Link from 'next/link';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: 'Profit Map' };

const ProfitMap = async ({ searchParams }: { searchParams?: { state?: string } }) => {
    const access = await requireAccess('/profit-map');
    const overview = access.tenant ? await loadFleetOverview(access.tenant.id) : null;
    const requested = (searchParams?.state ?? '').trim().toUpperCase();
    const selectedState = /^[A-Z]{2}$/.test(requested) ? requested : null;
    const states = overview?.metrics.stateProfits ?? [];
    const selected = states.find((state) => state.code === selectedState) ?? null;

    return (
        <div className="pt-5">
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                <div>
                    <h5 className="text-lg font-semibold text-black dark:text-white-light">Profit Map</h5>
                    <p className="mt-1 text-sm text-[#888ea8]">
                        {selected ? `${selected.code} · ${selected.loadCount} ${selected.loadCount === 1 ? 'load' : 'loads'}` : selectedState ? `No loads in ${selectedState}` : 'Profit by state'}
                    </p>
                </div>
                <Link href="/" className="btn btn-outline-primary btn-sm">
                    Back to dashboard
                </Link>
            </div>
            {!access.tenant ? <p className="mb-4 text-sm text-white-dark">Your profit map uses live load data for an active company membership.</p> : null}
            {overview?.error ? <p className="mb-4 text-sm text-danger">{overview.error}</p> : null}
            <FleetMiniProfitMap states={states} />
        </div>
    );
};

export default ProfitMap;
