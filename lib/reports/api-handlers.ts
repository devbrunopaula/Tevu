import { apiError } from '@/lib/api/v1/errors';
import { completeGuarded, guardApiRequest } from '@/lib/api/v1-guard';
import type { ApiV1Store } from '@/lib/api/v1/store';
import { buildReportSnapshot, sheetRows } from '@/lib/reports/aggregate';
import { snapshotToCsv } from '@/lib/reports/csv';
import { buildReportPdfBytes } from '@/lib/reports/pdf';
import { parseReportFilters } from '@/lib/reports/query';
import { snapshotToXlsx } from '@/lib/reports/xlsx';
import type { ReportSourceBundle } from '@/lib/reports/types';

export type ReportsApiStore = {
    loadBundle(tenantId: string): Promise<ReportSourceBundle>;
};

export async function handleReportsSummary(request: Request, apiStore: ApiV1Store, reports: ReportsApiStore, now = new Date()): Promise<Response> {
    const auth = await guardApiRequest(request, apiStore, 'reports:read', now);
    if (!auth.ok) {
        return auth.response;
    }
    const bundle = await reports.loadBundle(auth.tenantId);
    if (bundle.tenantId !== auth.tenantId) {
        return completeGuarded(request, apiStore, auth, apiError(404, 'not_found', 'Report not found.'), now);
    }
    const snapshot = buildReportSnapshot(bundle, parseReportFilters(new URL(request.url).searchParams, now), now);
    return completeGuarded(
        request,
        apiStore,
        auth,
        Response.json({
            data: {
                range: snapshot.range,
                kpis: snapshot.kpis,
                settlement: snapshot.weekly.equation,
                has_data: snapshot.hasData,
            },
        }),
        now,
    );
}

export async function handleReportsSheets(request: Request, apiStore: ApiV1Store, reports: ReportsApiStore, now = new Date()): Promise<Response> {
    const auth = await guardApiRequest(request, apiStore, 'reports:read', now);
    if (!auth.ok) {
        return auth.response;
    }
    const bundle = await reports.loadBundle(auth.tenantId);
    if (bundle.tenantId !== auth.tenantId) {
        return completeGuarded(request, apiStore, auth, apiError(404, 'not_found', 'Report not found.'), now);
    }
    const snapshot = buildReportSnapshot(bundle, parseReportFilters(new URL(request.url).searchParams, now), now);
    const table = sheetRows(snapshot);
    return completeGuarded(request, apiStore, auth, Response.json({ data: { sheet: snapshot.filters.sheet, headers: table.headers, rows: table.rows } }), now);
}

export async function handleReportsExport(request: Request, apiStore: ApiV1Store, reports: ReportsApiStore, now = new Date()): Promise<Response> {
    const auth = await guardApiRequest(request, apiStore, 'reports:read', now);
    if (!auth.ok) {
        return auth.response;
    }
    const url = new URL(request.url);
    const bundle = await reports.loadBundle(auth.tenantId);
    if (bundle.tenantId !== auth.tenantId) {
        return completeGuarded(request, apiStore, auth, apiError(404, 'not_found', 'Report not found.'), now);
    }
    const snapshot = buildReportSnapshot(bundle, parseReportFilters(url.searchParams, now), now);
    const format = url.searchParams.get('format') ?? 'csv';
    if (format === 'xlsx') {
        const bytes = snapshotToXlsx(snapshot);
        return completeGuarded(
            request,
            apiStore,
            auth,
            new Response(Uint8Array.from(bytes), { headers: { 'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' } }),
            now,
        );
    }
    if (format === 'pdf') {
        const pdf = await buildReportPdfBytes({ snapshot, paper: url.searchParams.get('paper') === 'a4' ? 'a4' : 'letter' });
        return completeGuarded(request, apiStore, auth, new Response(Uint8Array.from(pdf), { headers: { 'content-type': 'application/pdf' } }), now);
    }
    return completeGuarded(request, apiStore, auth, new Response(snapshotToCsv(snapshot), { headers: { 'content-type': 'text/csv; charset=utf-8' } }), now);
}
