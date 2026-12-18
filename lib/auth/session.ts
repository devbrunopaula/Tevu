import { cache } from 'react';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { decideAccess, loginRedirect, roleLabel, safeNextPath, type AccountSummary, type AppRole } from '@/lib/auth/access';
import { loadAccount } from '@/lib/auth/account';
import { avatarUrlFromMetadata, decodeForwardedSession, FORWARDED_SESSION_HEADER, type ForwardedSession } from '@/lib/auth/forwarded-session';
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

function accessFromForwarded(forwarded: ForwardedSession): AccessContext {
    const { account } = forwarded;
    return {
        configured: true,
        user: { id: forwarded.userId, email: account.email },
        role: account.role,
        account: {
            name: account.name,
            email: account.email,
            role: account.role,
            roleLabel: roleLabel(account.role),
            avatarUrl: forwarded.avatarUrl,
        },
        tenant: account.tenant,
        theme: account.theme,
    };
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

    const forwarded = decodeForwardedSession(headers().get(FORWARDED_SESSION_HEADER));
    if (forwarded) {
        return accessFromForwarded(forwarded);
    }

    try {
        const supabase = createClient();
        const { data, error } = await supabase.auth.getUser();
        if (error || !data.user) {
            return signedOut();
        }

        const loaded = await loadAccount(supabase, data.user);
        return accessFromForwarded({
            userId: data.user.id,
            account: loaded,
            avatarUrl: avatarUrlFromMetadata(data.user.user_metadata),
        });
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
