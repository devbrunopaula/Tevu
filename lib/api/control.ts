import type { AppRole } from '@/lib/auth/access';
import { apiError, validationError } from '@/lib/api/v1/errors';
import { expirationFromChoice, generateApiKey } from '@/lib/api/v1/keys';
import { displayPrefix, formatErrorRate, formatExpiry, formatLastUsed, keyStatus, permissionBadges, planBadge, planLabel } from '@/lib/api/v1/present';
import { adminActionSchema, createApiKeySchema } from '@/lib/api/v1/schemas';
import type { AdminSnapshot, ControlStore } from '@/lib/api/v1/store';
import type { ApiKeyRecord, PlanSetting } from '@/lib/api/v1/types';
import { newId } from '@/lib/api/v1/keys';

export type ApiActor = {
    role: AppRole | null;
    userId: string | null;
    tenantId: string | null;
};

export function authorizeAdmin(actor: ApiActor): Response | null {
    if (!actor.userId || !actor.role) {
        return apiError(401, 'unauthorized', 'Sign in to continue.');
    }
    if (actor.role !== 'platform_super_admin') {
        return apiError(403, 'forbidden', 'You do not have access to API controls.');
    }
    return null;
}

export function authorizeKeyManager(actor: ApiActor): Response | null {
    if (!actor.userId || !actor.role) {
        return apiError(401, 'unauthorized', 'Sign in to continue.');
    }
    if (actor.role !== 'tenant_owner' && actor.role !== 'platform_super_admin') {
        return apiError(403, 'forbidden', 'Only the account owner can create or revoke API keys.');
    }
    if (!actor.tenantId) {
        return apiError(403, 'forbidden', 'Choose a company before managing API keys.');
    }
    return null;
}

export function toKeyView(record: ApiKeyRecord, now: Date, canManage: boolean) {
    const status = keyStatus(record, now);
    return {
        id: record.id,
        name: record.name,
        prefixLabel: displayPrefix(record),
        badges: permissionBadges(record.scopes, status !== 'active'),
        lastUsedLabel: status === 'revoked' ? formatLastUsed(record.lastUsedAt, now) : formatLastUsed(record.lastUsedAt, now),
        expiresLabel: formatExpiry(record, now),
        status,
        canRevoke: canManage && status !== 'revoked',
    };
}

export function toAdminView(snapshot: AdminSnapshot) {
    return {
        trafficPaused: snapshot.trafficPaused,
        kpis: {
            activeKeys: snapshot.activeKeys,
            requests24h: snapshot.requests24h,
            errorRate: formatErrorRate(snapshot.errorCount24h, snapshot.requests24h),
            rateLimited: snapshot.rateLimited24h,
        },
        plans: snapshot.plans.map((plan) => ({
            planTier: plan.planTier,
            label: planLabel(plan.planTier),
            apiEnabled: plan.apiEnabled,
            rateLimitPerMinute: plan.rateLimitPerMinute,
            maxKeys: plan.maxKeys,
        })),
        companies: snapshot.companies.map((company) => ({
            id: company.id,
            name: company.name,
            planTier: company.planTier,
            planBadge: planBadge(company.planTier),
            activeKeys: company.activeKeys,
            requests24h: company.requests24h,
            status: company.paused ? ('paused' as const) : ('active' as const),
        })),
    };
}

export async function createCompanyKey(store: ControlStore, actor: ApiActor, body: unknown, now = new Date()): Promise<Response> {
    const denied = authorizeKeyManager(actor);
    if (denied) {
        return denied;
    }
    const parsed = createApiKeySchema.safeParse(body);
    if (!parsed.success) {
        return validationError(parsed.error);
    }
    const tenantId = actor.tenantId as string;
    const policy = await store.getRuntimePolicy(tenantId);
    if (!policy || !policy.planEnabled) {
        return apiError(403, 'plan_required', 'API access is not included on the current plan.');
    }
    if (policy.companyPaused) {
        return apiError(403, 'company_paused', 'API access is paused for this company.');
    }
    const active = await store.countActiveKeys(tenantId, now.toISOString());
    if (policy.maxKeys != null && active >= policy.maxKeys) {
        return apiError(403, 'key_limit', 'This plan has reached its API key limit.');
    }
    const generated = generateApiKey();
    const rate = policy.planRateLimitPerMinute ?? 60;
    const record: ApiKeyRecord = {
        id: newId(),
        tenantId,
        name: parsed.data.name,
        keyPrefix: generated.keyPrefix,
        keyHash: generated.keyHash,
        scopes: Array.from(new Set(parsed.data.scopes)),
        expiresAt: expirationFromChoice(parsed.data.expires_in, now),
        rateLimitPerMinute: rate,
        lastUsedAt: null,
        revokedAt: null,
        createdAt: now.toISOString(),
    };
    await store.insertKey(record, actor.userId as string);
    return Response.json(
        {
            data: toKeyView(record, now, true),
            secret: generated.plaintext,
        },
        { status: 201 },
    );
}

export async function revokeCompanyKey(store: ControlStore, actor: ApiActor, keyId: string, now = new Date()): Promise<Response> {
    const denied = authorizeKeyManager(actor);
    if (denied) {
        return denied;
    }
    const revoked = await store.revokeKey(actor.tenantId as string, keyId, now.toISOString());
    if (!revoked) {
        return apiError(404, 'not_found', 'API key not found.');
    }
    return Response.json({ ok: true });
}

export async function readAdminControl(store: ControlStore, actor: ApiActor, now = new Date()): Promise<Response> {
    const denied = authorizeAdmin(actor);
    if (denied) {
        return denied;
    }
    return Response.json({ data: toAdminView(await store.adminSnapshot(now)) });
}

export async function mutateAdminControl(store: ControlStore, actor: ApiActor, body: unknown, now = new Date()): Promise<Response> {
    const denied = authorizeAdmin(actor);
    if (denied) {
        return denied;
    }
    const parsed = adminActionSchema.safeParse(body);
    if (!parsed.success) {
        return validationError(parsed.error);
    }
    const action = parsed.data;
    if (action.action === 'set_traffic_paused') {
        await store.setTrafficPaused(action.traffic_paused);
    } else if (action.action === 'save_plans') {
        const tiers = new Set(action.plans.map((plan) => plan.plan_tier));
        if (tiers.size !== 3) {
            return apiError(400, 'invalid_request', 'Save Solo, Fleet, and Enterprise together.');
        }
        const plans: PlanSetting[] = action.plans.map((plan) => ({
            planTier: plan.plan_tier,
            apiEnabled: plan.api_enabled,
            rateLimitPerMinute: plan.api_enabled ? plan.rate_limit_per_minute : null,
            maxKeys: plan.api_enabled ? plan.max_keys : null,
        }));
        await store.savePlans(plans);
    } else if (action.action === 'set_company_paused') {
        const updated = await store.setCompanyPaused(action.company_id, action.paused, now.toISOString());
        if (!updated) {
            return apiError(404, 'not_found', 'Company not found.');
        }
    } else {
        const revoked = await store.revokeCompanyKeys(action.company_id, now.toISOString());
        if (revoked < 0) {
            return apiError(404, 'not_found', 'Company not found.');
        }
    }
    return Response.json({ data: toAdminView(await store.adminSnapshot(now)) });
}
