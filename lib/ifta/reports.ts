import { iftaDieselTaxRate } from '@/lib/fuel/ifta-diesel-tax-rates';
import { dateInQuarter, quarterForDate, type IftaQuarter } from '@/lib/ifta/quarters';
import { createServiceRoleClient } from '@/lib/supabase/service-role';

export type IftaTripRow = {
    id: string;
    logDate: string;
    jurisdiction: string | null;
    miles: number;
    vehicleId: string | null;
    unitNumber: string | null;
    source: string;
    externalId: string | null;
    notes: string | null;
};

export type IftaFuelByState = {
    jurisdiction: string;
    gallons: number;
    totalCents: number;
};

export type IftaQuarterReport = {
    quarter: IftaQuarter;
    trips: IftaTripRow[];
    milesByState: Array<{ jurisdiction: string; miles: number; source: string }>;
    milesByTruck: Array<{ unitNumber: string; miles: number }>;
    fuelByState: IftaFuelByState[];
    filing: Array<{
        jurisdiction: string;
        miles: number;
        gallons: number;
        mpg: number | null;
        taxableGallons: number | null;
        taxRate: number;
        taxDue: number | null;
    }>;
};

function num(value: unknown): number {
    const parsed = typeof value === 'number' ? value : Number(value);
    return Number.isFinite(parsed) ? parsed : 0;
}

