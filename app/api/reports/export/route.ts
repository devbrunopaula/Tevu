import { getAccessContext } from '@/lib/auth/session';
import { buildExportResponse, parseExportFormat } from '@/lib/reports/export';
import { loadTenantReportSnapshot } from '@/lib/reports/load-snapshot';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
    const access = await getAccessContext();
    if (!access.configured) {
        return Response.json({ error: 'Reports are not available yet.' }, { status: 503 });
    }
    if (!access.user || !access.role) {
        return Response.json({ error: 'Sign in to export reports.' }, { status: 401 });
    }
    if (!access.tenant) {
        return Response.json({ error: 'Reports are stored on a carrier account.' }, { status: 403 });
    }
    const url = new URL(request.url);
    const format = parseExportFormat(url.searchParams.get('format'));
    if (!format) {
        return Response.json({ error: 'Choose csv, xlsx, or pdf.' }, { status: 400 });
    }
    const snapshot = await loadTenantReportSnapshot({
        tenantId: access.tenant.id,
        companyName: access.tenant.name,
        role: access.role,
        userId: access.user.id,
        search: url.searchParams,
    });
    return buildExportResponse({
        role: access.role,
        snapshot,
        format,
        includeAll: url.searchParams.get('include') === 'all',
        paper: url.searchParams.get('paper') === 'a4' ? 'a4' : 'letter',
        tenantId: access.tenant.id,
    });
}
