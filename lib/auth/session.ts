import { cache } from 'react';
import { redirect } from 'next/navigation';
import { decideAccess, loginRedirect, roleLabel, safeNextPath, type AccountSummary, type AppRole } from '@/lib/auth/access';
import { loadAccount } from '@/lib/auth/account';
import { getSupabaseEnv } from '@/lib/supabase/env';
import { createClient } from '@/lib/supabase/server';
import type { ThemePreference } from '@/lib/theme/preference';

export type AccessContext = {
    configured: boolean;
    user: { id: string; email: string } | null;
    role: AppRole | null;
    account: AccountSummary | null;
    tenant: { id: string; name: string; slug: string } | null;
    theme: ThemePreference | null;
};

export type ResolvedAccess = {
    configured: true;
    user: { id: string; email: string };
    role: AppRole;
    account: AccountSummary;
    tenant: { id: string; name: string; slug: string } | null;
    theme: ThemePreference | null;
};

function avatarUrl(metadata: unknown): string | null {
    if (!metadata || typeof metadata !== 'object') {
        return null;
    }
    const record = metadata as Record<string, unknown>;
    const candidate = record.avatar_url ?? record.picture;
    if (typeof candidate !== 'string') {
        return null;
    }
    const trimmed = candidate.trim();
    return /^https?:\/\//i.test(trimmed) ? trimmed : null;
}

const signedOut = (): AccessContext => ({
    configured: true,
    user: null,
    role: null,
    account: null,
    tenant: null,
    theme: null,
});

export const getAccessContext = cache(async (): Promise<AccessContext> => {
    if (!getSupabaseEnv()) {
        return {
            configured: false,
            user: null,
            role: null,
            account: null,
            tenant: null,
            theme: null,
        };
    }

    try {
        const supabase = createClient();
        const { data, error } = await supabase.auth.getUser();
        if (error || !data.user) {
            return signedOut();
        }

        const loaded = await loadAccount(supabase, data.user);
        return {
            configured: true,
            user: { id: data.user.id, email: loaded.email },
            role: loaded.role,
            account: {
                name: loaded.name,
                email: loaded.email,
                role: loaded.role,
                roleLabel: roleLabel(loaded.role),
                avatarUrl: avatarUrl(data.user.user_metadata),
            },
            tenant: loaded.tenant,
            theme: loaded.theme,
        };
    } catch {
        return signedOut();
    }
});

export async function requireAccess(pathname: string): Promise<ResolvedAccess> {
    const access = await getAccessContext();
    if (!access.configured) {
        redirect('/setup');
    }

    const decision = decideAccess({
        authenticated: Boolean(access.user),
        role: access.role,
        pathname,
    });

    if (!decision.allow) {
        redirect(decision.redirectTo);
    }

    if (!access.user || !access.role || !access.account) {
        redirect(loginRedirect(safeNextPath(pathname)));
    }

    return {
        configured: true,
        user: access.user,
        role: access.role,
        account: access.account,
        tenant: access.tenant,
        theme: access.theme,
    };
}
