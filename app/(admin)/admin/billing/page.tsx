import BillingRevenue from '@/components/admin/billing-revenue';
import { fetchBillingRevenue } from '@/lib/admin/platform';
import { platformHasPermission } from '@/lib/admin/permissions';
import { requirePlatformStaff } from '@/lib/admin/session';
import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Billing & Revenue' };
export const dynamic = 'force-dynamic';

export default async function BillingPage() {
    const staff = await requirePlatformStaff();
    const data = await fetchBillingRevenue();
    return <BillingRevenue data={data} canEdit={platformHasPermission(staff.role, 'billing.edit')} />;
}
