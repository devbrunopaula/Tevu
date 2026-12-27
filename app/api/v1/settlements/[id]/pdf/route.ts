import { handleGetSettlementPdf } from '@/lib/api/v1/settlement-pdf-handler';
import { runApi, serviceApiStore } from '@/lib/api/v1/runtime';
import { SupabaseSettlementsStore } from '@/lib/api/v1/settlements-supabase-store';
import { createServiceRoleClient } from '@/lib/supabase/service-role';

export const dynamic = 'force-dynamic';

type Context = { params: { id: string } };

function settlementsStore() {
    return new SupabaseSettlementsStore(createServiceRoleClient());
}

export function GET(request: Request, context: Context) {
    return runApi(() => handleGetSettlementPdf(request, serviceApiStore(), settlementsStore(), context.params.id));
}