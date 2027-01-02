'use client';

import { resolveRoleTier, type AppRole } from '@/lib/auth/access';
import { resolveAuthenticatedEntryPath } from '@/lib/auth/onboarding-resume';
import { loadOnboardingDraftForUser } from '@/lib/onboarding/draft-server';
import type { SupabaseClient } from '@supabase/supabase-js';

async function readLaunchCompleted(supabase: SupabaseClient, userId: string, tenantId: string | null): Promise<boolean> {
    if (!tenantId) {
        return true;
    }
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
}

/** Role + launch state from Supabase for post-sign-in navigation. */
export async function resolveClientSignInRedirect(
    supabase: SupabaseClient,
    userId: string,
    options: {
        isPlatformSuperAdmin: boolean;
        nextPath: string | null | undefined;
        emailVerified: boolean;
        userEmail?: string | null;
    },
): Promise<string> {
    const [memberships, profile] = await Promise.all([
        supabase.from('tenant_memberships').select('tenant_id, role, status').eq('user_id', userId).eq('status', 'active'),
        supabase.from('user_profiles').select('active_tenant_id').eq('id', userId).maybeSingle(),
    ]);

    const activeRoles = ((memberships.data as Array<{ role: string }> | null) ?? []).map((row) => row.role);
    const role: AppRole = options.isPlatformSuperAdmin
        ? 'platform_super_admin'
        : resolveRoleTier({ isPlatformSuperAdmin: false, activeRoles });

    const preferredTenantId = (profile.data as { active_tenant_id?: string | null } | null)?.active_tenant_id ?? null;
    const membershipRows = (memberships.data as Array<{ tenant_id: string; role: string }> | null) ?? [];
    const tenantId =
        preferredTenantId && membershipRows.some((row) => row.tenant_id === preferredTenantId)
            ? preferredTenantId
            : membershipRows[0]?.tenant_id ?? null;

    const onboardingLaunchCompleted = role === 'tenant_owner' ? await readLaunchCompleted(supabase, userId, tenantId) : true;
    const draft = role === 'unassigned' ? await loadOnboardingDraftForUser(supabase, userId) : null;

    return resolveAuthenticatedEntryPath({
        nextPath: options.nextPath,
        role,
        emailVerified: options.emailVerified,
        onboardingLaunchCompleted,
        userEmail: options.userEmail,
        onboardingDraft: draft,
    });
}