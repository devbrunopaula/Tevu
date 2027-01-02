import PlansPanel from '@/components/admin/plans-panel';
import { fetchAdminAccounts } from '@/lib/admin/queries';
import { fetchPlatformCoupons, fetchPlatformPlans } from '@/lib/admin/platform';
import { platformHasPermission } from '@/lib/admin/permissions';
import { requirePlatformStaff } from '@/lib/admin/session';
import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Plans & Pricing' };
export const dynamic = 'force-dynamic';

export default async function PlansPage() {
    const staff = await requirePlatformStaff();
    const [plans, coupons, accounts] = await Promise.all([fetchPlatformPlans(), fetchPlatformCoupons(), fetchAdminAccounts()]);
    const accountCounts = accounts.reduce<Record<string, number>>((counts, account) => {
        counts[account.plan_tier] = (counts[account.plan_tier] ?? 0) + 1;
        return counts;
    }, {});
    return <PlansPanel plans={plans} coupons={coupons} canEdit={platformHasPermission(staff.role, 'settings.manage')} accountCounts={accountCounts} />;
}
