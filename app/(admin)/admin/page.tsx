import AdminDashboardCharts from '@/components/admin/admin-dashboard-charts';
import StatusPill from '@/components/admin/status-pill';
import { fetchDashboardMetrics } from '@/lib/admin/metrics-source';
import { fetchActivity, fetchAdminAccounts, fetchErrorRows } from '@/lib/admin/queries';
import { formatDate, planLabel, sourceLabel } from '@/lib/admin/format';
import { requirePlatformStaff } from '@/lib/admin/session';
import Link from 'next/link';
import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Admin Dashboard' };
export const dynamic = 'force-dynamic';

export default async function AdminDashboardPage() {
    await requirePlatformStaff();
    const [metrics, accounts, activity, errors] = await Promise.all([fetchDashboardMetrics(), fetchAdminAccounts(), fetchActivity({}), fetchErrorRows({})]);
    const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
    const signups = accounts.filter((account) => new Date(account.created_at).getTime() >= weekAgo);
    const attention = accounts.filter((account) => account.status === 'past_due' || account.status === 'deactivated' || (account.status === 'trialing' && account.trial_ends_at && new Date(account.trial_ends_at).getTime() < Date.now() + 3 * 86400000));
    const errorTenants = new Map<string, number>();
    for (const row of errors) {
        const tenantId = typeof row.tenant_id === 'string' ? row.tenant_id : null;
        if (tenantId) {
            errorTenants.set(tenantId, (errorTenants.get(tenantId) ?? 0) + 1);
        }
    }

    return (
        <div className="space-y-[10px]">
            <div className="flex flex-wrap items-center justify-between gap-[10px]">
                <div>
                    <h1 className="text-2xl font-bold text-[#001C56] dark:text-white-light">Admin Dashboard</h1>
                    <p className="text-sm text-white-dark">Platform accounts and billing at a glance.</p>
                </div>
                <Link href="/admin/accounts/new" className="btn btn-primary">
                    Create account
                </Link>
            </div>
            <AdminDashboardCharts metrics={metrics} />
            <div className="panel overflow-x-auto">
                <div className="mb-3 flex items-center justify-between">
                    <h2 className="text-lg font-semibold">New signups · last 7 days</h2>
                    <Link href="/admin/accounts" className="text-sm font-semibold text-primary">
                        View all
                    </Link>
                </div>
                <table className="w-full text-sm">
                    <thead>
                        <tr className="text-left text-white-dark">
                            <th className="py-2">Company</th>
                            <th>Source</th>
                            <th>Plan</th>
                            <th>Signed up</th>
                            <th>Onboarding</th>
                            <th></th>
                        </tr>
                    </thead>
                    <tbody>
                        {signups.length === 0 ? (
                            <tr>
                                <td colSpan={6} className="py-4 text-white-dark">
                                    No signups in the last 7 days.
                                </td>
                            </tr>
                        ) : (
                            signups.map((account) => (
                                <tr key={account.id} className="border-t border-[#e0e6ed]">
                                    <td className="py-2 font-semibold">{account.name}</td>
                                    <td>{sourceLabel(account.signup_source)}</td>
                                    <td>{planLabel(account.plan_tier)}</td>
                                    <td>{formatDate(account.created_at)}</td>
                                    <td>
                                        <span className="rounded-full bg-[#00ab55]/10 px-2 py-0.5 text-xs text-[#00ab55]">Company info</span>
                                    </td>
                                    <td>
                                        <Link href={`/admin/accounts/${account.id}`} className="font-semibold text-primary">
                                            View
                                        </Link>
                                    </td>
                                </tr>
                            ))
                        )}
                    </tbody>
                </table>
            </div>
            <div className="grid gap-[10px] lg:grid-cols-2">
                <div className="panel">
                    <h2 className="mb-3 text-lg font-semibold">Needs attention</h2>
                    <ul className="space-y-2 text-sm">
                        {attention.length === 0 && errorTenants.size === 0 ? <li className="text-white-dark">Nothing needs attention.</li> : null}
                        {attention.map((account) => (
                            <li key={account.id} className="flex items-center justify-between gap-2">
                                <span>
                                    {account.name} · <StatusPill status={account.status} />
                                </span>
                                <Link href={`/admin/accounts/${account.id}`} className="font-semibold text-primary">
                                    Review
                                </Link>
                            </li>
                        ))}
                        {Array.from(errorTenants.entries()).map(([tenantId, count]) => {
                            const account = accounts.find((row) => row.id === tenantId);
                            return (
                                <li key={`err-${tenantId}`} className="flex items-center justify-between gap-2">
                                    <span>
                                        {account?.name ?? 'Account'} · {count} recent error{count === 1 ? '' : 's'}
                                    </span>
                                    <Link href={`/admin/accounts/${tenantId}?tab=errors`} className="font-semibold text-primary">
                                        Errors
                                    </Link>
                                </li>
                            );
                        })}
                    </ul>
                </div>
                <div className="panel">
                    <div className="mb-3 flex items-center justify-between">
                        <h2 className="text-lg font-semibold">Recent activity</h2>
                        <Link href="/admin/audit" className="text-sm font-semibold text-primary">
                            Audit log
                        </Link>
                    </div>
                    <ul className="space-y-2 text-sm">
                        {activity.slice(0, 8).map((row) => (
                            <li key={String(row.id)}>
                                <span className="font-semibold">{String(row.summary)}</span>
                                <span className="block text-xs text-white-dark">{formatDate(String(row.created_at))}</span>
                            </li>
                        ))}
                        {activity.length === 0 ? <li className="text-white-dark">No activity yet.</li> : null}
                    </ul>
                </div>
            </div>
        </div>
    );
}
