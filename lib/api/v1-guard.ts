import { apiError, rateLimitHeaders } from '@/lib/api/v1/errors';
import { effectiveRateLimit } from '@/lib/api/v1/keys';
import { hashApiKey } from '@/lib/api/v1/keys';
import { resetSeconds } from '@/lib/api/v1/rate-limit';
import type { ApiV1Store } from '@/lib/api/v1/store';
import type { ApiKeyRecord, ApiScope } from '@/lib/api/v1/types';
import { RATE_LIMIT_WINDOW_MS } from '@/lib/api/v1/types';

export type GuardSuccess = {
    ok: true;
    key: ApiKeyRecord;
    tenantId: string;
    limit: number;
    remaining: number;
    reset: number;
};

export type GuardFailure = { ok: false; response: Response };

const BEARER = /^Bearer\s+(\S+)\s*$/i;

export function readBearerToken(request: Request): string | null {
    const header = request.headers.get('authorization');
    if (!header) {
        return null;
    }
    const match = BEARER.exec(header);
    return match?.[1] ?? null;
}

function withRate(response: Response, limit: number, remaining: number, reset: number): Response {
    const headers = new Headers(response.headers);
    const extra = rateLimitHeaders(limit, remaining, reset);
    for (const [name, value] of Object.entries(extra)) {
        headers.set(name, value);
    }
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

/**
 * Authenticates a public API key, then enforces pause, plan, scope, and the
 * per-key rate limit. Callers only receive the company id bound to the key.
 */
export async function guardApiRequest(
    request: Request,
    store: ApiV1Store,
    scope: ApiScope,
    now = new Date(),
): Promise<GuardSuccess | GuardFailure> {
    const token = readBearerToken(request);
    if (!token || !token.startsWith('tv_live_')) {
        return { ok: false, response: apiError(401, 'unauthorized', 'A valid API key is required.') };
    }

    const key = await store.findKeyByHash(hashApiKey(token));
    if (!key) {
        return { ok: false, response: apiError(401, 'unauthorized', 'API key is invalid.') };
    }
    if (key.revokedAt) {
        return { ok: false, response: apiError(401, 'revoked', 'API key has been revoked.') };
    }
    if (key.expiresAt && new Date(key.expiresAt).getTime() <= now.getTime()) {
        return { ok: false, response: apiError(401, 'expired', 'API key has expired.') };
    }

    const policy = await store.getRuntimePolicy(key.tenantId);
    const path = new URL(request.url).pathname;
    const finish = async (status: number, code: string, message: string, extra?: HeadersInit) => {
        await store.touchKey(key.id, now.toISOString());
        await store.logUsage({
            tenantId: key.tenantId,
            apiKeyId: key.id,
            method: request.method.toUpperCase(),
            path,
            statusCode: status,
            createdAt: now.toISOString(),
        });
        return apiError(status, code, message, extra);
    };

    if (!policy) {
        return { ok: false, response: await finish(403, 'forbidden', 'API access is not available for this company.') };
    }
    if (policy.trafficPaused) {
        return { ok: false, response: await finish(503, 'api_paused', 'The API is temporarily unavailable.') };
    }
    if (policy.companyPaused) {
        return { ok: false, response: await finish(403, 'company_paused', 'API access is paused for this company.') };
    }
    if (!policy.planEnabled) {
        return { ok: false, response: await finish(403, 'plan_required', 'API access is not included on the current plan.') };
    }
    if (!key.scopes.includes(scope)) {
        return { ok: false, response: await finish(403, 'forbidden', 'This API key does not have permission to do that.') };
    }

    const limit = effectiveRateLimit(key.rateLimitPerMinute, policy.planRateLimitPerMinute);
    const since = new Date(now.getTime() - RATE_LIMIT_WINDOW_MS).toISOString();
    const window = await store.rateWindow(key.id, since);
    const reset = resetSeconds(window.oldestAt, now);
    if (window.count >= limit) {
        return {
            ok: false,
            response: await finish(429, 'rate_limited', 'Too many requests. Try again later.', rateLimitHeaders(limit, 0, reset, true)),
        };
    }

    return {
        ok: true,
        key,
        tenantId: key.tenantId,
        limit,
        remaining: Math.max(0, limit - window.count - 1),
        reset,
    };
}

export async function completeGuarded(
    request: Request,
    store: ApiV1Store,
    auth: GuardSuccess,
    response: Response,
    now = new Date(),
): Promise<Response> {
    await store.touchKey(auth.key.id, now.toISOString());
    await store.logUsage({
        tenantId: auth.tenantId,
        apiKeyId: auth.key.id,
        method: request.method.toUpperCase(),
        path: new URL(request.url).pathname,
        statusCode: response.status,
        createdAt: now.toISOString(),
    });
    return withRate(response, auth.limit, auth.remaining, auth.reset);
}
