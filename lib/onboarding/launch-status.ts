import type { SupabaseClient } from '@supabase/supabase-js';
import type { AppRole } from '@/lib/auth/access';
import { cache } from '@/lib/react-cache';

const readLaunchCompleted = cache(async (userId: string, tenantId: string, supabase: SupabaseClient): Promise<boolean> => {
    const { data, error } = await supabase
        .from('tenant_memberships')
        .select('onboarding_launch_completed_at')
        .eq('user_id', userId)
        .eq('tenant_id', tenantId)
        .eq('status', 'active')
        .maybeSingle();
    if (error || !data) {
        return false;
    }
    return Boolean((data as { onboarding_launch_completed_at?: string | null }).onboarding_launch_completed_at);
});

export async function membershipLaunchCompleted(supabase: SupabaseClient, userId: string, tenantId: string | null): Promise<boolean> {
    if (!tenantId) {
        return true;
    }
    return readLaunchCompleted(userId, tenantId, supabase);
}

export function mustCompleteLaunchBeforeApp(role: AppRole, launchCompleted: boolean, pathname: string): boolean {
    if (role !== 'tenant_owner') {
        return false;
    }
    if (launchCompleted) {
        return false;
    }
    const path = pathname.split('?')[0] ?? pathname;
    return path !== '/onboarding/launch';
}