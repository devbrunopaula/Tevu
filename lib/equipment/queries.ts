import { mapDvirRow, mapLogRow, mapScheduleRow, mapUnitRow } from '@/lib/equipment/map';
import type { DvirRecord, EquipmentUnitRecord, MaintenanceLogRecord, PmScheduleRecord } from '@/lib/equipment/types';
import { createClient } from '@/lib/supabase/server';

const UNAVAILABLE = 'Equipment records are unavailable right now.';

export type EquipmentBoardData = {
    units: EquipmentUnitRecord[];
    logs: MaintenanceLogRecord[];
    schedules: PmScheduleRecord[];
    dvirs: DvirRecord[];
    error: string | null;
};

export async function listEquipmentBoard(tenantId: string): Promise<EquipmentBoardData> {
    const supabase = createClient();
    const [units, logs, schedules, dvirs] = await Promise.all([
        supabase.from('equipment_units').select('*').eq('tenant_id', tenantId).order('unit_number', { ascending: true }),
        supabase.from('equipment_maintenance_logs').select('*').eq('tenant_id', tenantId).order('service_date', { ascending: false }),
        supabase.from('equipment_pm_schedules').select('*').eq('tenant_id', tenantId).order('service_name', { ascending: true }),
        supabase.from('equipment_dvirs').select('*').eq('tenant_id', tenantId).order('inspected_at', { ascending: false }),
    ]);

    if (units.error || logs.error || schedules.error || dvirs.error) {
        return { units: [], logs: [], schedules: [], dvirs: [], error: UNAVAILABLE };
    }

    return {
        units: ((units.data as Record<string, unknown>[] | null) ?? []).map(mapUnitRow),
        logs: ((logs.data as Record<string, unknown>[] | null) ?? []).map(mapLogRow),
        schedules: ((schedules.data as Record<string, unknown>[] | null) ?? []).map(mapScheduleRow),
        dvirs: ((dvirs.data as Record<string, unknown>[] | null) ?? []).map(mapDvirRow),
        error: null,
    };
}
