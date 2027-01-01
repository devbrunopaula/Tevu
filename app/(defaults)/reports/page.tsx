import { ReportsBoard, ReportsDenied } from '@/components/reports/reports-board';
import { canSeeCompanyReports } from '@/lib/reports/access';
import { loadTenantReportSnapshot } from '@/lib/reports/load-snapshot';
import { requireAccess } from '@/lib/auth/session';
import React from 'react';

export const dynamic = 'force-dynamic';

export default async function ReportsPage({ searchParams }: { searchParams: Record<string, string | string[] | undefined> }) {
    const access = await requireAccess('/reports');
    if (!canSeeCompanyReports(access.role)) {
        return <ReportsDenied />;
    }
    if (!access.tenant) {
        return (
            <ReportsBoard
                snapshot={await emptySnapshot(searchParams)}
                userId={access.user.id}
                tenantId=""
            />
        );
    }
    const snapshot = await loadTenantReportSnapshot({
        tenantId: access.tenant.id,
        companyName: access.tenant.name,
        role: access.role,
        userId: access.user.id,
        search: searchParams,
    });
    return <ReportsBoard snapshot={snapshot} userId={access.user.id} tenantId={access.tenant.id} />;
}

async function emptySnapshot(searchParams: Record<string, string | string[] | undefined>) {
    const { buildReportSnapshot } = await import('@/lib/reports/aggregate');
    const { parseReportFilters } = await import('@/lib/reports/query');
    return buildReportSnapshot(
        {
            tenantId: '',
            companyName: 'Your company',
            loads: [],
            settlements: [],
            fuel: [],
            maintenance: [],
            costPerMile: 0,
            driverPayPerMile: 0,
            truckCostPerMile: 0,
        },
        parseReportFilters(searchParams),
    );
}
