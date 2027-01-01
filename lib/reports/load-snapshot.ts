import type { AppRole } from '@/lib/auth/access';
import { buildReportSnapshot } from '@/lib/reports/aggregate';
import { loadReportSourceBundle } from '@/lib/reports/queries';
import { parseReportFilters } from '@/lib/reports/query';
import type { ReportSnapshot } from '@/lib/reports/types';

export async function loadTenantReportSnapshot(input: {
    tenantId: string;
    companyName: string;
    role: AppRole;
    userId: string;
    search: URLSearchParams | Record<string, string | string[] | undefined>;
    now?: Date;
}): Promise<ReportSnapshot> {
    const filters = parseReportFilters(input.search, input.now);
    const bundle = await loadReportSourceBundle({
        tenantId: input.tenantId,
        companyName: input.companyName,
        role: input.role,
        userId: input.userId,
    });
    return buildReportSnapshot(bundle, filters, input.now);
}
