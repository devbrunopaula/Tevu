import {
    generateAuthenticationOptions,
    generateRegistrationOptions,
    verifyAuthenticationResponse,
    verifyRegistrationResponse,
    type AuthenticationResponseJSON,
    type RegistrationResponseJSON,
} from '@simplewebauthn/server';
import { isoBase64URL } from '@simplewebauthn/server/helpers';
import type { SupabaseClient } from '@supabase/supabase-js';
import { resolveRoleTier, signInDestination, type AppRole } from '@/lib/auth/access';
import { SessionStampError, stampSignInSession } from '@/lib/auth/active-session-server';
import { getAccessContext } from '@/lib/auth/session';
import { friendlyPasskeyName } from '@/lib/auth/passkey-name';
import { challengeFromClientData, credentialIdOf } from '@/lib/auth/passkey-client-data';
import { PasskeyError } from '@/lib/auth/passkey-error';
import { webAuthnRelyingParty } from '@/lib/auth/webauthn-origin';
import { createClient } from '@/lib/supabase/server';
import { createServiceRoleClient } from '@/lib/supabase/service-role';

const CHALLENGE_TTL_MS = 5 * 60 * 1000;
const PASSKEY_TIMEOUT_MS = CHALLENGE_TTL_MS;
const PASSKEY_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type PublicPasskey = {
    id: string;
    friendlyName: string;
    deviceType: string | null;
    createdAt: string;
    lastUsedAt: string | null;
};

type PasskeyRow = {
    id: string;
    user_id: string;
    tenant_id: string;
    credential_id: string;
    public_key: string;
    counter: number | string;
    transports: string[] | null;
    device_type: string | null;
    backed_up: boolean;
    friendly_name: string;
    created_at: string;
    last_used_at: string | null;
};

type Actor = {
    userId: string;
    email: string;
    displayName: string;
    tenantId: string;
};

function adminClient(): SupabaseClient {
    try {
        return createServiceRoleClient();
    } catch {
        throw new PasskeyError('passkey_not_configured', 503);
    }
}

function userClient(): SupabaseClient {
    try {
        return createClient();
    } catch {
        throw new PasskeyError('passkey_not_configured', 503);
    }
}

function partyFrom(request: Request) {
    try {
        return webAuthnRelyingParty(request.headers);
    } catch {
        throw new PasskeyError('passkey_failed', 400);
    }
}

async function actor(): Promise<Actor> {
    const access = await getAccessContext();
    if (!access.configured) {
        throw new PasskeyError('passkey_not_configured', 503);
    }
    if (!access.user) {
        throw new PasskeyError('passkey_sign_in_required', 401);
    }
    if (!access.tenant) {
        throw new PasskeyError('passkey_no_tenant', 403);
    }
    return {
        userId: access.user.id,
        email: access.user.email,
        displayName: access.account?.name || access.user.email,
        tenantId: access.tenant.id,
    };
}

function transportsOf(value: unknown): string[] | undefined {
    if (!Array.isArray(value)) {
        return undefined;
    }
    const transports = value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0 && item.length <= 32).slice(0, 8);
    return transports.length > 0 ? transports : undefined;
}

function counterOf(value: number | string): number {
    const counter = typeof value === 'number' ? value : Number(value);
    if (!Number.isSafeInteger(counter) || counter < 0) {
        throw new PasskeyError('passkey_failed', 400);
    }
    return counter;
}

function toPublicPasskey(row: Pick<PasskeyRow, 'id' | 'friendly_name' | 'device_type' | 'created_at' | 'last_used_at'>): PublicPasskey {
    return {
        id: row.id,
        friendlyName: row.friendly_name,
        deviceType: row.device_type,
        createdAt: row.created_at,
        lastUsedAt: row.last_used_at,
    };
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null;
}

async function readBody(request: Request): Promise<unknown> {
    const text = await request.text();
    if (!text.trim()) {
        return {};
    }
    try {
        return JSON.parse(text) as unknown;
    } catch {
        throw new PasskeyError('passkey_failed', 400);
    }
}

function normalizeEmail(value: unknown): string | null {
    if (typeof value !== 'string') {
        return null;
    }
    const email = value.trim().toLowerCase();
    if (!email || email.length > 320 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return null;
    }
    return email;
}

function literalIlike(value: string): string {
    return value.replace(/\\/g, '\\\\').replace(/%/g, '\\%').replace(/_/g, '\\_');
}

async function clearExpired(admin: SupabaseClient) {
    await admin.from('webauthn_challenges').delete().lt('expires_at', new Date().toISOString());
}

