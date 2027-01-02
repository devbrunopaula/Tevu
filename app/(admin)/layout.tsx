import AdminShell from '@/components/admin/admin-shell';
import SetupNotice from '@/components/auth/setup-notice';
import { loadPlatformStaff } from '@/lib/admin/session';
import { loginRedirect, safeNextPath } from '@/lib/auth/access';
import { getAccessContext } from '@/lib/auth/session';
import { createClient } from '@/lib/supabase/server';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';

export const dynamic = 'force-dynamic';

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
    const access = await getAccessContext();
    if (!access.configured) {
        return <SetupNotice />;
    }
    if (!access.user) {
        redirect(loginRedirect(safeNextPath(headers().get('x-dashve-pathname'))));
    }
    const staff = await loadPlatformStaff();
    if (!staff) {
        redirect('/');
    }
    try {
        await createClient().rpc('touch_tenant_last_active');
    } catch {
        // Last-active is best-effort.
    }
    return (
        <AdminShell staff={{ name: staff.name, email: staff.email, role: staff.role }}>
            {children}
        </AdminShell>
    );
}
