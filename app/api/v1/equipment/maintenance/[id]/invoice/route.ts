import { handleGetMaintenanceInvoice, handleUploadMaintenanceInvoice } from '@/lib/api/v1/equipment-handlers';
import { SupabaseEquipmentStore } from '@/lib/api/v1/equipment-supabase-store';
import { runApi, serviceApiStore } from '@/lib/api/v1/runtime';
import { createServiceRoleClient } from '@/lib/supabase/service-role';

export const dynamic = 'force-dynamic';

type Context = { params: { id: string } };

function equipmentStore() {
    return new SupabaseEquipmentStore(createServiceRoleClient());
}

export function GET(request: Request, context: Context) {
    return runApi(() => handleGetMaintenanceInvoice(request, serviceApiStore(), equipmentStore(), context.params.id));
}

export function POST(request: Request, context: Context) {
    return runApi(() => handleUploadMaintenanceInvoice(request, serviceApiStore(), equipmentStore(), context.params.id));
}
