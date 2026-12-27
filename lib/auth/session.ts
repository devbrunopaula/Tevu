import { cache } from '@/lib/react-cache';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { ACTIVE_SESSION_REJECTED_HEADER } from '@/lib/auth/active-session';
import { settleTwo } from '@/lib/auth/parallel-lookups';
import { activeSessionAllows } from '@/lib/auth/session-check';
import { decideAccess, loginRedirect, roleLabel, safeNextPath, type AccountSummary, type AppRole } from '@/lib/auth/access';
import { confirmEmailRedirect, requireVerifiedEmailUser, type VerifiedEmailApiResult } from '@/lib/auth/verified-email';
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

type AccessLoad = {
    context: AccessContext;
    avatarPath: string | null;
};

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

const unconfigured = (): AccessContext => ({
    configured: false,
    user: null,
    role: null,
    account: null,
    tenant: null,
    theme: null,
    hideLeftNav: false,
    language: 'en',
    layout: DEFAULT_LAYOUT,
});

/**
 * Theme and account fields already attached by middleware. This does not call
 * Supabase and does not sign an avatar URL.
 */
export function peekShellAccess(): AccessContext | null {
    if (!getSupabaseEnv()) {
        return unconfigured();
    }
    if (headers().get(ACTIVE_SESSION_REJECTED_HEADER) === 'rejected') {
        return signedOut();
    }
    const forwarded = decodeForwardedSession(headers().get(FORWARDED_SESSION_HEADER));
    if (!forwarded) {
        return null;
    }
    return accessFromForwarded(forwarded);
}

const loadAccessRecord = cache(async (): Promise<AccessLoad> => {
    const peeked = peekShellAccess();
    if (peeked) {
        const forwarded = decodeForwardedSession(headers().get(FORWARDED_SESSION_HEADER));
        return { context: peeked, avatarPath: forwarded?.account.avatarPath ?? null };
    }

    try {
        const supabase = createClient();
        const { data, error } = await supabase.auth.getUser();
        if (error || !data.user) {
            return { context: signedOut(), avatarPath: null };
        }
        const [sessionResult, accountResult] = await settleTwo(
            activeSessionAllows(supabase, data.user.id),
            loadAccountForRequest(supabase, data.user),
        );
        if (sessionResult.status !== 'fulfilled' || !sessionResult.value || accountResult.status !== 'fulfilled') {
            return { context: signedOut(), avatarPath: null };
        }
        const loaded = accountResult.value;
        return {
            context: accessFromForwarded({
                userId: data.user.id,
                account: loaded,
                avatarUrl: avatarUrlFromMetadata(data.user.user_metadata),
            }),
            avatarPath: loaded.avatarPath,
        };
    } catch {
        return { context: signedOut(), avatarPath: null };
    }
});

/** Signed-in shell without waiting on a storage URL for the avatar. */
export const getShellAccess = cache(async (): Promise<AccessContext> => {
    return (await loadAccessRecord()).context;
});

export const getAccessContext = cache(async (): Promise<AccessContext> => {
    const loaded = await loadAccessRecord();
    return withUploadedAvatar(loaded.context, loaded.avatarPath);
});

export async function requireVerifiedEmail(): Promise<{ email: string } | null> {
    const supabase = createClient();
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) {
        return null;
    }
    const gate = requireVerifiedEmailUser(data.user);
    if (!gate.ok) {
        redirect(confirmEmailRedirect(data.user.email));
    }
    return { email: data.user.email ?? '' };
}

export function verifiedEmailApiResponse(gate: VerifiedEmailApiResult): Response | null {
    if (gate.ok) {
        return null;
    }
    return Response.json({ error: gate.message }, { status: gate.status });
}

export async function requireVerifiedEmailApi(): Promise<{ user: { id: string; email: string }; response: null } | { user: null; response: Response }> {
    const supabase = createClient();
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) {
        return { user: null, response: Response.json({ error: 'Sign in to continue.' }, { status: 401 }) };
    }
    const gate = requireVerifiedEmailUser(data.user);
    const denied = verifiedEmailApiResponse(gate);
    if (denied) {
        return { user: null, response: denied };
    }
    return { user: { id: data.user.id, email: data.user.email ?? '' }, response: null };
}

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
