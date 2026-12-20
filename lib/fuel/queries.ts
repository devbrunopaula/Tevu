import type { FuelPurchaseRecord, FuelType } from '@/lib/fuel/types';
import { createClient } from '@/lib/supabase/server';

type FuelPurchaseRow = {
    id: string;
    purchased_at: string;
    gallons: number | string;
    total_cents: number | string;
    fuel_type: FuelType;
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
    return {
        id: row.id,
        purchasedAt,
        gallons,
        totalCents,
        fuelType: row.fuel_type,
    };
}

export async function listTenantFuelPurchases(tenantId: string): Promise<FuelPurchaseRecord[]> {
    try {
        const supabase = createClient();
        const { data, error } = await supabase
            .from('fuel_purchases')
            .select('id, purchased_at, gallons, total_cents, fuel_type')
            .eq('tenant_id', tenantId)
            .order('purchased_at', { ascending: false });
        if (error) {
            return [];
        }
        return ((data as FuelPurchaseRow[] | null) ?? []).map(mapRow).filter((row): row is FuelPurchaseRecord => row != null);
    } catch {
        return [];
    }
}