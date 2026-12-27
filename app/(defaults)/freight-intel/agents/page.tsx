import { AgentProfitMapScreen } from '@/components/profit-map/agent-profit-map-screen';
import { requireAccess } from '@/lib/auth/session';
import { collectEquipmentTypes, buildProfitMapSnapshot } from '@/lib/profit-map/aggregate';
import { parseProfitMapQuery } from '@/lib/profit-map/query';
import { loadProfitMapSource } from '@/lib/profit-map/queries';
import { tiersFromCostProfile } from '@/lib/profit-map/tiers';
import { Metadata } from 'next';

export const metadata: Metadata = {
    title: 'Agent Profit',
};

export const dynamic = 'force-dynamic';

const AgentProfitPage = async ({
    searchParams,
}: {
    searchParams?: { mode?: string; metric?: string; equipment?: string; range?: string; state?: string; agent?: string };
}) => {
    const access = await requireAccess('/freight-intel/agents');
    if (!access.tenant) {
        return (
            <div className="panel">
                <h1 className="tevu-page-title">Agent Profit</h1>
                <p className="mt-2 text-white-dark">Agent Profit is stored on a carrier account. This profile does not have an active membership.</p>
            </div>
        );
    }
    const source = await loadProfitMapSource(access.tenant.id);
    if (source.error) {
        return (
            <div className="panel">
                <h1 className="tevu-page-title">Agent Profit</h1>
                <p className="mt-2 text-sm text-white-dark">{source.error}</p>
            </div>
        );
    }
    const query = parseProfitMapQuery({ ...(searchParams ?? {}), view: 'agents' });
    const loadEquipment = collectEquipmentTypes(source.loads, [source.equipmentHint]);
    const snapshot = buildProfitMapSnapshot({
        companyName: access.tenant.name,
        loads: source.loads,
        query,
        tiers: tiersFromCostProfile(source.costProfile, source.costProfileSaved),
        equipmentTypes: source.profileEquipment.length > 0 ? source.profileEquipment : loadEquipment,
        contacts: source.contacts,
    });
    return (
        <AgentProfitMapScreen
            initialSnapshot={snapshot}
            loads={source.loads}
            contacts={source.contacts}
            costProfileSaved={source.costProfileSaved}
            costProfile={source.costProfile}
            intelNav
        />
    );
};

export default AgentProfitPage;
