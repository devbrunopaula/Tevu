import { handleCreateEquipment, handleListEquipment } from '@/lib/api/v1/equipment-handlers';
import { SupabaseEquipmentStore } from '@/lib/api/v1/equipment-supabase-store';
import { runApi, serviceApiStore } from '@/lib/api/v1/runtime';
import { createServiceRoleClient } from '@/lib/supabase/service-role';

export const dynamic = 'force-dynamic';

function equipmentStore() {
    return new SupabaseEquipmentStore(createServiceRoleClient());
}

export function GET(request: Request) {
    return runApi(() => handleListEquipment(request, serviceApiStore(), equipmentStore()));
}

export function POST(request: Request) {
    return runApi(() => handleCreateEquipment(request, serviceApiStore(), equipmentStore()));
}
