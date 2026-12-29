import { firstCompany, motiveGetJson, motivePaginate } from '@/lib/integrations/motive/client';
import { getValidMotiveAccessToken } from '@/lib/integrations/motive/tokens';
import { getPublicIntegration, markMotiveSynced, writeSyncLog } from '@/lib/integrations/store';
import { parseMotiveSyncSettings } from '@/lib/integrations/sync-settings';
import { createServiceRoleClient } from '@/lib/supabase/service-role';

function text(value: unknown): string | null {
    if (typeof value === 'string' && value.trim()) {
        return value.trim();
    }
    if (typeof value === 'number' && Number.isFinite(value)) {
        return String(value);
    }
    return null;
}

function num(value: unknown): number | null {
    if (typeof value === 'number' && Number.isFinite(value)) {
        return value;
    }
    if (typeof value === 'string' && value.trim()) {
        const parsed = Number(value);
        return Number.isFinite(parsed) ? parsed : null;
    }
    return null;
}

function asRecord(value: unknown): Record<string, unknown> | null {
    return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

async function stageRows(
    tenantId: string,
    integrationId: string,
    feed: string,
    rows: Record<string, unknown>[],
    idFor: (row: Record<string, unknown>, index: number) => string,
) {
    if (rows.length === 0) {
        return 0;
    }
    const admin = createServiceRoleClient();
    const payload = rows.map((row, index) => ({
        tenant_id: tenantId,
        integration_id: integrationId,
        provider: 'motive',
        feed,
        external_id: idFor(row, index),
        payload: row,
    }));
    const { error } = await admin.from('integration_sync_staging').upsert(payload, { onConflict: 'tenant_id,provider,feed,external_id' });
    if (error) {
        throw error;
    }
    return payload.length;
}

async function syncVehicles(tenantId: string, accessToken: string): Promise<number> {
    const admin = createServiceRoleClient();
    const vehicles = await motivePaginate(accessToken, '/v1/vehicles', ['vehicles']);
    let upserted = 0;
    for (const vehicle of vehicles) {
        const motiveId = text(vehicle.id);
        const unitNumber = text(vehicle.number) ?? text(vehicle.name) ?? (motiveId ? `M-${motiveId}` : null);
        if (!motiveId || !unitNumber) {
            continue;
        }
        const vin = text(vehicle.vin);
        const odometer = Math.max(0, Math.round(num(vehicle.odometer) ?? num(vehicle.current_odometer) ?? 0));
        const patch = {
            tenant_id: tenantId,
            unit_number: unitNumber.slice(0, 40),
            unit_type: 'tractor',
            make: text(vehicle.make),
            model: text(vehicle.model),
            model_year: num(vehicle.year),
            vin,
            license_plate: text(vehicle.license_plate_number) ?? text(vehicle.license_plate),
            current_odometer: odometer,
            motive_vehicle_id: motiveId,
            status: 'active',
        };

        const existingByMotive = await admin
            .from('equipment_units')
            .select('id')
            .eq('tenant_id', tenantId)
            .eq('motive_vehicle_id', motiveId)
            .maybeSingle();
        if (existingByMotive.data?.id) {
            const { error } = await admin.from('equipment_units').update(patch).eq('id', existingByMotive.data.id).eq('tenant_id', tenantId);
            if (!error) upserted += 1;
            continue;
        }

        if (vin) {
            const existingByVin = await admin.from('equipment_units').select('id').eq('tenant_id', tenantId).eq('vin', vin).maybeSingle();
            if (existingByVin.data?.id) {
                const { error } = await admin.from('equipment_units').update(patch).eq('id', existingByVin.data.id).eq('tenant_id', tenantId);
                if (!error) upserted += 1;
                continue;
            }
        }

        const existingByUnit = await admin
            .from('equipment_units')
            .select('id')
            .eq('tenant_id', tenantId)
            .eq('unit_number', patch.unit_number)
            .maybeSingle();
        if (existingByUnit.data?.id) {
            const { error } = await admin.from('equipment_units').update(patch).eq('id', existingByUnit.data.id).eq('tenant_id', tenantId);
            if (!error) upserted += 1;
            continue;
        }

        const { error } = await admin.from('equipment_units').insert(patch);
        if (!error) upserted += 1;
    }
    return upserted;
}

async function syncFuel(tenantId: string, accessToken: string): Promise<number> {
    const admin = createServiceRoleClient();
    const purchases = await motivePaginate(accessToken, '/v1/fuel_purchases', ['fuel_purchases']);
    let upserted = 0;
    for (const purchase of purchases) {
        const motiveId = text(purchase.id);
        const gallons = num(purchase.gallons) ?? num(purchase.quantity);
        const purchasedAt = text(purchase.purchased_at) ?? text(purchase.date) ?? text(purchase.created_at);
        if (!motiveId || !gallons || gallons <= 0 || !purchasedAt) {
            continue;
        }
        const total = num(purchase.total) ?? num(purchase.cost) ?? 0;
        const totalCents = Math.max(0, Math.round(total > 1000 ? total : total * 100));
        const fuelTypeRaw = (text(purchase.fuel_type) ?? 'diesel').toLowerCase();
        const fuelType = fuelTypeRaw.includes('def') ? 'def' : fuelTypeRaw.includes('gas') ? 'gasoline' : 'diesel';
        const jurisdiction = (text(purchase.jurisdiction) ?? text(purchase.state) ?? '').toUpperCase();
        const row = {
            tenant_id: tenantId,
            purchased_at: purchasedAt,
            gallons,
            total_cents: totalCents,
            fuel_type: fuelType,
            vendor: text(purchase.vendor) ?? text(purchase.merchant),
            jurisdiction: /^[A-Z]{2}$/.test(jurisdiction) ? jurisdiction : null,
            vehicle_external_id: text(purchase.vehicle_id) ?? text(asRecord(purchase.vehicle)?.id),
            motive_fuel_purchase_id: motiveId,
            odometer: num(purchase.odometer) != null ? Math.round(num(purchase.odometer) as number) : null,
        };
        const existing = await admin
            .from('fuel_purchases')
            .select('id')
            .eq('tenant_id', tenantId)
            .eq('motive_fuel_purchase_id', motiveId)
            .maybeSingle();
        if (existing.data?.id) {
            const { error } = await admin.from('fuel_purchases').update(row).eq('id', existing.data.id).eq('tenant_id', tenantId);
            if (!error) upserted += 1;
        } else {
            const { error } = await admin.from('fuel_purchases').insert(row);
            if (!error) upserted += 1;
        }
    }
    return upserted;
}

async function syncIfta(tenantId: string, integrationId: string, accessToken: string): Promise<number> {
    const admin = createServiceRoleClient();
    const trips = await motivePaginate(accessToken, '/v1/ifta/trips', ['ifta_trips', 'trips']);
    const summary = await motivePaginate(accessToken, '/v1/ifta/summary', ['ifta_summary', 'summaries', 'vehicles']);
    await stageRows(tenantId, integrationId, 'ifta_trips', trips, (row, index) => text(row.id) ?? `trip-${index}`);
    await stageRows(tenantId, integrationId, 'ifta_summary', summary, (row, index) => text(row.id) ?? `summary-${index}`);

    let upserted = 0;
    for (const trip of trips) {
        const motiveId = text(trip.id);
        const logDate = (text(trip.date) ?? text(trip.start_time) ?? text(trip.created_at) ?? '').slice(0, 10);
        if (!motiveId || !/^\d{4}-\d{2}-\d{2}$/.test(logDate)) {
            continue;
        }
        const row = {
            tenant_id: tenantId,
            log_date: logDate,
            start_odometer: num(trip.start_odometer),
            end_odometer: num(trip.end_odometer),
            distance_miles: num(trip.distance) ?? num(trip.miles) ?? num(trip.distance_miles),
            vehicle_id: text(trip.vehicle_id) ?? text(asRecord(trip.vehicle)?.id),
            source: 'motive',
            motive_trip_id: motiveId,
        };
        const existing = await admin
            .from('ifta_trip_odometers')
            .select('id')
            .eq('tenant_id', tenantId)
            .eq('motive_trip_id', motiveId)
            .maybeSingle();
        if (existing.data?.id) {
            const { error } = await admin.from('ifta_trip_odometers').update(row).eq('id', existing.data.id).eq('tenant_id', tenantId);
            if (!error) upserted += 1;
        } else {
            const { error } = await admin.from('ifta_trip_odometers').insert(row);
            if (!error) upserted += 1;
        }
    }

    for (let index = 0; index < summary.length; index += 1) {
        const item = summary[index]!;
        const jurisdiction = (text(item.jurisdiction) ?? text(item.state) ?? '').toUpperCase();
        const miles = num(item.miles) ?? num(item.distance) ?? num(item.total_miles);
        const externalId = text(item.id) ?? `${text(item.vehicle_id) ?? 'fleet'}-${jurisdiction || 'xx'}-${index}`;
        const row = {
            tenant_id: tenantId,
            provider: 'motive',
            external_id: externalId,
            jurisdiction: /^[A-Z]{2}$/.test(jurisdiction) ? jurisdiction : null,
            miles,
            vehicle_external_id: text(item.vehicle_id) ?? text(asRecord(item.vehicle)?.id),
            period_start: (text(item.start_date) ?? '').slice(0, 10) || null,
            period_end: (text(item.end_date) ?? '').slice(0, 10) || null,
        };
        const { error } = await admin.from('ifta_state_mileage').upsert(row, { onConflict: 'tenant_id,provider,external_id' });
        if (!error) upserted += 1;
    }
    return upserted;
}

export async function runMotiveSync(tenantId: string): Promise<{ records: number; feeds: Record<string, number> }> {
    const integration = await getPublicIntegration(tenantId, 'motive');
    if (!integration || integration.status !== 'connected') {
        throw new Error('Motive is not connected.');
    }
    const settings = parseMotiveSyncSettings(integration.syncSettings);
    const accessToken = await getValidMotiveAccessToken(tenantId);
    const feeds: Record<string, number> = {};

    const runFeed = async (feed: string, enabled: boolean, work: () => Promise<number>) => {
        if (!enabled) {
            return;
        }
        const startedAt = new Date().toISOString();
        const logId = await writeSyncLog({
            tenantId,
            integrationId: integration.id,
            provider: 'motive',
            feed,
            status: 'running',
            startedAt,
        });
        try {
            const count = await work();
            feeds[feed] = count;
            await writeSyncLog({
                id: logId,
                tenantId,
                integrationId: integration.id,
                provider: 'motive',
                feed,
                status: 'success',
                recordsUpserted: count,
                startedAt,
                finishedAt: new Date().toISOString(),
            });
        } catch (error) {
            const message = error instanceof Error ? error.message : 'Sync failed.';
            await writeSyncLog({
                id: logId,
                tenantId,
                integrationId: integration.id,
                provider: 'motive',
                feed,
                status: 'error',
                error: message.slice(0, 2000),
                startedAt,
                finishedAt: new Date().toISOString(),
            });
            throw error;
        }
    };

    await runFeed('vehicles', settings.vehicles, () => syncVehicles(tenantId, accessToken));
    await runFeed('ifta', settings.ifta, () => syncIfta(tenantId, integration.id, accessToken));
    await runFeed('fuel', settings.fuel, () => syncFuel(tenantId, accessToken));

    const records = Object.values(feeds).reduce((sum, value) => sum + value, 0);
    await markMotiveSynced(tenantId, new Date().toISOString());
    return { records, feeds };
}

export async function fetchMotiveCompany(accessToken: string): Promise<{ id: string | null; name: string | null }> {
    const payload = await motiveGetJson(accessToken, '/v1/companies');
    return firstCompany(payload);
}