async function storeChallenge(admin: SupabaseClient, challenge: string, flow: 'register' | 'authenticate', userId: string | null) {
    await clearExpired(admin);
    const stored = await admin.from('webauthn_challenges').insert({
        challenge,
        user_id: userId,
        flow,
        expires_at: new Date(Date.now() + CHALLENGE_TTL_MS).toISOString(),
    });
    if (stored.error) {
        throw new PasskeyError('passkey_failed', 500);
    }
}

async function consumeChallenge(admin: SupabaseClient, challenge: string, flow: 'register' | 'authenticate', userId?: string) {
    let query = admin.from('webauthn_challenges').delete().eq('challenge', challenge).eq('flow', flow).gt('expires_at', new Date().toISOString());
    if (userId) {
        query = query.eq('user_id', userId);
    }
    const consumed = await query.select('id, user_id').maybeSingle();
    if (consumed.error || !consumed.data) {
        throw new PasskeyError('passkey_failed', 400);
    }
    return consumed.data as { id: string; user_id: string | null };
}

export async function registrationOptions(request: Request) {
    const who = await actor();
    const party = partyFrom(request);
    const admin = adminClient();
    const existing = await admin.from('user_passkeys').select('credential_id, transports').eq('user_id', who.userId).eq('tenant_id', who.tenantId);
    if (existing.error) {
        throw new PasskeyError('passkey_failed', 500);
    }
    const excludeCredentials = ((existing.data as Array<{ credential_id: string; transports: string[] | null }> | null) ?? []).flatMap((row) => {
        const id = credentialIdOf(row.credential_id);
        if (!id) {
            return [];
        }
        return [{ id, transports: transportsOf(row.transports) }];
    });
    const options = await generateRegistrationOptions({
        rpName: 'Tevu',
        rpID: party.rpID,
        userName: who.email,
        userDisplayName: who.displayName,
        userID: new TextEncoder().encode(who.userId),
        timeout: PASSKEY_TIMEOUT_MS,
        attestationType: 'none',
        authenticatorSelection: {
            residentKey: 'preferred',
            userVerification: 'preferred',
        },
        excludeCredentials,
    });
    await storeChallenge(admin, options.challenge, 'register', who.userId);
    return options;
}

export async function verifyRegistration(request: Request): Promise<{ passkey: PublicPasskey }> {
    const who = await actor();
    const party = partyFrom(request);
    const body = await readBody(request);
    const response = registrationResponse(body);
    const challenge = challengeFromClientData(response.response.clientDataJSON);
    if (!challenge) {
        throw new PasskeyError('passkey_failed', 400);
    }
    const admin = adminClient();
    await consumeChallenge(admin, challenge, 'register', who.userId);
    let verified: Awaited<ReturnType<typeof verifyRegistrationResponse>>;
    try {
        verified = await verifyRegistrationResponse({
            response,
            expectedChallenge: challenge,
            expectedOrigin: party.origin,
            expectedRPID: party.rpID,
            requireUserVerification: false,
        });
    } catch {
        throw new PasskeyError('passkey_failed', 400);
    }
    if (!verified.verified) {
        throw new PasskeyError('passkey_failed', 400);
    }
    const transports = transportsOf(verified.registrationInfo.credential.transports ?? response.response.transports);
    const inserted = await admin
        .from('user_passkeys')
        .insert({
            user_id: who.userId,
            tenant_id: who.tenantId,
            credential_id: verified.registrationInfo.credential.id,
            public_key: isoBase64URL.fromBuffer(verified.registrationInfo.credential.publicKey),
            counter: verified.registrationInfo.credential.counter,
            transports: transports ?? null,
            device_type: verified.registrationInfo.credentialDeviceType,
            backed_up: verified.registrationInfo.credentialBackedUp,
            friendly_name: friendlyPasskeyName(request.headers.get('user-agent')),
        })
        .select('id, friendly_name, device_type, created_at, last_used_at')
        .single();
    if (inserted.error) {
        if (inserted.error.code === '23505') {
            throw new PasskeyError('passkey_already_registered', 409);
        }
        throw new PasskeyError('passkey_register_failed', 400);
    }
    return { passkey: toPublicPasskey(inserted.data as PasskeyRow) };
}

export async function listPasskeys(): Promise<{ passkeys: PublicPasskey[] }> {
    const who = await actor();
    const supabase = userClient();
    const listed = await supabase
        .from('user_passkeys')
        .select('id, friendly_name, device_type, created_at, last_used_at')
        .eq('user_id', who.userId)
        .eq('tenant_id', who.tenantId)
        .order('created_at', { ascending: false });
    if (listed.error) {
        throw new PasskeyError('passkey_failed', 500);
    }
    return { passkeys: ((listed.data as PasskeyRow[] | null) ?? []).map((row) => toPublicPasskey(row)) };
}

