import type { SupabaseClient, User } from '@supabase/supabase-js';
import { isOwnAvatarPath, isProfileLanguage, type ProfileLanguage } from '@/lib/account/settings';
import { pickActiveMembership, resolveRoleTier, type AppRole } from '@/lib/auth/access';
import { layoutFromRow, type LayoutPreferences } from '@/lib/theme/layout';
import { isThemePreference, type ThemePreference } from '@/lib/theme/preference';

export type LoadedAccount = {
    role: AppRole;
    name: string;
    email: string;
    tenant: { id: string; name: string; slug: string } | null;
    /** True when the chosen workspace is waiting for platform approval. */
    pendingApproval?: boolean;
    theme: ThemePreference | null;
    avatarPath: string | null;
    hideLeftNav: boolean;
    language: ProfileLanguage;
    layout: LayoutPreferences;
};

type ProfileRow = {
    email: string | null;
    full_name: string | null;
    display_name: string | null;
    active_tenant_id: string | null;
    is_platform_super_admin: boolean;
    theme: string | null;
    avatar_path: string | null;
    hide_left_nav: boolean | null;
    language: string | null;
    navigation_position: string | null;
    layout_style: string | null;
    direction: string | null;
    navbar_type: string | null;
    router_transition: string | null;
};

type MembershipRow = {
    tenant_id: string;
    role: string;
    status: string;
};

type TenantRow = {
    id: string;
    name: string;
    slug: string;
};

function displayName(user: User, profile: ProfileRow | null, email: string): string {
    const chosen = profile?.display_name?.trim() || profile?.full_name?.trim() || '';
    if (chosen) {
        return chosen;
    }
    const metadataName = user.user_metadata?.full_name;
    if (typeof metadataName === 'string' && metadataName.trim()) {
        return metadataName.trim();
    }
    return email;
}

function profileShell(userId: string, profile: ProfileRow | null): Pick<LoadedAccount, 'avatarPath' | 'hideLeftNav' | 'language' | 'layout'> {
    const avatarPath = typeof profile?.avatar_path === 'string' ? profile.avatar_path : null;
    return {
        avatarPath: isOwnAvatarPath(userId, avatarPath) ? avatarPath : null,
        hideLeftNav: profile?.hide_left_nav === true,
        language: isProfileLanguage(profile?.language) ? profile.language : 'en',
        layout: layoutFromRow(profile),
    };
}

function unassignedAccount(user: User): LoadedAccount {
    const email = user.email?.trim() || 'Signed in';
    return {
        role: 'unassigned',
        name: displayName(user, null, email),
        email,
        tenant: null,
        theme: null,
        ...profileShell(user.id, null),
    };
}

function savedTheme(profile: ProfileRow | null): ThemePreference | null {
    return isThemePreference(profile?.theme) ? profile.theme : null;
}

export async function loadAccount(supabase: SupabaseClient, user: User): Promise<LoadedAccount> {
    const [profileResult, membershipResult, staffResult] = await Promise.all([
        supabase
            .from('user_profiles')
            .select(
                'email, full_name, display_name, active_tenant_id, is_platform_super_admin, theme, avatar_path, hide_left_nav, language, navigation_position, layout_style, direction, navbar_type, router_transition',
            )
            .eq('id', user.id)
            .maybeSingle(),
        supabase.from('tenant_memberships').select('tenant_id, role, status').eq('user_id', user.id).eq('status', 'active'),
        supabase.from('platform_staff').select('role, status').eq('user_id', user.id).maybeSingle(),
    ]);

    if (profileResult.error) {
        return unassignedAccount(user);
    }

    const profile = (profileResult.data as ProfileRow | null) ?? null;
    const email = profile?.email?.trim() || user.email?.trim() || 'Signed in';

    const staff = staffResult.error ? null : ((staffResult.data as { role?: string; status?: string } | null) ?? null);
    if (profile?.is_platform_super_admin || (staff?.status === 'active' && staff.role)) {
        return {
            role: resolveRoleTier({ isPlatformSuperAdmin: true, activeRoles: [] }),
            name: displayName(user, profile, email),
            email,
            tenant: null,
            theme: savedTheme(profile),
            ...profileShell(user.id, profile),
        };
    }

    if (membershipResult.error) {
        return unassignedAccount(user);
    }

    const memberships = ((membershipResult.data as MembershipRow[] | null) ?? []).map((row) => ({
        tenantId: row.tenant_id,
        role: row.role,
        status: row.status,
    }));
    let chosen = pickActiveMembership(memberships);
    const preferredTenantId = profile?.active_tenant_id ?? null;
    if (preferredTenantId) {
        const preferred = pickActiveMembership(memberships.filter((row) => row.tenantId === preferredTenantId));
        if (preferred) {
            chosen = preferred;
        }
    }
    const role = resolveRoleTier({
        isPlatformSuperAdmin: false,
        activeRoles: chosen ? [chosen.role] : [],
    });

    if (!chosen) {
        return {
            role,
            name: displayName(user, profile, email),
            email,
            tenant: null,
            theme: savedTheme(profile),
            ...profileShell(user.id, profile),
        };
    }

    const tenantResult = await supabase.from('tenants').select('id, name, slug, status').eq('id', chosen.tenantId).maybeSingle();
    const tenant = (tenantResult.data as (TenantRow & { status?: string }) | null) ?? null;
    if (tenant?.status === 'deactivated' || tenant?.status === 'suspended' || tenant?.status === 'canceled' || tenant?.status === 'pending') {
        return {
            role: 'unassigned',
            name: displayName(user, profile, email),
            email,
            tenant: null,
            pendingApproval: tenant.status === 'pending',
            theme: savedTheme(profile),
            ...profileShell(user.id, profile),
        };
    }

    return {
        role,
        name: displayName(user, profile, email),
        email,
        tenant: {
            id: chosen.tenantId,
            name: tenant?.name ?? 'Unavailable',
            slug: tenant?.slug ?? '',
        },
        theme: savedTheme(profile),
        ...profileShell(user.id, profile),
    };
}
