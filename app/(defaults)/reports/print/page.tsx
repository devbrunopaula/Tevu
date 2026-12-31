import { ReportsDenied } from '@/components/reports/reports-board';
import { ReportsPrintView } from '@/components/reports/reports-print-view';
import { signedCompanyLogoUrl } from '@/lib/account/company-logo-url';
import { canSeeCompanyReports } from '@/lib/reports/access';
import { loadTenantReportSnapshot } from '@/lib/reports/load-snapshot';
import { requireAccess } from '@/lib/auth/session';
import { createClient } from '@/lib/supabase/server';
import React from 'react';

export const dynamic = 'force-dynamic';

export default async function ReportsPrintPage({ searchParams }: { searchParams: Record<string, string | string[] | undefined> }) {
    const access = await requireAccess('/reports');
    if (!canSeeCompanyReports(access.role)) {
        return <ReportsDenied />;
    }
    if (!access.tenant) {
        return <ReportsDenied />;
    }
    const snapshot = await loadTenantReportSnapshot({
        tenantId: access.tenant.id,
        companyName: access.tenant.name,
        role: access.role,
        userId: access.user.id,
        search: searchParams,
    });
    let logoUrl: string | null = null;
    try {
        const supabase = createClient();
        const { data } = await supabase.from('tenant_truck_setup').select('logo_path').eq('tenant_id', access.tenant.id).maybeSingle();
        logoUrl = await signedCompanyLogoUrl(access.tenant.id, (data as { logo_path?: string | null } | null)?.logo_path ?? null);
    } catch {
        logoUrl = null;
    }
    return <ReportsPrintView snapshot={snapshot} logoUrl={logoUrl} />;
}
