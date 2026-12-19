import { cache } from '@/lib/react-cache';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { ACTIVE_SESSION_COOKIE, ACTIVE_SESSION_REJECTED_HEADER, nonceMatches, readNonce } from '@/lib/auth/active-session';
import { decideAccess, loginRedirect, roleLabel, safeNextPath, type AccountSummary, type AppRole } from '@/lib/auth/access';
import { loadAccount } from '@/lib/auth/account';
import { isOwnAvatarPath, isProfileLanguage, type ProfileLanguage } from '@/lib/account/settings';
import { signedAvatarUrl } from '@/lib/account/avatar-url';
import { avatarUrlFromMetadata, decodeForwardedSession, FORWARDED_SESSION_HEADER, type ForwardedSession } from '@/lib/auth/forwarded-session';
import { getSupabaseEnv } from '@/lib/supabase/env';
import { createClient } from '@/lib/supabase/server';
import { DEFAULT_LAYOUT, type LayoutPreferences } from '@/lib/theme/layout';
import type { ThemePreference } from '@/lib/theme/preference';

export type AccessContext = {
    configured: boolean;
    user: { id: string; email: string } | null;
    role: AppRole | null;
    account: AccountSummary | null;
    tenant: { id: string; name: string; slug: string } | null;
    theme: ThemePreference | null;
    hideLeftNav: boolean;
    language: ProfileLanguage;
    layout: LayoutPreferences;
};

export type ResolvedAccess = {
    configured: true;
    user: { id: string; email: string };
    role: AppRole;
    account: AccountSummary;
    tenant: { id: string; name: string; slug: string } | null;
    theme: ThemePreference | null;
    hideLeftNav: boolean;
    language: ProfileLanguage;
    layout: LayoutPreferences;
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
            avatarUrl: null,
        },
        tenant: account.tenant,
        theme: account.theme,
        hideLeftNav: account.hideLeftNav === true,
        language: isProfileLanguage(account.language) ? account.language : 'en',
        layout: account.layout ?? DEFAULT_LAYOUT,
    };
}

async function withUploadedAvatar(context: AccessContext, avatarPath: string | null | undefined): Promise<AccessContext> {
    if (!context.user || !context.account || !isOwnAvatarPath(context.user.id, avatarPath)) {
        return context;
    }
    const avatarUrl = await signedAvatarUrl(context.user.id, avatarPath);
    return {
        ...context,
        account: {
            ...context.account,
            avatarUrl,
        },
    };
}

const loadAccountForRequest = cache(loadAccount);

const signedOut = (): AccessContext => ({
    configured: true,
    user: null,
    role: null,
    account: null,
    tenant: null,
    theme: null,
    hideLeftNav: false,
    language: 'en',
    layout: DEFAULT_LAYOUT,
});

async function activeSessionAllows(supabase: ReturnType<typeof createClient>, userId: string): Promise<boolean> {
    const cookieNonce = readNonce(cookies().get(ACTIVE_SESSION_COOKIE)?.value);
    if (!cookieNonce) {
        return false;
    }
    const stored = await supabase.from('user_active_sessions').select('session_nonce').eq('user_id', userId).maybeSingle();
    if (stored.error || !stored.data) {
        return false;
    }
    const nonce = readNonce((stored.data as { session_nonce?: string | null }).session_nonce);
    return nonce !== null && nonceMatches(nonce, cookieNonce);
}

export const getAccessContext = cache(async (): Promise<AccessContext> => {
    if (!getSupabaseEnv()) {
        return {
            configured: false,
            user: null,
            role: null,
            account: null,
            tenant: null,
            theme: null,
            hideLeftNav: false,
            language: 'en',
            layout: DEFAULT_LAYOUT,
        };
    }

    if (headers().get(ACTIVE_SESSION_REJECTED_HEADER) === 'rejected') {
        return signedOut();
    }

    const forwarded = decodeForwardedSession(headers().get(FORWARDED_SESSION_HEADER));
    if (forwarded) {
        return withUploadedAvatar(accessFromForwarded(forwarded), forwarded.account.avatarPath);
    }

    try {
        const supabase = createClient();
        const { data, error } = await supabase.auth.getUser();
        if (error || !data.user) {
            return signedOut();
        }
        if (!(await activeSessionAllows(supabase, data.user.id))) {
            return signedOut();
        }

        const loaded = await loadAccountForRequest(supabase, data.user);
        return withUploadedAvatar(
            accessFromForwarded({
                userId: data.user.id,
                account: loaded,
                avatarUrl: avatarUrlFromMetadata(data.user.user_metadata),
            }),
            loaded.avatarPath,
        );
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
        hideLeftNav: access.hideLeftNav,
        language: access.language,
        layout: access.layout,
    };
}
