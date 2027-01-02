import AuditTable from '@/components/admin/audit-table';
import { fetchActivity } from '@/lib/admin/queries';
import { requirePlatformStaff } from '@/lib/admin/session';
import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Audit Log' };
export const dynamic = 'force-dynamic';

export default async function AuditPage({ searchParams }: { searchParams: { tenant?: string; actor?: string; action?: string; area?: string; actorType?: string } }) {
    await requirePlatformStaff();
    const rows = await fetchActivity({
        tenantId: searchParams.tenant,
        actorId: searchParams.actor,
        action: searchParams.action,
        area: searchParams.area,
        actorType: searchParams.actorType,
    });
    return <AuditTable rows={rows} />;
}
