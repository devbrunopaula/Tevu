import { handleGetSettlement, handlePatchSettlement } from '@/lib/api/v1/settlement-handlers';
import { runApi, serviceApiStore } from '@/lib/api/v1/runtime';
import { SupabaseSettlementsStore } from '@/lib/api/v1/settlements-supabase-store';
import { createServiceRoleClient } from '@/lib/supabase/service-role';

export const dynamic = 'force-dynamic';

type Context = { params: { id: string } };

function settlementsStore() {
    return new SupabaseSettlementsStore(createServiceRoleClient());
}

export function GET(request: Request, context: Context) {
    return runApi(() => handleGetSettlement(request, serviceApiStore(), settlementsStore(), context.params.id));
}

export function PATCH(request: Request, context: Context) {
    return runApi(() => handlePatchSettlement(request, serviceApiStore(), settlementsStore(), context.params.id));
}
