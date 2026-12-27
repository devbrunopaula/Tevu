import { MarketScreen } from '@/components/freight-intel/market-screen';
import { requireAccess } from '@/lib/auth/session';
import { buildMarketSnapshot } from '@/lib/freight-intel/market';
import { loadFreightIntelSource } from '@/lib/freight-intel/queries';
import { Metadata } from 'next';

export const metadata: Metadata = {
    title: 'Market Heat Map',
};

export const dynamic = 'force-dynamic';

const MarketPage = async ({ searchParams }: { searchParams?: { state?: string; equipment?: string } }) => {
    const access = await requireAccess('/freight-intel/market');
    if (!access.tenant) {
        return (
            <div className="panel">
                <h1 className="tevu-page-title">Market Heat Map</h1>
                <p className="mt-2 text-white-dark">Market Heat Map is stored on a carrier account. This profile does not have an active membership.</p>
            </div>
        );
    }
    const source = await loadFreightIntelSource(access.tenant.id);
    if (source.error) {
        return (
            <div className="panel">
                <h1 className="tevu-page-title">Market Heat Map</h1>
                <p className="mt-2 text-sm text-white-dark">{source.error}</p>
            </div>
        );
    }
    const snapshot = buildMarketSnapshot({
        loads: source.loads,
        equipment: searchParams?.equipment,
        selectedState: searchParams?.state ?? 'GA',
        dieselByState: source.dieselByState,
    });
    return <MarketScreen initial={snapshot} loads={source.loads} dieselByState={source.dieselByState} />;
};

export default MarketPage;
