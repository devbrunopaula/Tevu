import { communicationDisplayName } from '@/lib/communication/display-name';
import {
    emptyCreateLoadForm,
    formFromPayload,
    isCreateLoadDraftStatus,
    type CreateLoadDraftSummary,
    type CreateLoadFormValue,
    type CreateLoadOptions,
} from '@/lib/loads/create-form';
import { getLoadParsedPayload, getTenantLoad, listTenantDraftLoads } from '@/lib/loads/queries';
import { createClient } from '@/lib/supabase/server';
import { isUuid } from '@/lib/loads/files';
import type { AppRole } from '@/lib/auth/access';

type MemberRow = { user_id: string; full_name: string | null; email?: string | null };
type TruckSetupRow = {
    truck_unit_number: string | null;
    trailer_number: string | null;
    equipment_type: string | null;
};

export type CreateLoadPageData = {
    options: CreateLoadOptions;
    form: CreateLoadFormValue;
    draftId: string | null;
    drafts: CreateLoadDraftSummary[];
};

export async function getCreateLoadPageData(input: {
    tenantId: string | null;
    role: AppRole;
    draftId: string | null;
}): Promise<CreateLoadPageData> {
    const [options, listed] = await Promise.all([
        loadCreateLoadOptions(input.tenantId),
        input.tenantId ? listTenantDraftLoads(input.tenantId) : Promise.resolve({ loads: [], error: null }),
    ]);
    const drafts: CreateLoadDraftSummary[] = (listed.loads ?? []).map((load) => ({
        id: load.id,
        loadNumber: load.loadNumber,
        agencyName: load.customerName ?? load.brokerOrAgent,
        origin: [load.originCity, load.originState].filter(Boolean).join(', ') || null,
        updatedAt: load.updatedAt,
    }));

    const requested = input.draftId && isUuid(input.draftId) ? input.draftId : null;
    if (requested && input.tenantId) {
        const loaded = await getTenantLoad(requested, { role: input.role, tenantId: input.tenantId });
        if (loaded.load && isCreateLoadDraftStatus(loaded.load.status)) {
            const payload = await getLoadParsedPayload(loaded.load.id, loaded.tenantId ?? input.tenantId);
            return {
                options,
                form: formFromPayload(payload, emptyCreateLoadForm({ equipmentType: options.defaultEquipment })),
                draftId: loaded.load.id,
                drafts,
            };
        }
    }

    return {
        options,
        form: emptyCreateLoadForm({
            equipmentType: options.defaultEquipment,
            truckNumber: options.trucks[0] ?? null,
            trailerNumber: options.trailers[0] ?? null,
        }),
        draftId: null,
        drafts,
    };
}

async function loadCreateLoadOptions(tenantId: string | null): Promise<CreateLoadOptions> {
    if (!tenantId) {
        return { drivers: [], trucks: [], trailers: [], defaultEquipment: 'Dry Van' };
    }
    try {
        const supabase = createClient();
        const [members, setup] = await Promise.all([
            supabase.rpc('list_tenant_members', { p_tenant_id: tenantId }),
            supabase.from('tenant_truck_setup').select('truck_unit_number, trailer_number, equipment_type').eq('tenant_id', tenantId).maybeSingle(),
        ]);
        const drivers = Array.isArray(members.data)
            ? (members.data as MemberRow[])
                  .map((row) => communicationDisplayName(null, row.full_name, row.email ?? null))
                  .filter((name) => name.trim().length > 0)
            : [];
        const truck = (setup.data as TruckSetupRow | null) ?? null;
        const trucks = truck?.truck_unit_number?.trim() ? [truck.truck_unit_number.trim()] : [];
        const trailers = truck?.trailer_number?.trim() ? [truck.trailer_number.trim()] : [];
        return {
            drivers,
            trucks,
            trailers,
            defaultEquipment: truck?.equipment_type?.trim() || 'Dry Van',
        };
    } catch {
        return { drivers: [], trucks: [], trailers: [], defaultEquipment: 'Dry Van' };
    }
}

