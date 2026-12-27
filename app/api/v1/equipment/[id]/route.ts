import { handleDeleteEquipment, handleGetEquipment, handlePatchEquipment } from '@/lib/api/v1/equipment-handlers';
import { SupabaseEquipmentStore } from '@/lib/api/v1/equipment-supabase-store';
import { runApi, serviceApiStore } from '@/lib/api/v1/runtime';
import { createServiceRoleClient } from '@/lib/supabase/service-role';

export const dynamic = 'force-dynamic';

type Context = { params: { id: string } };

function equipmentStore() {
    return new SupabaseEquipmentStore(createServiceRoleClient());
}

export function GET(request: Request, context: Context) {
    return runApi(() => handleGetEquipment(request, serviceApiStore(), equipmentStore(), context.params.id));
}

export function PATCH(request: Request, context: Context) {
    return runApi(() => handlePatchEquipment(request, serviceApiStore(), equipmentStore(), context.params.id));
}

export function DELETE(request: Request, context: Context) {
    return runApi(() => handleDeleteEquipment(request, serviceApiStore(), equipmentStore(), context.params.id));
}
