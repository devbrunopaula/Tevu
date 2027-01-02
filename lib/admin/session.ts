import { isPlatformStaffRole, platformHasPermission, type PlatformPermission, type PlatformStaffRole } from '@/lib/admin/permissions';
import { getAccessContext } from '@/lib/auth/session';
import { createClient } from '@/lib/supabase/server';

export type PlatformStaffSession = {
    userId: string;
    email: string;
    name: string;
    role: PlatformStaffRole;
    avatarUrl: string | null;
};

export async function loadPlatformStaff(): Promise<PlatformStaffSession | null> {
    const access = await getAccessContext();
    if (!access.user) {
        return null;
    }
    const supabase = createClient();
    const { data, error } = await supabase.from('platform_staff').select('role, status').eq('user_id', access.user.id).maybeSingle();
    if (error || !data) {
        return null;
    }
    const row = data as { role: string; status: string };
    if (row.status !== 'active' || !isPlatformStaffRole(row.role)) {
        return null;
    }
    return {
        userId: access.user.id,
        email: access.account?.email ?? access.user.email,
        name: access.account?.name ?? access.user.email,
        role: row.role,
        avatarUrl: access.account?.avatarUrl ?? null,
    };
}

export async function requirePlatformStaff(): Promise<PlatformStaffSession> {
    const staff = await loadPlatformStaff();
    if (!staff) {
        throw new Error('forbidden');
    }
    return staff;
}

export async function requirePlatformPermission(permission: PlatformPermission): Promise<PlatformStaffSession> {
    const staff = await requirePlatformStaff();
    if (!platformHasPermission(staff.role, permission)) {
        throw new Error('forbidden');
    }
    return staff;
}

export function staffCan(staff: PlatformStaffSession, permission: PlatformPermission): boolean {
    return platformHasPermission(staff.role, permission);
}
