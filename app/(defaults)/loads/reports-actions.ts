'use server';

import { canAccessPath, type AppRole } from '@/lib/auth/access';
import { getAccessContext } from '@/lib/auth/session';
import { getTenantCostProfile, getTenantTruckUnitLabel } from '@/lib/cost-profile/queries';
import { listTenantFuelPurchases } from '@/lib/fuel/queries';
import { canSeeLoadsReports, reportsExportDeniedMessage } from '@/lib/loads/navigation';
import { listTenantLoads } from '@/lib/loads/queries';
import {
    REPORTS_COLUMNS,
    buildReportsSnapshot,
    matchingReportsPreset,
    reportsCsv,
    reportsCsvFilename,
    reportsRangeForSelection,
    reportsRangeLabel,
    type ReportsColumnId,
} from '@/lib/loads/reports';

export type ExportLoadsReportsResult = { ok: true; csv: string; filename: string } | { ok: false; error: string };

export async function exportLoadsReportsCsv(input: { fromIso: string; toIso: string; columns?: readonly string[] }): Promise<ExportLoadsReportsResult> {
    const access = await getAccessContext();
    if (!access.configured) {
        return { ok: false, error: 'Reports are not available yet.' };
    }
    if (!access.user || !access.role) {
        return { ok: false, error: 'Sign in to export reports.' };
    }
    const denied = reportsExportDeniedMessage(access.role as AppRole);
    if (denied) {
        return { ok: false, error: denied };
    }
    if (!canSeeLoadsReports(access.role) || !canAccessPath(access.role, '/loads')) {
        return { ok: false, error: 'Reports are not available for this account.' };
    }
    if (!access.tenant) {
        return { ok: false, error: 'Reports are stored on a carrier account.' };
    }

    const fromIso = typeof input.fromIso === 'string' ? input.fromIso : '';
    const toIso = typeof input.toIso === 'string' ? input.toIso : '';
    const now = new Date();
    const range = reportsRangeForSelection('custom', fromIso, toIso, now);
    const columns = (input.columns ?? REPORTS_COLUMNS).filter((id): id is ReportsColumnId => (REPORTS_COLUMNS as readonly string[]).includes(id));

    const [listed, purchases, costProfile, fallbackTruckUnit] = await Promise.all([
        listTenantLoads(access.tenant.id),
        listTenantFuelPurchases(access.tenant.id),
        getTenantCostProfile(access.tenant.id),
        getTenantTruckUnitLabel(access.tenant.id),
    ]);
    if (listed.error) {
        return { ok: false, error: 'Load reports are not available yet.' };
    }

    const snapshot = buildReportsSnapshot({
        loads: listed.loads,
        purchases,
        costProfile,
        fallbackTruckUnit,
        range,
        rangeLabel: reportsRangeLabel(matchingReportsPreset(range.startIso, range.endIso, now)),
    });
    return {
        ok: true,
        csv: reportsCsv(snapshot.rows, snapshot.totals, columns.length > 0 ? columns : REPORTS_COLUMNS),
        filename: reportsCsvFilename(range),
    };
}
