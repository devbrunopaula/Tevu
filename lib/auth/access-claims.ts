import type { JwtPayload, User } from '@supabase/supabase-js';

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function confirmedAtFromIssuedAt(iat: unknown): string {
    if (typeof iat === 'number' && Number.isFinite(iat) && iat > 0) {
        return new Date(iat * 1000).toISOString();
    }
    return '1970-01-01T00:00:00.000Z';
}

/**
 * Access tokens omit `email_confirmed_at`. An explicit `email_verified: false`
 * still counts as unverified. When that flag is absent, a verified signature
 * is treated as confirmed so an existing session is not sent back to the
 * confirm-email screen. Onboarding pages and APIs still check the Auth user.
 */
export function emailConfirmedAtFromClaims(claims: JwtPayload, userMetadata: Record<string, unknown>): string | null {
    const explicit = claims.email_confirmed_at;
    if (typeof explicit === 'string' && explicit.trim().length > 0) {
        return explicit;
    }
    const flags = [claims.email_verified, userMetadata.email_verified];
    if (flags.some((flag) => flag === false)) {
        return null;
    }
    return confirmedAtFromIssuedAt(claims.iat);
}

/** A verified JWT with no subject is not a signed-in user. */
export function userFromAccessClaims(claims: JwtPayload | null | undefined): User | null {
    if (!claims || typeof claims.sub !== 'string' || claims.sub.trim().length === 0) {
        return null;
    }
    const userMetadata = isRecord(claims.user_metadata) ? claims.user_metadata : {};
    const appMetadata = isRecord(claims.app_metadata) ? claims.app_metadata : {};
    const audience = Array.isArray(claims.aud) ? claims.aud[0] : claims.aud;
    return {
        id: claims.sub,
        aud: typeof audience === 'string' && audience.length > 0 ? audience : 'authenticated',
        role: typeof claims.role === 'string' ? claims.role : 'authenticated',
        email: typeof claims.email === 'string' ? claims.email : undefined,
        phone: typeof claims.phone === 'string' ? claims.phone : undefined,
        app_metadata: appMetadata,
        user_metadata: userMetadata,
        created_at: confirmedAtFromIssuedAt(claims.iat),
        email_confirmed_at: emailConfirmedAtFromClaims(claims, userMetadata),
    } as User;
}
