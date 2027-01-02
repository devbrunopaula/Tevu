import AuditTable from '@/components/admin/audit-table';
import { fetchActivity, fetchAdminAccounts } from '@/lib/admin/queries';
import { requirePlatformStaff } from '@/lib/admin/session';
import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Audit Log' };
export const dynamic = 'force-dynamic';

export default async function AuditPage({ searchParams }: { searchParams: { tenant?: string; actor?: string; action?: string; area?: string; actorType?: string } }) {
    await requirePlatformStaff();
    const [rows, accounts] = await Promise.all([
        fetchActivity({
            tenantId: searchParams.tenant,
            actorId: searchParams.actor,
            action: searchParams.action,
            area: searchParams.area,
            actorType: searchParams.actorType,
        }),
        fetchAdminAccounts(),
    ]);
    const names = new Map(accounts.map((account) => [account.id, account.name]));
    return <AuditTable rows={rows.map((row) => ({ ...row, account_name: names.get(String(row.tenant_id ?? '')) ?? null }))} />;
}
