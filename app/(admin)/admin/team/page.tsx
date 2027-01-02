import TeamPanel from '@/components/admin/team-panel';
import { fetchStaff, fetchStaffInvites } from '@/lib/admin/queries';
import { requirePlatformStaff } from '@/lib/admin/session';
import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Admin Team' };
export const dynamic = 'force-dynamic';

export default async function TeamPage() {
    const staff = await requirePlatformStaff();
    const [rows, invites] = await Promise.all([fetchStaff(), fetchStaffInvites()]);
    return <TeamPanel staff={rows} invites={invites} role={staff.role} currentUserId={staff.userId} />;
}
