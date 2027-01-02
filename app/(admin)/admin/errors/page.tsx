import ErrorLogTable from '@/components/admin/error-log-table';
import { fetchErrorGroups, fetchErrorRows } from '@/lib/admin/queries';
import { requirePlatformStaff } from '@/lib/admin/session';
import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Error Log' };
export const dynamic = 'force-dynamic';

export default async function ErrorsPage({ searchParams }: { searchParams: { requestId?: string; tenant?: string; user?: string } }) {
    const staff = await requirePlatformStaff();
    const [rows, groups] = await Promise.all([
        fetchErrorRows({ requestId: searchParams.requestId, tenantId: searchParams.tenant, userId: searchParams.user }),
        fetchErrorGroups(),
    ]);
    return <ErrorLogTable rows={rows} groups={groups} role={staff.role} initialRequestId={searchParams.requestId} />;
}
