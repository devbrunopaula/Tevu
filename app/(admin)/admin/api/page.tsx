import ComingSoon from '@/components/admin/coming-soon';
import { requirePlatformStaff } from '@/lib/admin/session';
import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'API Controls' };
export const dynamic = 'force-dynamic';

export default async function AdminApiPage() {
    await requirePlatformStaff();
    return <ComingSoon title="API Controls" />;
}
