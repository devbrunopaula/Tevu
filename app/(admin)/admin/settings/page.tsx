import SettingsPanel from '@/components/admin/settings-panel';
import { fetchPendingAccounts, fetchPlatformSettings } from '@/lib/admin/platform';
import { platformHasPermission } from '@/lib/admin/permissions';
import { requirePlatformStaff } from '@/lib/admin/session';
import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Platform Settings' };
export const dynamic = 'force-dynamic';

export default async function SettingsPage() {
    const staff = await requirePlatformStaff();
    const [settings, pending] = await Promise.all([fetchPlatformSettings(), fetchPendingAccounts()]);
    return <SettingsPanel settings={settings} pending={pending} canEdit={platformHasPermission(staff.role, 'settings.manage')} />;
}
