import { AgentProfitMapScreen } from '@/components/profit-map/agent-profit-map-screen';
import { ProfitMapScreen } from '@/components/profit-map/profit-map-screen';
import { requireAccess } from '@/lib/auth/session';
import { collectEquipmentTypes, buildProfitMapSnapshot } from '@/lib/profit-map/aggregate';
import { parseProfitMapQuery } from '@/lib/profit-map/query';
import { loadProfitMapSource } from '@/lib/profit-map/queries';
import { tiersFromCostProfile } from '@/lib/profit-map/tiers';
import { Metadata } from 'next';

export const metadata: Metadata = {
    title: 'Profit Map',
};

export const dynamic = 'force-dynamic';

const ProfitMapPage = async ({
    searchParams,
}: {
    searchParams?: { mode?: string; metric?: string; equipment?: string; range?: string; state?: string; agent?: string; view?: string };
}) => {
    const access = await requireAccess('/profit-map');
    if (!access.tenant) {
        return (
            <div className="panel">
                <h1 className="tevu-page-title">Profit Map</h1>
                <p className="mt-2 text-white-dark">Profit Map is stored on a carrier account. This profile does not have an active membership, so nothing is listed here.</p>
            </div>
        );
    }

    const source = await loadProfitMapSource(access.tenant.id);
    if (source.error) {
        return (
            <div className="panel">
                <h1 className="tevu-page-title">Profit Map</h1>
                <p className="mt-2 text-sm text-white-dark">{source.error}</p>
            </div>
        );
    }

    const query = parseProfitMapQuery(searchParams ?? {});
    const loadEquipment = collectEquipmentTypes(source.loads, [source.equipmentHint]);
    const agentEquipment = source.profileEquipment.length > 0 ? source.profileEquipment : loadEquipment;
    const snapshot = buildProfitMapSnapshot({
        companyName: access.tenant.name,
        loads: source.loads,
        query,
        tiers: tiersFromCostProfile(source.costProfile, source.costProfileSaved),
        equipmentTypes: query.view === 'agents' ? agentEquipment : loadEquipment,
        contacts: source.contacts,
    });

    if (query.view === 'agents') {
        return (
            <AgentProfitMapScreen
                initialSnapshot={snapshot}
                loads={source.loads}
                contacts={source.contacts}
                costProfileSaved={source.costProfileSaved}
                costProfile={source.costProfile}
            />
        );
    }

    return <ProfitMapScreen initialSnapshot={snapshot} loads={source.loads} costProfileSaved={source.costProfileSaved} costProfile={source.costProfile} />;
};

export default ProfitMapPage;
