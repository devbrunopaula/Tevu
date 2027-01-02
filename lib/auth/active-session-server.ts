import type { SupabaseClient } from '@supabase/supabase-js';
import { randomBytes } from 'node:crypto';
import { cookies, headers } from 'next/headers';
import { pickActiveMembership } from '@/lib/auth/access';
import {
    ACTIVE_SESSION_COOKIE,
    isSingleSessionDisabled,
    activeSessionCookieOptions,
    authCookieNamesToClear,
    expiredAuthCookieOptions,
    isSingleSessionDisabled,
    readNonce,
    secureCookie,
    sessionClaimsFromAccessToken,
} from '@/lib/auth/active-session';
import { createServiceRoleClient } from '@/lib/supabase/service-role';

export class SessionStampError extends Error {
    readonly status: number;

    constructor(status: number) {
        super('session_stamp_failed');
        this.name = 'SessionStampError';
        this.status = status;
    }
}

type StampRow = {
    active_nonce: string;
    did_rotate: boolean;
};

function newSessionNonce(): string {
    return randomBytes(32).toString('base64url');
}

function firstStamp(data: unknown): StampRow | null {
    const row = Array.isArray(data) ? data[0] : data;
    if (!row || typeof row !== 'object') {
        return null;
    }
    const record = row as { active_nonce?: unknown; did_rotate?: unknown };
    const nonce = readNonce(typeof record.active_nonce === 'string' ? record.active_nonce : null);
    if (!nonce) {
        return null;
    }
    return { active_nonce: nonce, did_rotate: record.did_rotate === true };
}

async function activeTenantId(supabase: SupabaseClient, userId: string): Promise<string | null> {
    const memberships = await supabase.from('tenant_memberships').select('tenant_id, role, status').eq('user_id', userId);
    if (memberships.error) {
        throw new SessionStampError(500);
    }
    const chosen = pickActiveMembership(
        ((memberships.data as Array<{ tenant_id: string; role: string; status: string }> | null) ?? []).map((row) => ({
            tenantId: row.tenant_id,
            role: row.role,
            status: row.status,
        })),
    );
    return chosen?.tenantId ?? null;
}

/**
 * Rotates the user's active nonce when this Supabase session is the newest
 * one, stores it, and sets the HttpOnly cookie. Other refresh tokens are
 * revoked after the cookie is set. An older session cannot take the nonce back.
 */
export function clearActiveSessionCookies(secure: boolean) {
    const options = expiredAuthCookieOptions(secure);
    const jar = cookies();
    for (const name of authCookieNamesToClear(jar.getAll().map((cookie) => cookie.name))) {
        jar.set(name, '', options);
    }
}

type SessionCookieWriter = (name: string, value: string, options: ReturnType<typeof activeSessionCookieOptions>) => void;

export async function stampSignInSessionWithWriter(supabase: SupabaseClient, writeCookie: SessionCookieWriter, secure: boolean): Promise<void> {
    if (isSingleSessionDisabled()) {
        return;
    }
    const verified = await supabase.auth.getUser();
    const user = verified.data.user;
    if (verified.error || !user) {
        throw new SessionStampError(401);
    }

    const current = await supabase.auth.getSession();
    const claims = sessionClaimsFromAccessToken(current.data.session?.access_token);
    if (!claims || claims.userId !== user.id) {
        throw new SessionStampError(401);
    }

    const tenantId = await activeTenantId(supabase, user.id);
    let admin: SupabaseClient;
    try {
        admin = createServiceRoleClient();
    } catch {
        throw new SessionStampError(503);
    }

    const rotated = await admin.rpc('rotate_active_session', {
        p_user_id: user.id,
        p_auth_session_id: claims.sessionId,
        p_nonce: newSessionNonce(),
        p_tenant_id: tenantId,
    });
    const stamp = firstStamp(rotated.data);
    if (rotated.error || !stamp) {
        throw new SessionStampError(401);
    }

    writeCookie(ACTIVE_SESSION_COOKIE, stamp.active_nonce, activeSessionCookieOptions(secure));

    if (stamp.did_rotate) {
        // Revokes other refresh tokens. Access tokens already issued to the
        // previous device stay signed until expiry; the nonce check rejects them.
        await supabase.auth.signOut({ scope: 'others' });
    }
}

export async function stampSignInSession(supabase: SupabaseClient): Promise<void> {
    const secure = secureCookie(headers().get('x-forwarded-proto'));
    return stampSignInSessionWithWriter(supabase, (name, value, options) => cookies().set(name, value, options), secure);
}
