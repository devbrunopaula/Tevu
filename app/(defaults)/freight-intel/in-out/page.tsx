import { InOutScreen } from '@/components/freight-intel/in-out-screen';
import { requireAccess } from '@/lib/auth/session';
import { buildInOutSnapshot } from '@/lib/freight-intel/in-out';
import { loadFreightIntelSource } from '@/lib/freight-intel/queries';
import { Metadata } from 'next';

export const metadata: Metadata = {
    title: 'In & Out States',
};

export const dynamic = 'force-dynamic';

const InOutPage = async ({ searchParams }: { searchParams?: { state?: string } }) => {
    const access = await requireAccess('/freight-intel/in-out');
    if (!access.tenant) {
        return (
            <div className="panel">
                <h1 className="tevu-page-title">In & Out States</h1>
                <p className="mt-2 text-white-dark">In & Out States is stored on a carrier account. This profile does not have an active membership.</p>
            </div>
        );
    }
    const source = await loadFreightIntelSource(access.tenant.id);
    if (source.error) {
        return (
            <div className="panel">
                <h1 className="tevu-page-title">In & Out States</h1>
                <p className="mt-2 text-sm text-white-dark">{source.error}</p>
            </div>
        );
    }
    const snapshot = buildInOutSnapshot({
        companyName: access.tenant.name,
        loads: source.loads,
        selectedState: searchParams?.state ?? null,
        cpm: source.rates.cpm,
        targetRpm: source.rates.targetRatePerMile,
    });
    return <InOutScreen initial={snapshot} loads={source.loads} cpm={source.rates.cpm} targetRpm={source.rates.targetRatePerMile} />;
};

export default InOutPage;