export async function deletePasskey(id: string): Promise<{ ok: true }> {
    const who = await actor();
    if (!PASSKEY_UUID.test(id)) {
        throw new PasskeyError('passkey_not_found', 404);
    }
    const supabase = userClient();
    const removed = await supabase.from('user_passkeys').delete().eq('id', id).eq('user_id', who.userId).eq('tenant_id', who.tenantId).select('id');
    if (removed.error) {
        throw new PasskeyError('passkey_remove_failed', 400);
    }
    if (!removed.data || removed.data.length === 0) {
        throw new PasskeyError('passkey_not_found', 404);
    }
    return { ok: true };
}

export async function authenticationOptions(request: Request) {
    const party = partyFrom(request);
    const body = await readBody(request);
    const email = normalizeEmail(isRecord(body) ? body.email : null);
    const admin = adminClient();
    let userId: string | null = null;
    let allowCredentials: { id: string; transports?: string[] }[] | undefined;
    if (email) {
        const matched = await passkeysForEmail(admin, email);
        if (matched.credentials.length === 0) {
            throw new PasskeyError('passkey_not_found', 404);
        }
        userId = matched.userId;
        allowCredentials = matched.credentials;
    }
    const options = await generateAuthenticationOptions({
        rpID: party.rpID,
        allowCredentials,
        userVerification: 'preferred',
        timeout: PASSKEY_TIMEOUT_MS,
    });
    await storeChallenge(admin, options.challenge, 'authenticate', userId);
    return options;
}

export async function verifyAuthentication(request: Request): Promise<{ ok: true; redirectTo: string }> {
    const party = partyFrom(request);
    const body = await readBody(request);
    const response = authenticationResponse(body);
    const credentialId = credentialIdOf(response.id);
    const challenge = challengeFromClientData(response.response.clientDataJSON);
    if (!credentialId || !challenge) {
        throw new PasskeyError('passkey_failed', 400);
    }
    const admin = adminClient();
    const consumed = await consumeChallenge(admin, challenge, 'authenticate');
    const found = await admin.from('user_passkeys').select('id, user_id, credential_id, public_key, counter, transports').eq('credential_id', credentialId).maybeSingle();
    if (found.error) {
        throw new PasskeyError('passkey_failed', 500);
    }
    const row = found.data as Pick<PasskeyRow, 'id' | 'user_id' | 'credential_id' | 'public_key' | 'counter' | 'transports'> | null;
    if (!row || (consumed.user_id && consumed.user_id !== row.user_id)) {
        throw new PasskeyError('passkey_not_found', 404);
    }
    const handle = response.response.userHandle;
    if (typeof handle === 'string' && handle.length > 0) {
        let decoded = '';
        try {
            decoded = new TextDecoder().decode(isoBase64URL.toBuffer(handle));
        } catch {
            throw new PasskeyError('passkey_failed', 400);
        }
        if (decoded !== row.user_id) {
            throw new PasskeyError('passkey_failed', 400);
        }
    }
    let verified: Awaited<ReturnType<typeof verifyAuthenticationResponse>>;
    try {
        verified = await verifyAuthenticationResponse({
            response,
            expectedChallenge: challenge,
            expectedOrigin: party.origin,
            expectedRPID: party.rpID,
            requireUserVerification: false,
            credential: {
                id: row.credential_id,
                publicKey: isoBase64URL.toBuffer(row.public_key),
                counter: counterOf(row.counter),
                transports: transportsOf(row.transports),
            },
        });
    } catch {
        throw new PasskeyError('passkey_failed', 400);
    }
    if (!verified.verified) {
        throw new PasskeyError('passkey_failed', 400);
    }
    const saved = await admin
        .from('user_passkeys')
        .update({
            counter: verified.authenticationInfo.newCounter,
            last_used_at: new Date().toISOString(),
        })
        .eq('id', row.id)
        .eq('counter', counterOf(row.counter))
        .select('id');
    if (saved.error || !saved.data || saved.data.length === 0) {
        throw new PasskeyError('passkey_failed', 400);
    }
    const supabase = await establishSession(admin, row.user_id);
    try {
        await stampSignInSession(supabase);
    } catch (error) {
        await supabase.auth.signOut({ scope: 'local' });
        if (error instanceof SessionStampError && error.status === 503) {
            throw new PasskeyError('passkey_not_configured', 503);
        }
        throw new PasskeyError('passkey_failed', 400);
    }
    const nextPath = isRecord(body) && typeof body.next === 'string' ? body.next : null;
    return { ok: true, redirectTo: await redirectFor(admin, row.user_id, nextPath) };
}

