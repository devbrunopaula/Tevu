import { IftaWorkspace } from '@/components/ifta/ifta-workspace';
import { requireAccess } from '@/lib/auth/session';
import { loadIftaQuarterReport } from '@/lib/ifta/reports';
import { motiveFeedLocks } from '@/lib/integrations/motive/locks';
import { Metadata } from 'next';

export const metadata: Metadata = { title: 'IFTA Report' };
export const dynamic = 'force-dynamic';

const emptyReport = {
    quarter: { key: '', year: 0, quarter: 1 as const, start: '', end: '' },
    trips: [],
    milesByState: [],
    milesByTruck: [],
    fuelByState: [],
    filing: [],
};

const IftaReportPage = async () => {
    const access = await requireAccess('/ifta');
    const tenantId = access.tenant?.id;
    const report = tenantId ? await loadIftaQuarterReport(tenantId) : emptyReport;
    const locks = tenantId ? await motiveFeedLocks(tenantId) : { ifta: false };
    return <IftaWorkspace title="IFTA Report" report={report} view="report" iftaLocked={locks.ifta} />;
};

export default IftaReportPage;
