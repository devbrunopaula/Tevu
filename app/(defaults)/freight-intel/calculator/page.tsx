import { CalculatorScreen } from '@/components/freight-intel/calculator-screen';
import { requireAccess } from '@/lib/auth/session';
import { lastDeliveredDropoff } from '@/lib/freight-intel/deadhead-from';
import { buildInOutSnapshot } from '@/lib/freight-intel/in-out';
import { loadFreightIntelSource } from '@/lib/freight-intel/queries';
import { listDriverHos } from '@/lib/integrations/motive/live';
import { Metadata } from 'next';

export const metadata: Metadata = {
    title: 'Load Calculator',
};

export const dynamic = 'force-dynamic';

const CalculatorPage = async () => {
    const access = await requireAccess('/freight-intel/calculator');
    if (!access.tenant) {
        return (
            <div className="panel">
                <h1 className="tevu-page-title">Load Calculator</h1>
                <p className="mt-2 text-white-dark">Freight Intel is stored on a carrier account. This profile does not have an active membership.</p>
            </div>
        );
    }
    const source = await loadFreightIntelSource(access.tenant.id);
    if (source.error) {
        return (
            <div className="panel">
                <h1 className="tevu-page-title">Load Calculator</h1>
                <p className="mt-2 text-sm text-white-dark">{source.error}</p>
            </div>
        );
    }
    const snapshot = buildInOutSnapshot({
        companyName: access.tenant.name,
        loads: source.loads,
        cpm: source.rates.cpm,
        targetRpm: source.rates.targetRatePerMile,
    });
    return (
        <CalculatorScreen
            rates={source.rates}
            loads={source.loads}
            inOutStates={snapshot.states}
            initialDeadheadFrom={lastDeliveredDropoff(source.loads)}
            remainingDriveHours={(await listDriverHos(access.tenant.id))[0]?.driveHours ?? null}
        />
    );
};

export default CalculatorPage;
