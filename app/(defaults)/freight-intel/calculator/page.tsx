import { CalculatorScreen } from '@/components/freight-intel/calculator-screen';
import { requireAccess } from '@/lib/auth/session';
import { buildInOutSnapshot } from '@/lib/freight-intel/in-out';
import { loadFreightIntelSource } from '@/lib/freight-intel/queries';
import { Metadata } from 'next';

export const metadata: Metadata = {
    title: 'Book This Load?',
};

export const dynamic = 'force-dynamic';

const CalculatorPage = async ({ searchParams }: { searchParams?: { sample?: string } }) => {
    const access = await requireAccess('/freight-intel/calculator');
    if (!access.tenant) {
        return (
            <div className="panel">
                <h1 className="tevu-page-title">Book This Load?</h1>
                <p className="mt-2 text-white-dark">Freight Intel is stored on a carrier account. This profile does not have an active membership.</p>
            </div>
        );
    }
    const source = await loadFreightIntelSource(access.tenant.id);
    if (source.error) {
        return (
            <div className="panel">
                <h1 className="tevu-page-title">Book This Load?</h1>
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
            initialSample={searchParams?.sample === 'good' ? 'good' : 'pass'}
        />
    );
};

export default CalculatorPage;
