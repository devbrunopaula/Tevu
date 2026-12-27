import { apiError } from '@/lib/api/v1/errors';
import { completeGuarded, guardApiRequest, readBearerToken, type GuardSuccess } from '@/lib/api/v1-guard';
import type { ApiV1Store } from '@/lib/api/v1/store';
import type { ApiScope } from '@/lib/api/v1/types';
import { loadAccount } from '@/lib/auth/account';
import type { AppRole } from '@/lib/auth/access';
import { canReadEquipment } from '@/lib/equipment/access';
import { getSupabaseEnv } from '@/lib/supabase/env';
import { createClient } from '@/lib/supabase/server';

export type EquipmentAuth =
    | { mode: 'api'; tenantId: string; role: AppRole | 'api'; userId: string | null; guarded: GuardSuccess }
    | { mode: 'session'; tenantId: string; role: AppRole; userId: string };

export async function resolveEquipmentAuth(
    request: Request,
    store: ApiV1Store,
    scope: ApiScope,
    now = new Date(),
): Promise<EquipmentAuth | Response> {
    const token = readBearerToken(request);
    if (token?.startsWith('tv_live_')) {
        const guarded = await guardApiRequest(request, store, scope, now);
        if (!guarded.ok) {
            return guarded.response;
        }
        return { mode: 'api', tenantId: guarded.tenantId, role: 'api', userId: null, guarded };
    }

    if (!getSupabaseEnv()) {
        return apiError(401, 'unauthorized', 'Sign in or provide a valid API key.');
    }

    const supabase = createClient();
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) {
        return apiError(401, 'unauthorized', 'Sign in or provide a valid API key.');
    }
    const account = await loadAccount(supabase, data.user);
    if (!canReadEquipment(account.role) || !account.tenant?.id) {
        return apiError(403, 'forbidden', 'No active workspace membership.');
    }
    return { mode: 'session', tenantId: account.tenant.id, role: account.role, userId: data.user.id };
}

export async function finishEquipmentAuth(request: Request, store: ApiV1Store, auth: EquipmentAuth, response: Response, now = new Date()): Promise<Response> {
    if (auth.mode === 'api') {
        return completeGuarded(request, store, auth.guarded, response, now);
    }
    return response;
}
