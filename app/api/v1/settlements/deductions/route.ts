import { handleCreateDeduction, handleListDeductions } from '@/lib/api/v1/settlement-handlers';
import { runApi, serviceApiStore } from '@/lib/api/v1/runtime';
import { SupabaseSettlementsStore } from '@/lib/api/v1/settlements-supabase-store';
import { createServiceRoleClient } from '@/lib/supabase/service-role';

export const dynamic = 'force-dynamic';

function settlementsStore() {
    return new SupabaseSettlementsStore(createServiceRoleClient());
}

export function GET(request: Request) {
    return runApi(() => handleListDeductions(request, serviceApiStore(), settlementsStore()));
}

export function POST(request: Request) {
    return runApi(() => handleCreateDeduction(request, serviceApiStore(), settlementsStore()));
}