export async function loadIftaQuarterReport(tenantId: string, quarterKey?: string): Promise<IftaQuarterReport> {
    const quarter = quarterKey && /^\d{4}-Q[1-4]$/.test(quarterKey) ? quarterForDate(`${quarterKey.slice(0, 4)}-${String((Number(quarterKey.slice(6)) - 1) * 3 + 1).padStart(2, '0')}-01`) : quarterForDate(new Date());
    const admin = createServiceRoleClient();
    const [{ data: trips }, { data: units }, { data: fuel }] = await Promise.all([
        admin
            .from('ifta_trip_odometers')
            .select('id, log_date, jurisdiction, distance_miles, vehicle_id, source, external_id, notes')
            .eq('tenant_id', tenantId)
            .gte('log_date', quarter.start)
            .lte('log_date', quarter.end)
            .order('log_date', { ascending: false }),
        admin.from('equipment_units').select('unit_number, motive_vehicle_id').eq('tenant_id', tenantId),
        admin
            .from('fuel_purchases')
            .select('purchased_at, gallons, total_cents, jurisdiction, fuel_type')
            .eq('tenant_id', tenantId)
            .gte('purchased_at', `${quarter.start}T00:00:00.000Z`)
            .lte('purchased_at', `${quarter.end}T23:59:59.999Z`),
    ]);
    const unitByMotive = new Map(
        (units ?? [])
            .filter((row) => (row as { motive_vehicle_id?: string | null }).motive_vehicle_id)
            .map((row) => [String((row as { motive_vehicle_id: string }).motive_vehicle_id), String((row as { unit_number: string }).unit_number)]),
    );
    const tripRows: IftaTripRow[] = (trips ?? []).map((row) => {
        const record = row as Record<string, unknown>;
        const vehicleId = typeof record.vehicle_id === 'string' ? record.vehicle_id : null;
        return {
            id: String(record.id),
            logDate: String(record.log_date),
            jurisdiction: typeof record.jurisdiction === 'string' ? record.jurisdiction : null,
            miles: num(record.distance_miles),
            vehicleId,
            unitNumber: vehicleId ? (unitByMotive.get(vehicleId) ?? vehicleId) : null,
            source: typeof record.source === 'string' ? record.source : 'manual',
            externalId: typeof record.external_id === 'string' ? record.external_id : null,
            notes: typeof record.notes === 'string' ? record.notes : null,
        };
    });
    const milesByStateMap = new Map<string, { miles: number; source: string }>();
    const milesByTruckMap = new Map<string, number>();
    for (const trip of tripRows) {
        if (trip.jurisdiction) {
            const current = milesByStateMap.get(trip.jurisdiction) ?? { miles: 0, source: trip.source };
            current.miles += trip.miles;
            if (trip.source === 'motive') {
                current.source = 'motive';
            }
            milesByStateMap.set(trip.jurisdiction, current);
        }
        const truck = trip.unitNumber ?? 'Unassigned';
        milesByTruckMap.set(truck, (milesByTruckMap.get(truck) ?? 0) + trip.miles);
    }
    const fuelByStateMap = new Map<string, IftaFuelByState>();
    for (const row of fuel ?? []) {
        const record = row as { purchased_at: string; gallons: unknown; total_cents: unknown; jurisdiction: string | null; fuel_type: string | null };
        if (!dateInQuarter(record.purchased_at, quarter) || record.fuel_type === 'def' || !record.jurisdiction) {
            continue;
        }
        const current = fuelByStateMap.get(record.jurisdiction) ?? { jurisdiction: record.jurisdiction, gallons: 0, totalCents: 0 };
        current.gallons += num(record.gallons);
        current.totalCents += num(record.total_cents);
        fuelByStateMap.set(record.jurisdiction, current);
    }
    const totalMiles = tripRows.reduce((sum, trip) => sum + trip.miles, 0);
    const totalGallons = Array.from(fuelByStateMap.values()).reduce((sum, row) => sum + row.gallons, 0);
    const mpg = totalGallons > 0 ? totalMiles / totalGallons : null;
    const states = new Set([...Array.from(milesByStateMap.keys()), ...Array.from(fuelByStateMap.keys())]);
    return {
        quarter,
        trips: tripRows,
        milesByState: Array.from(milesByStateMap.entries())
            .map(([jurisdiction, row]) => ({ jurisdiction, miles: Math.round(row.miles * 10) / 10, source: row.source }))
            .sort((a, b) => a.jurisdiction.localeCompare(b.jurisdiction)),
        milesByTruck: Array.from(milesByTruckMap.entries())
            .map(([unitNumber, miles]) => ({ unitNumber, miles: Math.round(miles * 10) / 10 }))
            .sort((a, b) => a.unitNumber.localeCompare(b.unitNumber)),
        fuelByState: Array.from(fuelByStateMap.values()).sort((a, b) => a.jurisdiction.localeCompare(b.jurisdiction)),
        filing: Array.from(states)
            .sort()
            .map((jurisdiction) => {
                const miles = milesByStateMap.get(jurisdiction)?.miles ?? 0;
                const gallons = fuelByStateMap.get(jurisdiction)?.gallons ?? 0;
                const taxableGallons = mpg && mpg > 0 ? miles / mpg : null;
                const taxRate = iftaDieselTaxRate(jurisdiction);
                const taxDue = taxableGallons == null ? null : (taxableGallons - gallons) * taxRate;
                return {
                    jurisdiction,
                    miles: Math.round(miles * 10) / 10,
                    gallons: Math.round(gallons * 1000) / 1000,
                    mpg: mpg == null ? null : Math.round(mpg * 100) / 100,
                    taxableGallons: taxableGallons == null ? null : Math.round(taxableGallons * 1000) / 1000,
                    taxRate,
                    taxDue: taxDue == null ? null : Math.round(taxDue * 100) / 100,
                };
            }),
    };
}

export async function listLoadStateMiles(tenantId: string, loadId: string): Promise<Array<{ jurisdiction: string; miles: number; source: string }>> {
    try {
        const admin = createServiceRoleClient();
        const { data, error } = await admin
            .from('ifta_load_state_miles')
            .select('jurisdiction, miles, source')
            .eq('tenant_id', tenantId)
            .eq('load_id', loadId)
            .order('jurisdiction');
        if (error || !data) {
            return [];
        }
        return data.map((row) => ({
            jurisdiction: String(row.jurisdiction),
            miles: num(row.miles),
            source: String(row.source ?? 'motive'),
        }));
    } catch {
        return [];
    }
}
