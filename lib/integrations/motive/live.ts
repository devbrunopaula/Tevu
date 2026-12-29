import { createServiceRoleClient } from '@/lib/supabase/service-role';

export type TruckPosition = {
    motiveVehicleId: string;
    vehicleNumber: string | null;
    lat: number;
    lon: number;
    speedMph: number | null;
    heading: number | null;
    locatedAt: string;
    description: string | null;
    driverName: string | null;
};

export type DriverHosClock = {
    motiveDriverId: string;
    driverName: string | null;
    dutyStatus: string | null;
    driveHours: number | null;
    shiftHours: number | null;
    cycleHours: number | null;
};

export type StateMileageRow = {
    jurisdiction: string;
    miles: number;
    vehicleExternalId: string | null;
};

export type FaultAlert = {
    id: string;
    codeLabel: string | null;
    description: string | null;
    status: string;
    unitId: string | null;
    lastObservedAt: string | null;
};

function hours(seconds: unknown): number | null {
    const value = typeof seconds === 'number' ? seconds : Number(seconds);
    if (!Number.isFinite(value)) {
        return null;
    }
    return Math.round((value / 3600) * 10) / 10;
}

export async function listTruckPositions(tenantId: string): Promise<TruckPosition[]> {
    try {
        const admin = createServiceRoleClient();
        const { data, error } = await admin
            .from('vehicle_live_locations')
            .select('motive_vehicle_id, vehicle_number, lat, lon, speed_mph, heading, located_at, description, driver_name')
            .eq('tenant_id', tenantId)
            .order('located_at', { ascending: false });
        if (error || !data) {
            return [];
        }
        return data.map((row) => ({
            motiveVehicleId: String(row.motive_vehicle_id),
            vehicleNumber: typeof row.vehicle_number === 'string' ? row.vehicle_number : null,
            lat: Number(row.lat),
            lon: Number(row.lon),
            speedMph: row.speed_mph == null ? null : Number(row.speed_mph),
            heading: row.heading == null ? null : Number(row.heading),
            locatedAt: String(row.located_at),
            description: typeof row.description === 'string' ? row.description : null,
            driverName: typeof row.driver_name === 'string' ? row.driver_name : null,
        }));
    } catch {
        return [];
    }
}

export async function listDriverHos(tenantId: string): Promise<DriverHosClock[]> {
    try {
        const admin = createServiceRoleClient();
        const { data, error } = await admin
            .from('motive_available_time')
            .select('motive_driver_id, driver_name, duty_status, drive_seconds, shift_seconds, cycle_seconds')
            .eq('tenant_id', tenantId)
            .order('driver_name');
        if (error || !data) {
            return [];
        }
        return data.map((row) => ({
            motiveDriverId: String(row.motive_driver_id),
            driverName: typeof row.driver_name === 'string' ? row.driver_name : null,
            dutyStatus: typeof row.duty_status === 'string' ? row.duty_status : null,
            driveHours: hours(row.drive_seconds),
            shiftHours: hours(row.shift_seconds),
            cycleHours: hours(row.cycle_seconds),
        }));
    } catch {
        return [];
    }
}

export async function listStateMileage(tenantId: string): Promise<StateMileageRow[]> {
    try {
        const admin = createServiceRoleClient();
        const { data, error } = await admin
            .from('ifta_state_mileage')
            .select('jurisdiction, miles, vehicle_external_id')
            .eq('tenant_id', tenantId)
            .eq('provider', 'motive')
            .order('jurisdiction');
        if (error || !data) {
            return [];
        }
        return data
            .filter((row) => typeof row.jurisdiction === 'string')
            .map((row) => ({
                jurisdiction: String(row.jurisdiction),
                miles: Number(row.miles ?? 0),
                vehicleExternalId: typeof row.vehicle_external_id === 'string' ? row.vehicle_external_id : null,
            }));
    } catch {
        return [];
    }
}

export async function listFaultAlerts(tenantId: string): Promise<FaultAlert[]> {
    try {
        const admin = createServiceRoleClient();
        const { data, error } = await admin
            .from('equipment_fault_alerts')
            .select('id, code_label, code_description, status, unit_id, last_observed_at')
            .eq('tenant_id', tenantId)
            .eq('status', 'open')
            .order('last_observed_at', { ascending: false });
        if (error || !data) {
            return [];
        }
        return data.map((row) => ({
            id: String(row.id),
            codeLabel: typeof row.code_label === 'string' ? row.code_label : null,
            description: typeof row.code_description === 'string' ? row.code_description : null,
            status: String(row.status),
            unitId: typeof row.unit_id === 'string' ? row.unit_id : null,
            lastObservedAt: typeof row.last_observed_at === 'string' ? row.last_observed_at : null,
        }));
    } catch {
        return [];
    }
}

export function positionForTruck(positions: TruckPosition[], truckNumber: string | null | undefined): TruckPosition | null {
    const needle = (truckNumber ?? '').trim().toLowerCase();
    if (!needle || needle === '—') {
        return null;
    }
    return positions.find((row) => (row.vehicleNumber ?? '').trim().toLowerCase() === needle) ?? null;
}

export function hosForDriver(clocks: DriverHosClock[], driverName: string | null | undefined): DriverHosClock | null {
    const needle = (driverName ?? '').trim().toLowerCase();
    if (!needle || needle === 'unassigned') {
        return clocks[0] ?? null;
    }
    return clocks.find((row) => (row.driverName ?? '').trim().toLowerCase() === needle) ?? null;
}
