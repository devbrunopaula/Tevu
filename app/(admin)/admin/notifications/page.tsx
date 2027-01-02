import NotificationsPanel from '@/components/admin/notifications-panel';
import { fetchAdminNotifications } from '@/lib/admin/platform';
import { requirePlatformStaff } from '@/lib/admin/session';
import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Notifications' };
export const dynamic = 'force-dynamic';

export default async function NotificationsPage() {
    await requirePlatformStaff();
    const rows = await fetchAdminNotifications();
    return <NotificationsPanel rows={rows} />;
}
