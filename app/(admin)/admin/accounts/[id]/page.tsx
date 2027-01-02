import AccountDetail from '@/components/admin/account-detail';
import { fetchActivity, fetchAdminAccount, fetchAdminAccountUsers, fetchErrorRows, fetchNotes } from '@/lib/admin/queries';
import { requirePlatformStaff } from '@/lib/admin/session';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Account' };
export const dynamic = 'force-dynamic';

export default async function AccountDetailPage({ params, searchParams }: { params: { id: string }; searchParams: { tab?: string; user?: string } }) {
    const staff = await requirePlatformStaff();
    const account = await fetchAdminAccount(params.id);
    if (!account) {
        notFound();
    }
    const [users, activity, notes, errors] = await Promise.all([
        fetchAdminAccountUsers(params.id),
        fetchActivity({ tenantId: params.id }),
        fetchNotes(params.id),
        fetchErrorRows({ tenantId: params.id }),
    ]);
    return <AccountDetail account={account} users={users} activity={activity} notes={notes} errors={errors} role={staff.role} initialTab={searchParams.tab} userFilter={searchParams.user} />;
}
