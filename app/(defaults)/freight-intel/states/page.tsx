import { ProfitMapScreen } from '@/components/profit-map/profit-map-screen';
import { requireAccess } from '@/lib/auth/session';
import { collectEquipmentTypes, buildProfitMapSnapshot } from '@/lib/profit-map/aggregate';
import { parseProfitMapQuery } from '@/lib/profit-map/query';
import { listTruckPositions } from '@/lib/integrations/motive/live';
import { loadProfitMapSource } from '@/lib/profit-map/queries';
import { tiersFromCostProfile } from '@/lib/profit-map/tiers';
import { Metadata } from 'next';

export const metadata: Metadata = {
    title: 'State Profit',
};

export const dynamic = 'force-dynamic';

const StateProfitPage = async ({
    searchParams,
}: {
    searchParams?: { mode?: string; metric?: string; equipment?: string; range?: string; state?: string };
}) => {
    const access = await requireAccess('/freight-intel/states');
    if (!access.tenant) {
        return (
            <div className="panel">
                <h1 className="tevu-page-title">State Profit</h1>
                <p className="mt-2 text-white-dark">State Profit is stored on a carrier account. This profile does not have an active membership.</p>
            </div>
        );
    }
    const source = await loadProfitMapSource(access.tenant.id);
    if (source.error) {
        return (
            <div className="panel">
                <h1 className="tevu-page-title">State Profit</h1>
                <p className="mt-2 text-sm text-white-dark">{source.error}</p>
            </div>
        );
    }
    const query = parseProfitMapQuery({ ...(searchParams ?? {}), view: 'loads' });
    const snapshot = buildProfitMapSnapshot({
        companyName: access.tenant.name,
        loads: source.loads,
        query,
        tiers: tiersFromCostProfile(source.costProfile, source.costProfileSaved),
        equipmentTypes: collectEquipmentTypes(source.loads, [source.equipmentHint]),
        contacts: source.contacts,
    });
    const truckPositions = await listTruckPositions(access.tenant.id);
    return <ProfitMapScreen initialSnapshot={snapshot} loads={source.loads} costProfileSaved={source.costProfileSaved} costProfile={source.costProfile} intelNav truckPositions={truckPositions} />;
};

export default StateProfitPage;
