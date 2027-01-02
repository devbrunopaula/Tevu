import ComingSoon from '@/components/admin/coming-soon';
import { requirePlatformStaff } from '@/lib/admin/session';
import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Bruno AI Control' };
export const dynamic = 'force-dynamic';

export default async function BrunoAiAdminPage() {
    await requirePlatformStaff();
    return <ComingSoon title="Bruno AI Control" />;
}