async function passkeysForEmail(admin: SupabaseClient, email: string): Promise<{ userId: string; credentials: { id: string; transports?: string[] }[] }> {
    const profiles = await admin.from('user_profiles').select('id, email').ilike('email', literalIlike(email)).limit(5);
    if (profiles.error) {
        throw new PasskeyError('passkey_failed', 500);
    }
    const matches = ((profiles.data as Array<{ id: string; email: string | null }> | null) ?? []).filter((row) => row.email?.trim().toLowerCase() === email);
    if (matches.length !== 1) {
        throw new PasskeyError('passkey_not_found', 404);
    }
    const authUser = await admin.auth.admin.getUserById(matches[0].id);
    const canonical = authUser.data.user?.email?.trim().toLowerCase();
    if (authUser.error || !authUser.data.user || canonical !== email) {
        throw new PasskeyError('passkey_not_found', 404);
    }
    const keys = await admin.from('user_passkeys').select('credential_id, transports').eq('user_id', matches[0].id);
    if (keys.error) {
        throw new PasskeyError('passkey_failed', 500);
    }
    const credentials = ((keys.data as Array<{ credential_id: string; transports: string[] | null }> | null) ?? []).flatMap((row) => {
        const id = credentialIdOf(row.credential_id);
        if (!id) {
            return [];
        }
        return [{ id, transports: transportsOf(row.transports) }];
    });
    return { userId: matches[0].id, credentials };
}

async function establishSession(admin: SupabaseClient, userId: string): Promise<SupabaseClient> {
    const authUser = await admin.auth.admin.getUserById(userId);
    const email = authUser.data.user?.email?.trim();
    if (authUser.error || !email || authUser.data.user?.id !== userId) {
        throw new PasskeyError('passkey_failed', 400);
    }
    const link = await admin.auth.admin.generateLink({ type: 'magiclink', email });
    const tokenHash = link.data.properties?.hashed_token;
    if (link.error || !tokenHash || link.data.user?.id !== userId) {
        throw new PasskeyError('passkey_failed', 400);
    }
    const supabase = userClient();
    const verified = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: 'magiclink' });
    if (verified.error) {
        throw new PasskeyError('passkey_failed', 400);
    }
    return supabase;
}

async function redirectFor(admin: SupabaseClient, userId: string, nextPath: string | null): Promise<string> {
    const [profile, memberships] = await Promise.all([
        admin.from('user_profiles').select('is_platform_super_admin').eq('id', userId).maybeSingle(),
        admin.from('tenant_memberships').select('role, status').eq('user_id', userId).eq('status', 'active'),
    ]);
    if (profile.error || memberships.error) {
        return signInDestination(nextPath, 'tenant_owner');
    }
    const role: AppRole = resolveRoleTier({
        isPlatformSuperAdmin: (profile.data as { is_platform_super_admin?: boolean } | null)?.is_platform_super_admin === true,
        activeRoles: ((memberships.data as Array<{ role: string }> | null) ?? []).map((row) => row.role),
    });
    return signInDestination(nextPath, role);
}

function registrationResponse(body: unknown): RegistrationResponseJSON {
    if (!isRecord(body) || !isRecord(body.response)) {
        throw new PasskeyError('passkey_failed', 400);
    }
    const response = body.response;
    const attestation = isRecord(response.response) ? response.response : null;
    if (
        response.type !== 'public-key' ||
        typeof response.id !== 'string' ||
        typeof response.rawId !== 'string' ||
        !attestation ||
        typeof attestation.clientDataJSON !== 'string' ||
        typeof attestation.attestationObject !== 'string'
    ) {
        throw new PasskeyError('passkey_failed', 400);
    }
    return response as unknown as RegistrationResponseJSON;
}

function authenticationResponse(body: unknown): AuthenticationResponseJSON {
    if (!isRecord(body) || !isRecord(body.response)) {
        throw new PasskeyError('passkey_failed', 400);
    }
    const response = body.response;
    const assertion = isRecord(response.response) ? response.response : null;
    if (
        response.type !== 'public-key' ||
        typeof response.id !== 'string' ||
        typeof response.rawId !== 'string' ||
        !assertion ||
        typeof assertion.clientDataJSON !== 'string' ||
        typeof assertion.authenticatorData !== 'string' ||
        typeof assertion.signature !== 'string'
    ) {
        throw new PasskeyError('passkey_failed', 400);
    }
    return response as unknown as AuthenticationResponseJSON;
}
