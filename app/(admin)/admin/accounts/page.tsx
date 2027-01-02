import AccountsTable from '@/components/admin/accounts-table';
import { fetchAdminAccounts } from '@/lib/admin/queries';
import { requirePlatformStaff } from '@/lib/admin/session';
import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Accounts' };
export const dynamic = 'force-dynamic';

export default async function AccountsPage() {
    const staff = await requirePlatformStaff();
    const accounts = await fetchAdminAccounts();
    return <AccountsTable accounts={accounts} role={staff.role} />;
}
