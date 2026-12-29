import { IftaWorkspace } from '@/components/ifta/ifta-workspace';
import { requireAccess } from '@/lib/auth/session';
import { loadIftaQuarterReport } from '@/lib/ifta/reports';
import { motiveFeedLocks } from '@/lib/integrations/motive/locks';
import { Metadata } from 'next';

export const metadata: Metadata = { title: 'State Mileage Report' };
export const dynamic = 'force-dynamic';

const StateMileagePage = async () => {
    const access = await requireAccess('/ifta');
    const tenantId = access.tenant?.id;
    const report = tenantId
        ? await loadIftaQuarterReport(tenantId)
        : { quarter: { key: '', year: 0, quarter: 1 as const, start: '', end: '' }, trips: [], milesByState: [], milesByTruck: [], fuelByState: [], filing: [] };
    const locks = tenantId ? await motiveFeedLocks(tenantId) : { ifta: false };
    return <IftaWorkspace title="State Mileage Report" report={report} view="state" iftaLocked={locks.ifta} />;
};

export default StateMileagePage;
