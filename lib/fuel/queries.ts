import type { FuelPurchaseRecord, FuelType } from '@/lib/fuel/types';
import { createClient } from '@/lib/supabase/server';

type FuelPurchaseRow = {
    id: string;
    purchased_at: string;
    gallons: number | string;
    total_cents: number | string;
    fuel_type: FuelType;
    vehicle_external_id?: string | null;
};

function asNumber(value: number | string | null | undefined): number {
    if (value == null) {
        return 0;
    }
    const parsed = typeof value === 'number' ? value : Number(value);
    return Number.isFinite(parsed) ? parsed : 0;
}

function mapRow(row: FuelPurchaseRow): FuelPurchaseRecord | null {
    const purchasedAt = new Date(row.purchased_at);
    if (Number.isNaN(purchasedAt.getTime())) {
        return null;
    }
    const gallons = asNumber(row.gallons);
    const totalCents = Math.round(asNumber(row.total_cents));
    if (gallons <= 0) {
        return null;
    }
    const vehicle = typeof row.vehicle_external_id === 'string' ? row.vehicle_external_id.trim() : '';
    return {
        id: row.id,
        purchasedAt,
        gallons,
        totalCents,
        fuelType: row.fuel_type,
        vehicleExternalId: vehicle || null,
    };
}

function missingVehicleColumn(message: string | undefined): boolean {
    return Boolean(message && /vehicle_external_id|schema cache/i.test(message));
}

export async function listTenantFuelPurchases(tenantId: string): Promise<FuelPurchaseRecord[]> {
    try {
        const supabase = createClient();
        const withVehicle = 'id, purchased_at, gallons, total_cents, fuel_type, vehicle_external_id';
        const base = 'id, purchased_at, gallons, total_cents, fuel_type';
        const run = (select: string) =>
            supabase.from('fuel_purchases').select(select).eq('tenant_id', tenantId).order('purchased_at', { ascending: false });
        const first = await run(withVehicle);
        const result = first.error && missingVehicleColumn(first.error.message) ? await run(base) : first;
        if (result.error) {
            return [];
        }
        return ((result.data as unknown as FuelPurchaseRow[] | null) ?? []).map(mapRow).filter((row): row is FuelPurchaseRecord => row != null);
    } catch {
        return [];
    }
}