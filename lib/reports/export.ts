import { canSeeCompanyReports, reportsDeniedMessage } from '@/lib/reports/access';
import { snapshotToCsv, csvFilename } from '@/lib/reports/csv';
import { buildReportPdfBytes, pdfFilename, type ReportPdfPaper } from '@/lib/reports/pdf';
import { loadCompanyLogoBytes } from '@/lib/reports/queries';
import { snapshotToXlsx, xlsxFilename } from '@/lib/reports/xlsx';
import type { ReportSnapshot } from '@/lib/reports/types';
import type { AppRole } from '@/lib/auth/access';

export type ExportFormat = 'csv' | 'xlsx' | 'pdf';

export function parseExportFormat(value: string | null): ExportFormat | null {
    if (value === 'csv' || value === 'xlsx' || value === 'pdf') {
        return value;
    }
    return null;
}

export async function buildExportResponse(input: {
    role: AppRole | null;
    snapshot: ReportSnapshot;
    format: ExportFormat;
    includeAll: boolean;
    paper: ReportPdfPaper;
    tenantId: string | null;
}): Promise<Response> {
    const denied = reportsDeniedMessage(input.role);
    if (denied || !canSeeCompanyReports(input.role)) {
        return Response.json({ error: denied ?? 'Reports are not available for this account.' }, { status: 403 });
    }
    if (input.format === 'csv') {
        const csv = snapshotToCsv(input.snapshot, input.snapshot.filters.sheet);
        return new Response(csv, {
            headers: {
                'content-type': 'text/csv; charset=utf-8',
                'content-disposition': `attachment; filename="${csvFilename(input.snapshot)}"`,
            },
        });
    }
    if (input.format === 'xlsx') {
        const bytes = snapshotToXlsx(input.snapshot);
        return new Response(Uint8Array.from(bytes), {
            headers: {
                'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                'content-disposition': `attachment; filename="${xlsxFilename(input.snapshot)}"`,
            },
        });
    }
    const logoBytes = input.tenantId ? await loadCompanyLogoBytes(input.tenantId) : null;
    const pdf = await buildReportPdfBytes({
        snapshot: input.snapshot,
        paper: input.paper,
        logoBytes,
        includeAllTabs: input.includeAll,
    });
    return new Response(Uint8Array.from(pdf), {
        headers: {
            'content-type': 'application/pdf',
            'content-disposition': `attachment; filename="${pdfFilename(input.snapshot, input.paper)}"`,
        },
    });
}
