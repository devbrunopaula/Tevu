'use server';

import { requireAccess } from '@/lib/auth/session';
import { motiveFeedLocks } from '@/lib/integrations/motive/locks';
import { recordTenantActivity } from '@/lib/activity/tenant';
import { createClient } from '@/lib/supabase/server';
import { revalidatePath } from 'next/cache';

export type FuelActionResult = { ok: true } | { ok: false; error: string };

function revalidateFuel() {
    revalidatePath('/fuel');
    revalidatePath('/ifta');
    revalidatePath('/ifta/state-mileage');
    revalidatePath('/ifta/filing');
}

export async function addManualFuelPurchase(input: {
    purchasedAt: string;
    gallons: number;
    totalCents: number;
    jurisdiction: string;
    vendor?: string;
    stationCity?: string;
    odometer?: number | null;
    vehicleExternalId?: string;
}): Promise<FuelActionResult> {
    const access = await requireAccess('/fuel');
    if (!access.tenant || (access.role !== 'tenant_owner' && access.role !== 'dispatcher' && access.role !== 'platform_super_admin')) {
        return { ok: false, error: 'Only office roles can add fuel.' };
    }
    const locks = await motiveFeedLocks(access.tenant.id);
    if (locks.fuel) {
        return { ok: false, error: 'Synced automatically from Motive.' };
    }
    const jurisdiction = input.jurisdiction.trim().toUpperCase();
    if (!(input.gallons > 0) || !/^[A-Z]{2}$/.test(jurisdiction)) {
        return { ok: false, error: 'Enter gallons and a two-letter state.' };
    }
    const supabase = createClient();
    const { error } = await supabase.from('fuel_purchases').insert({
        tenant_id: access.tenant.id,
        purchased_at: input.purchasedAt,
        gallons: input.gallons,
        total_cents: Math.max(0, Math.round(input.totalCents)),
        fuel_type: 'diesel',
        jurisdiction,
        vendor: input.vendor?.trim() || null,
        station_city: input.stationCity?.trim() || null,
        odometer: input.odometer ?? null,
        vehicle_external_id: input.vehicleExternalId?.trim() || null,
        source: 'manual',
    });
    if (error) {
        return { ok: false, error: error.message };
    }
    await recordTenantActivity({
        tenantId: access.tenant.id,
        area: 'fuel',
        action: 'fuel.created',
        summary: `Added a fuel purchase of ${input.gallons} gallons in ${jurisdiction}`,
        entityType: 'fuel_purchase',
        after: { gallons: input.gallons, jurisdiction, total_cents: Math.max(0, Math.round(input.totalCents)) },
    });
    revalidateFuel();
    return { ok: true };
}

export async function saveFuelNotes(id: string, notes: string): Promise<FuelActionResult> {
    const access = await requireAccess('/fuel');
    if (!access.tenant) {
        return { ok: false, error: 'This account is not linked to a company.' };
    }
    const supabase = createClient();
    const { error } = await supabase
        .from('fuel_purchases')
        .update({ notes: notes.trim().slice(0, 2000) || null })
        .eq('tenant_id', access.tenant.id)
        .eq('id', id);
    if (error) {
        return { ok: false, error: error.message };
    }
    revalidateFuel();
    return { ok: true };
}

export async function addManualStateMiles(input: { logDate: string; truck: string; state: string; miles: number }): Promise<FuelActionResult> {
    const access = await requireAccess('/ifta');
    if (!access.tenant || (access.role !== 'tenant_owner' && access.role !== 'dispatcher' && access.role !== 'platform_super_admin')) {
        return { ok: false, error: 'Only office roles can add state miles.' };
    }
    const locks = await motiveFeedLocks(access.tenant.id);
    if (locks.ifta) {
        return { ok: false, error: 'Synced automatically from Motive.' };
    }
    const state = input.state.trim().toUpperCase();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.logDate) || !/^[A-Z]{2}$/.test(state) || !(input.miles > 0) || !input.truck.trim()) {
        return { ok: false, error: 'Enter a date, truck, state, and miles.' };
    }
    const supabase = createClient();
    const { error } = await supabase.from('ifta_trip_odometers').insert({
        tenant_id: access.tenant.id,
        log_date: input.logDate,
        distance_miles: input.miles,
        vehicle_id: input.truck.trim(),
        jurisdiction: state,
        source: 'manual',
    });
    if (error) {
        return { ok: false, error: error.message };
    }
    revalidateFuel();
    return { ok: true };
}

export async function saveIftaTripNotes(id: string, notes: string): Promise<FuelActionResult> {
    const access = await requireAccess('/ifta');
    if (!access.tenant) {
        return { ok: false, error: 'This account is not linked to a company.' };
    }
    const supabase = createClient();
    const { error } = await supabase
        .from('ifta_trip_odometers')
        .update({ notes: notes.trim().slice(0, 2000) || null })
        .eq('tenant_id', access.tenant.id)
        .eq('id', id);
    if (error) {
        return { ok: false, error: error.message };
    }
    revalidateFuel();
    return { ok: true };
}
