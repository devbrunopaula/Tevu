import { createClient } from '@/lib/supabase/server';

export type FuelLogRecord = {
    id: string;
    purchasedAt: string;
    gallons: number;
    totalCents: number;
    jurisdiction: string | null;
    vendor: string | null;
    stationCity: string | null;
    odometer: number | null;
    source: string;
    notes: string | null;
};

export async function listFuelLog(tenantId: string): Promise<FuelLogRecord[]> {
    try {
        const supabase = createClient();
        const { data, error } = await supabase
            .from('fuel_purchases')
            .select('id, purchased_at, gallons, total_cents, jurisdiction, vendor, station_city, odometer, source, notes')
            .eq('tenant_id', tenantId)
            .order('purchased_at', { ascending: false })
            .limit(200);
        if (error || !data) {
            return [];
        }
        return data.map((row) => ({
            id: String(row.id),
            purchasedAt: String(row.purchased_at),
            gallons: Number(row.gallons ?? 0),
            totalCents: Number(row.total_cents ?? 0),
            jurisdiction: typeof row.jurisdiction === 'string' ? row.jurisdiction : null,
            vendor: typeof row.vendor === 'string' ? row.vendor : null,
            stationCity: typeof row.station_city === 'string' ? row.station_city : null,
            odometer: row.odometer == null ? null : Number(row.odometer),
            source: typeof row.source === 'string' ? row.source : 'manual',
            notes: typeof row.notes === 'string' ? row.notes : null,
        }));
    } catch {
        return [];
    }
}
