import { MotiveApiError, firstCompany, motiveGetJson, motivePaginate, motivePostQuery } from '@/lib/integrations/motive/client';
import { matchMotiveDriver, matchMotiveTruck } from '@/lib/integrations/motive/match';
import { loadReadyForEldMiles, milesFromEldPoints } from '@/lib/integrations/motive/load-miles';
import { allocateIftaTrips } from '@/lib/ifta/allocate';
import { motiveWebhookRegistrationUrl } from '@/lib/integrations/motive/webhooks';
import { markMotiveNeedsReauth } from '@/lib/integrations/store';
import { fuelPurchaseMatches } from '@/lib/integrations/motive/fuel-dedupe';
import { iftaConflictKey, logMotiveMerge, sameCalendarDay } from '@/lib/integrations/motive/merge';
import { iftaBackfillWindow } from '@/lib/ifta/quarters';
import { searchExtrasFromPayload } from '@/lib/loads/search';
import { MotiveReauthError, refreshMotiveAccessTokenForRun } from '@/lib/integrations/motive/tokens';
import {
    acquireMotiveSyncLock,
    getPublicIntegration,
    markMotiveSynced,
    readMotiveSyncCursors,
    releaseMotiveSyncLock,
    saveMotiveFeedStatus,
    saveMotiveSyncCursors,
    writeSyncLog,
} from '@/lib/integrations/store';
import { parseMotiveSyncSettings, type MotiveFeedStatus } from '@/lib/integrations/sync-settings';
import { createServiceRoleClient } from '@/lib/supabase/service-role';

export type MotiveSyncScope = 'all' | 'locations' | 'hos';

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

function isoDay(date: Date): string {
    return date.toISOString().slice(0, 10);
}

function daysAgo(days: number): string {
    return isoDay(new Date(Date.now() - days * 24 * 60 * 60 * 1000));
}

function normalizeName(value: string): string {
    return value.trim().toLowerCase().replace(/\s+/g, ' ');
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

async function insertMotiveBreadcrumb(input: {
    tenantId: string;
    vehicleId: string;
    lat: number;
    lon: number;
    locatedAt: string;
    speed: number | null;
    heading: number | null;
    odometer: number | null;
}): Promise<boolean> {
    const admin = createServiceRoleClient();
    const existing = await admin
        .from('gps_breadcrumbs')
        .select('id')
        .eq('tenant_id', input.tenantId)
        .eq('vehicle_id', input.vehicleId)
        .eq('recorded_at', input.locatedAt)
        .eq('source', 'motive')
        .maybeSingle();
    if (existing.data?.id) {
        return false;
    }
    const { error } = await admin.from('gps_breadcrumbs').insert({
        tenant_id: input.tenantId,
        vehicle_id: input.vehicleId,
        lat: input.lat,
        lng: input.lon,
        recorded_at: input.locatedAt,
        speed_mph: input.speed,
        heading: input.heading,
        odometer: input.odometer,
        source: 'motive',
    });
    return !error;
}

async function unitIdForMotiveVehicle(tenantId: string, motiveVehicleId: string | null, vehicleNumber: string | null): Promise<string | null> {
    const admin = createServiceRoleClient();
    if (motiveVehicleId) {
        const byMotive = await admin.from('equipment_units').select('id').eq('tenant_id', tenantId).eq('motive_vehicle_id', motiveVehicleId).maybeSingle();
        if (byMotive.data?.id) {
            return String(byMotive.data.id);
        }
    }
    if (vehicleNumber) {
        const byUnit = await admin.from('equipment_units').select('id').eq('tenant_id', tenantId).eq('unit_number', vehicleNumber).maybeSingle();
        if (byUnit.data?.id) {
            return String(byUnit.data.id);
        }
    }
    return null;
}

async function syncVehicles(tenantId: string, accessToken: string, updatedAfter: string | null): Promise<number> {
    const admin = createServiceRoleClient();
    const query: Record<string, string> = updatedAfter ? { updated_after: updatedAfter } : {};
    const vehicles = await motivePaginate(accessToken, '/v1/vehicles', ['vehicles'], query);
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
            source: 'motive',
            external_id: motiveId,
            status: 'active',
        };

        const { data: units } = await admin.from('equipment_units').select('id, motive_vehicle_id, vin, unit_number, status').eq('tenant_id', tenantId);
        const decision = matchMotiveTruck(
            { motiveId, vin, unitNumber: patch.unit_number },
            (units ?? []).map((unit) => ({
                id: String((unit as { id: string }).id),
                motiveVehicleId: text((unit as { motive_vehicle_id?: unknown }).motive_vehicle_id),
                vin: text((unit as { vin?: unknown }).vin),
                unitNumber: String((unit as { unit_number?: unknown }).unit_number ?? ''),
                status: String((unit as { status?: unknown }).status ?? 'active'),
            })),
        );
        if (decision.kind === 'review') {
            await admin.from('motive_match_reviews').upsert(
                {
                    tenant_id: tenantId,
                    kind: 'truck',
                    motive_id: motiveId,
                    reason: decision.reason,
                    label: `${patch.unit_number}${vin ? ` · ${vin}` : ''}`,
                    candidates: decision.candidates.map((unit) => ({ id: unit.id, unitNumber: unit.unitNumber, vin: unit.vin })),
                    status: 'open',
                },
                { onConflict: 'tenant_id,kind,motive_id' },
            );
            continue;
        }
        if (decision.kind === 'match') {
            const { error } = await admin.from('equipment_units').update(patch).eq('id', decision.value.id).eq('tenant_id', tenantId);
            if (!error) upserted += 1;
            continue;
        }
        const { error } = await admin.from('equipment_units').insert(patch);
        if (!error) upserted += 1;
    }
    return upserted;
}

async function loadTenantPeople(tenantId: string): Promise<Array<{ userId: string; email: string; name: string; phone: string; username: string }>> {
    const admin = createServiceRoleClient();
    const { data: memberships } = await admin.from('tenant_memberships').select('user_id').eq('tenant_id', tenantId).eq('status', 'active');
    const ids = (memberships ?? []).map((row) => String((row as { user_id: string }).user_id));
    if (ids.length === 0) {
        return [];
    }
    const { data: profiles } = await admin.from('user_profiles').select('id, email, full_name, phone').in('id', ids);
    return (profiles ?? []).map((row) => {
        const record = row as Record<string, unknown>;
        const email = (text(record.email) ?? '').toLowerCase();
        return {
            userId: String(record.id),
            email,
            name: normalizeName(text(record.full_name) ?? ''),
            phone: text(record.phone) ?? '',
            username: email.split('@')[0] ?? '',
        };
    });
}

async function syncDrivers(tenantId: string, accessToken: string, updatedAfter: string | null): Promise<number> {
    const admin = createServiceRoleClient();
    const query: Record<string, string> = { role: 'driver' };
    if (updatedAfter) {
        query.updated_after = updatedAfter;
    }
    const users = await motivePaginate(accessToken, '/v1/users', ['users'], query);
    const people = await loadTenantPeople(tenantId);
    let upserted = 0;
    for (const user of users) {
        const motiveId = text(user.id);
        if (!motiveId || (text(user.role) && text(user.role) !== 'driver')) {
            continue;
        }
        const email = (text(user.email) ?? '').toLowerCase();
        const firstName = text(user.first_name);
        const lastName = text(user.last_name);
        const decision = matchMotiveDriver(
            { email: email || null, username: text(user.username), phone: text(user.phone) },
            people.map((person) => ({ userId: person.userId, email: person.email, phone: person.phone, username: person.username })),
        );
        if (decision.kind === 'review') {
            await admin.from('motive_match_reviews').upsert(
                {
                    tenant_id: tenantId,
                    kind: 'driver',
                    motive_id: motiveId,
                    reason: decision.reason,
                    label: `${firstName ?? ''} ${lastName ?? ''}`.trim() || motiveId,
                    candidates: decision.candidates.map((person) => ({ userId: person.userId, email: person.email })),
                    status: 'open',
                },
                { onConflict: 'tenant_id,kind,motive_id' },
            );
        }
        const matched = decision.kind === 'match' ? decision.value : null;
        const license = (text(user.drivers_license_state) ?? '').toUpperCase();
        const row = {
            tenant_id: tenantId,
            motive_driver_id: motiveId,
            user_id: matched?.userId ?? null,
            first_name: firstName,
            last_name: lastName,
            email: email || null,
            license_state: /^[A-Z]{2}$/.test(license) ? license : null,
            status: text(user.status),
            matched_by: decision.kind === 'match' ? decision.matchedBy : null,
        };
        const { error } = await admin.from('motive_driver_links').upsert(row, { onConflict: 'tenant_id,motive_driver_id' });
        if (!error) upserted += 1;
    }
    return upserted;
}

async function syncLocations(tenantId: string, accessToken: string): Promise<number> {
    const admin = createServiceRoleClient();
    const vehicles = await motivePaginate(accessToken, '/v2/vehicle_locations', ['vehicles']);
    let upserted = 0;
    for (const vehicle of vehicles) {
        const motiveId = text(vehicle.id);
        const location = asRecord(vehicle.current_location);
        const lat = num(location?.lat);
        const lon = num(location?.lon);
        const locatedAt = text(location?.located_at);
        if (!motiveId || lat == null || lon == null || !locatedAt) {
            continue;
        }
        const driver = asRecord(vehicle.current_driver);
        const driverName = driver ? `${text(driver.first_name) ?? ''} ${text(driver.last_name) ?? ''}`.trim() : '';
        const vehicleNumber = text(vehicle.number);
        const unitId = await unitIdForMotiveVehicle(tenantId, motiveId, vehicleNumber);
        const speed = num(location?.speed);
        const heading = num(location?.bearing);
        const row = {
            tenant_id: tenantId,
            motive_vehicle_id: motiveId,
            unit_id: unitId,
            vehicle_number: vehicleNumber,
            lat,
            lon,
            speed_mph: speed,
            heading: heading != null && heading >= 0 && heading <= 360 ? heading : null,
            located_at: locatedAt,
            description: text(location?.description),
            motive_driver_id: text(driver?.id),
            driver_name: driverName || null,
        };
        const { error } = await admin.from('vehicle_live_locations').upsert(row, { onConflict: 'tenant_id,motive_vehicle_id' });
        if (error) {
            continue;
        }
        upserted += 1;
        const odometer = num(location?.true_odometer) ?? num(location?.odometer);
        if (unitId && odometer != null && odometer >= 0) {
            await admin.from('equipment_units').update({ current_odometer: Math.round(odometer) }).eq('id', unitId).eq('tenant_id', tenantId);
        }
        await insertMotiveBreadcrumb({
            tenantId,
            vehicleId: motiveId,
            lat,
            lon,
            locatedAt,
            speed,
            heading: heading != null && heading >= 0 && heading <= 360 ? heading : null,
            odometer,
        });
    }
    return upserted;
}

async function syncLocationHistory(tenantId: string, accessToken: string, startDate: string, endDate: string): Promise<number> {
    const admin = createServiceRoleClient();
    const { data: units } = await admin.from('equipment_units').select('motive_vehicle_id').eq('tenant_id', tenantId).not('motive_vehicle_id', 'is', null);
    let upserted = 0;
    for (const unit of units ?? []) {
        const vehicleId = text((unit as { motive_vehicle_id?: unknown }).motive_vehicle_id);
        if (!vehicleId) {
            continue;
        }
        const payload = await motiveGetJson(accessToken, `/v2/vehicle_locations/${vehicleId}`, {
            start_date: startDate,
            end_date: endDate,
        });
        const root = asRecord(payload);
        const points = Array.isArray(root?.vehicle_locations)
            ? root.vehicle_locations
            : Array.isArray(payload)
              ? payload
              : [];
        for (const point of points) {
            const record = asRecord(point);
            const location = asRecord(record?.vehicle_location) ?? record;
            const lat = num(location?.lat);
            const lon = num(location?.lon);
            const locatedAt = text(location?.located_at);
            if (lat == null || lon == null || !locatedAt) {
                continue;
            }
            const inserted = await insertMotiveBreadcrumb({
                tenantId,
                vehicleId,
                lat,
                lon,
                locatedAt,
                speed: num(location?.speed),
                heading: num(location?.bearing),
                odometer: num(location?.true_odometer) ?? num(location?.odometer),
            });
            if (inserted) upserted += 1;
        }
    }
    return upserted;
}

async function syncFuel(tenantId: string, accessToken: string, startDate: string, endDate: string): Promise<number> {
    const admin = createServiceRoleClient();
    const purchases = await motivePaginate(accessToken, '/v1/fuel_purchases', ['fuel_purchases'], { start_date: startDate, end_date: endDate });
    const { data: existingRows } = await admin
        .from('fuel_purchases')
        .select('id, purchased_at, gallons, jurisdiction, vendor, station_city, motive_fuel_purchase_id, vehicle_external_id, source, notes, receipt_storage_path')
        .eq('tenant_id', tenantId);
    let upserted = 0;
    for (const purchase of purchases) {
        const motiveId = text(purchase.id);
        const gallons = num(purchase.fuel) ?? num(purchase.gallons) ?? num(purchase.quantity);
        const purchasedAt = text(purchase.purchased_at) ?? text(purchase.date) ?? text(purchase.created_at);
        if (!motiveId || !gallons || gallons <= 0 || !purchasedAt) {
            continue;
        }
        const total = num(purchase.total_cost) ?? num(purchase.total) ?? num(purchase.cost) ?? 0;
        const totalCents = Math.max(0, Math.round(total > 1000 ? total : total * 100));
        const fuelTypeRaw = (text(purchase.fuel_type) ?? 'diesel').toLowerCase();
        const fuelType = fuelTypeRaw.includes('def') ? 'def' : fuelTypeRaw.includes('gas') ? 'gasoline' : 'diesel';
        const jurisdiction = (text(purchase.jurisdiction) ?? text(purchase.state) ?? '').toUpperCase();
        const vendor = text(purchase.vendor) ?? text(purchase.merchant);
        const row = {
            tenant_id: tenantId,
            purchased_at: purchasedAt,
            gallons,
            total_cents: totalCents,
            fuel_type: fuelType,
            vendor,
            jurisdiction: /^[A-Z]{2}$/.test(jurisdiction) ? jurisdiction : null,
            vehicle_external_id: text(purchase.vehicle_id) ?? text(asRecord(purchase.vehicle)?.id),
            motive_fuel_purchase_id: motiveId,
            source: 'motive',
            external_id: motiveId,
            station_city: text(purchase.city) ?? text(asRecord(purchase.location)?.city),
            station_address: text(purchase.location) ?? text(asRecord(purchase.location)?.address) ?? vendor,
            odometer: num(purchase.odometer) != null ? Math.round(num(purchase.odometer) as number) : null,
        };
        const existingMotive = (existingRows ?? []).find((item) => (item as { motive_fuel_purchase_id?: string | null }).motive_fuel_purchase_id === motiveId);
        if (existingMotive) {
            const { error } = await admin.from('fuel_purchases').update(row).eq('id', (existingMotive as { id: string }).id).eq('tenant_id', tenantId);
            if (!error) upserted += 1;
            continue;
        }
        const duplicate = (existingRows ?? []).find((item) => {
            const record = item as {
                purchased_at: string;
                gallons: number;
                jurisdiction: string | null;
                vendor: string | null;
                station_city: string | null;
                motive_fuel_purchase_id: string | null;
                vehicle_external_id: string | null;
                source: string | null;
            };
            if (record.motive_fuel_purchase_id || record.source === 'motive') {
                return false;
            }
            const sameTruckState =
                sameCalendarDay(record.purchased_at, purchasedAt) &&
                Boolean(row.jurisdiction) &&
                record.jurisdiction === row.jurisdiction &&
                Boolean(row.vehicle_external_id) &&
                record.vehicle_external_id === row.vehicle_external_id;
            return (
                sameTruckState ||
                fuelPurchaseMatches(
                    {
                        purchasedAt: record.purchased_at,
                        gallons: Number(record.gallons),
                        jurisdiction: record.jurisdiction,
                        vendor: record.vendor,
                        stationCity: record.station_city,
                    },
                    {
                        purchasedAt,
                        gallons,
                        jurisdiction: row.jurisdiction,
                        vendor,
                        stationCity: row.station_city,
                    },
                )
            );
        });
        if (duplicate) {
            const kept = duplicate as { id: string; notes?: string | null; receipt_storage_path?: string | null };
            const { error } = await admin
                .from('fuel_purchases')
                .update({
                    ...row,
                    notes: kept.notes ?? null,
                    receipt_storage_path: kept.receipt_storage_path ?? null,
                })
                .eq('id', kept.id)
                .eq('tenant_id', tenantId);
            if (!error) {
                upserted += 1;
                await logMotiveMerge({
                    tenantId,
                    feed: 'fuel',
                    recordTable: 'fuel_purchases',
                    recordId: kept.id,
                    externalId: motiveId,
                    matchKey: `${purchasedAt.slice(0, 10)}|${row.vehicle_external_id ?? ''}|${row.jurisdiction ?? ''}`,
                    detail: { gallons, vendor },
                });
            }
            continue;
        }
        const { error } = await admin.from('fuel_purchases').insert(row);
        if (!error) upserted += 1;
    }
    return upserted;
}

async function syncIfta(tenantId: string, integrationId: string, accessToken: string, startDate: string, endDate: string): Promise<number> {
    const admin = createServiceRoleClient();
    const window = { start_date: startDate, end_date: endDate };
    const trips = await motivePaginate(accessToken, '/v1/ifta/trips', ['ifta_trips', 'trips'], window);
    const summary = await motivePaginate(accessToken, '/v1/ifta/summary', ['ifta_summary', 'summaries', 'vehicles'], window);
    await stageRows(tenantId, integrationId, 'ifta_trips', trips, (row, index) => text(row.id) ?? `trip-${index}`);
    await stageRows(tenantId, integrationId, 'ifta_summary', summary, (row, index) => text(row.id) ?? `summary-${index}`);

    let upserted = 0;
    for (const trip of trips) {
        const motiveId = text(trip.id);
        const logDate = (text(trip.date) ?? text(trip.start_time) ?? text(trip.created_at) ?? '').slice(0, 10);
        if (!motiveId || !/^\d{4}-\d{2}-\d{2}$/.test(logDate)) {
            continue;
        }
        const endOdometer = num(trip.calibrated_end_odometer) ?? num(trip.end_odometer);
        const vehicle = asRecord(trip.vehicle);
        const vehicleId = text(trip.vehicle_id) ?? text(vehicle?.id);
        const vehicleNumber = text(vehicle?.number);
        const jurisdiction = (text(trip.jurisdiction) ?? '').toUpperCase();
        const row = {
            tenant_id: tenantId,
            log_date: logDate,
            start_odometer: num(trip.calibrated_start_odometer) ?? num(trip.start_odometer),
            end_odometer: endOdometer,
            distance_miles: num(trip.distance) ?? num(trip.miles) ?? num(trip.distance_miles),
            vehicle_id: vehicleId,
            jurisdiction: /^[A-Z]{2}$/.test(jurisdiction) ? jurisdiction : null,
            source: 'motive',
            external_id: motiveId,
            motive_trip_id: motiveId,
        };
        const existing = await admin.from('ifta_trip_odometers').select('id').eq('tenant_id', tenantId).eq('motive_trip_id', motiveId).maybeSingle();
        if (existing.data?.id) {
            const { error } = await admin.from('ifta_trip_odometers').update(row).eq('id', existing.data.id).eq('tenant_id', tenantId);
            if (!error) upserted += 1;
        } else {
            const manual = await findManualIftaTrip(tenantId, logDate, vehicleId, vehicleNumber, row.jurisdiction);
            if (manual) {
                const { error } = await admin
                    .from('ifta_trip_odometers')
                    .update({ ...row, notes: manual.notes, shipping_docs: manual.shippingDocs })
                    .eq('id', manual.id)
                    .eq('tenant_id', tenantId);
                if (!error) {
                    upserted += 1;
                    await logMotiveMerge({
                        tenantId,
                        feed: 'ifta',
                        recordTable: 'ifta_trip_odometers',
                        recordId: manual.id,
                        externalId: motiveId,
                        matchKey: iftaConflictKey({ date: logDate, truck: vehicleNumber ?? vehicleId ?? '', state: row.jurisdiction ?? '' }),
                    });
                }
            } else {
                const { error } = await admin.from('ifta_trip_odometers').insert(row);
                if (!error) upserted += 1;
            }
        }
        const odometerVehicleId = row.vehicle_id;
        if (odometerVehicleId && endOdometer != null) {
            await admin
                .from('equipment_units')
                .update({ current_odometer: Math.max(0, Math.round(endOdometer)) })
                .eq('tenant_id', tenantId)
                .eq('motive_vehicle_id', odometerVehicleId);
        }
    }

    for (let index = 0; index < summary.length; index += 1) {
        const item = summary[index]!;
        const jurisdiction = (text(item.jurisdiction) ?? text(item.state) ?? '').toUpperCase();
        const miles = num(item.miles) ?? num(item.distance) ?? num(item.total_miles);
        const vehicleId = text(item.vehicle_id) ?? text(asRecord(item.vehicle)?.id) ?? text(item.id);
        const externalId = `${vehicleId ?? 'fleet'}-${jurisdiction || 'xx'}-${startDate}-${endDate}`;
        const row = {
            tenant_id: tenantId,
            provider: 'motive',
            source: 'motive',
            external_id: externalId.slice(0, 160),
            jurisdiction: /^[A-Z]{2}$/.test(jurisdiction) ? jurisdiction : null,
            miles,
            vehicle_external_id: vehicleId,
            period_start: startDate,
            period_end: endDate,
        };
        const manual = await findManualStateMileage(tenantId, row.jurisdiction, vehicleId, startDate, endDate);
        if (manual) {
            const { error } = await admin
                .from('ifta_state_mileage')
                .update(row)
                .eq('id', manual.id)
                .eq('tenant_id', tenantId);
            if (!error) {
                upserted += 1;
                await logMotiveMerge({
                    tenantId,
                    feed: 'ifta',
                    recordTable: 'ifta_state_mileage',
                    recordId: manual.id,
                    externalId: row.external_id,
                    matchKey: iftaConflictKey({ date: startDate, truck: vehicleId ?? '', state: row.jurisdiction ?? '' }),
                });
            }
            continue;
        }
        const { error } = await admin.from('ifta_state_mileage').upsert(row, { onConflict: 'tenant_id,provider,external_id' });
        if (!error) upserted += 1;
    }
    await allocateLoadStateMiles(tenantId, startDate, endDate);
    return upserted;
}

async function findManualIftaTrip(
    tenantId: string,
    logDate: string,
    vehicleId: string | null,
    vehicleNumber: string | null,
    jurisdiction: string | null,
): Promise<{ id: string; notes: string | null; shippingDocs: string | null } | null> {
    if (!jurisdiction) {
        return null;
    }
    const admin = createServiceRoleClient();
    const { data } = await admin
        .from('ifta_trip_odometers')
        .select('id, vehicle_id, jurisdiction, notes, shipping_docs, source, motive_trip_id')
        .eq('tenant_id', tenantId)
        .eq('log_date', logDate)
        .eq('jurisdiction', jurisdiction);
    const match = (data ?? []).find((item) => {
        const record = item as { vehicle_id: string | null; source: string | null; motive_trip_id: string | null };
        if (record.motive_trip_id || record.source === 'motive') {
            return false;
        }
        const truck = (record.vehicle_id ?? '').trim().toLowerCase();
        return truck === (vehicleId ?? '').toLowerCase() || truck === (vehicleNumber ?? '').toLowerCase();
    });
    if (!match) {
        return null;
    }
    const record = match as { id: string; notes: string | null; shipping_docs: string | null };
    return { id: record.id, notes: record.notes, shippingDocs: record.shipping_docs };
}

async function findManualStateMileage(
    tenantId: string,
    jurisdiction: string | null,
    vehicleId: string | null,
    startDate: string,
    endDate: string,
): Promise<{ id: string } | null> {
    if (!jurisdiction) {
        return null;
    }
    const admin = createServiceRoleClient();
    const { data } = await admin
        .from('ifta_state_mileage')
        .select('id, provider, source, vehicle_external_id, period_start, period_end')
        .eq('tenant_id', tenantId)
        .eq('jurisdiction', jurisdiction);
    const match = (data ?? []).find((item) => {
        const record = item as {
            provider: string;
            source: string | null;
            vehicle_external_id: string | null;
            period_start: string | null;
            period_end: string | null;
        };
        if (record.provider === 'motive' || record.source === 'motive') {
            return false;
        }
        if (vehicleId && record.vehicle_external_id && record.vehicle_external_id !== vehicleId) {
            return false;
        }
        const start = record.period_start ?? startDate;
        const end = record.period_end ?? endDate;
        return start <= endDate && end >= startDate;
    });
    return match ? { id: String((match as { id: string }).id) } : null;
}

async function allocateLoadStateMiles(tenantId: string, startDate: string, endDate: string): Promise<void> {
    const admin = createServiceRoleClient();
    const [{ data: loads }, { data: trips }, { data: units }, { data: summaryRows }] = await Promise.all([
        admin.from('loads').select('id, pickup_date, delivery_date, picked_up_at, delivered_at, parsed_payload').eq('tenant_id', tenantId),
        admin
            .from('ifta_trip_odometers')
            .select('id, log_date, jurisdiction, distance_miles, vehicle_id, source')
            .eq('tenant_id', tenantId)
            .eq('source', 'motive')
            .gte('log_date', startDate)
            .lte('log_date', endDate),
        admin.from('equipment_units').select('unit_number, motive_vehicle_id').eq('tenant_id', tenantId),
        admin.from('ifta_state_mileage').select('miles').eq('tenant_id', tenantId).eq('provider', 'motive').gte('period_start', startDate).lte('period_end', endDate),
    ]);
    const summaryMiles = (summaryRows ?? []).reduce((sum, row) => sum + Number((row as { miles?: unknown }).miles ?? 0), 0);
    const unitByMotive = new Map(
        (units ?? [])
            .filter((row) => (row as { motive_vehicle_id?: string | null }).motive_vehicle_id)
            .map((row) => [String((row as { motive_vehicle_id: string }).motive_vehicle_id), String((row as { unit_number: string }).unit_number)]),
    );
    const windows = (loads ?? []).flatMap((load) => {
        const record = load as {
            id: string;
            pickup_date: string | null;
            delivery_date: string | null;
            picked_up_at: string | null;
            delivered_at: string | null;
            parsed_payload: unknown;
        };
        const start = record.picked_up_at ?? record.pickup_date;
        const end = record.delivered_at ?? record.delivery_date ?? start;
        const truck = (searchExtrasFromPayload(record.parsed_payload).truckNumber ?? '').trim().toLowerCase();
        if (!start || !end || !truck) {
            return [];
        }
        const motiveId = Array.from(unitByMotive.entries()).find(([, unitNumber]) => unitNumber.trim().toLowerCase() === truck)?.[0] ?? truck;
        return [{ loadId: record.id, vehicleId: motiveId, start, end, truck }];
    });
    const tripRows = (trips ?? []).map((trip) => {
        const row = trip as { id: string; log_date: string; distance_miles: number | null; vehicle_id: string | null };
        return { id: String(row.id), date: row.log_date, miles: Number(row.distance_miles ?? 0), vehicleId: row.vehicle_id };
    });
    const allocation = allocateIftaTrips(tripRows, windows, summaryMiles || tripRows.reduce((sum, trip) => sum + trip.miles, 0));
    const totals = new Map<string, Map<string, number>>();
    for (const trip of trips ?? []) {
        const row = trip as { id: string; jurisdiction: string | null; distance_miles: number | null };
        const loadId = allocation.tripLoadIds[String(row.id)];
        if (!loadId || !row.jurisdiction) {
            continue;
        }
        const byState = totals.get(loadId) ?? new Map<string, number>();
        byState.set(row.jurisdiction, (byState.get(row.jurisdiction) ?? 0) + Number(row.distance_miles ?? 0));
        totals.set(loadId, byState);
    }
    for (const [loadId, byState] of Array.from(totals.entries())) {
        for (const [jurisdiction, miles] of Array.from(byState.entries())) {
            await admin.from('ifta_load_state_miles').upsert(
                {
                    tenant_id: tenantId,
                    load_id: loadId,
                    jurisdiction,
                    miles: Math.round(miles * 10) / 10,
                    source: 'motive',
                    external_id: `${loadId}:${jurisdiction}`.slice(0, 160),
                },
                { onConflict: 'tenant_id,load_id,jurisdiction,source' },
            );
        }
    }
}

export async function computeDeliveredLoadMiles(tenantId: string, accessToken?: string): Promise<number> {
    const admin = createServiceRoleClient();
    const { data: loads } = await admin
        .from('loads')
        .select('id, status, picked_up_at, delivered_at, parsed_payload, eld_miles_status')
        .eq('tenant_id', tenantId)
        .in('status', ['delivered', 'settled']);
    const { data: units } = await admin.from('equipment_units').select('unit_number, motive_vehicle_id').eq('tenant_id', tenantId);
    const motiveByUnit = new Map(
        (units ?? [])
            .filter((row) => (row as { motive_vehicle_id?: string | null }).motive_vehicle_id)
            .map((row) => [String((row as { unit_number: string }).unit_number).trim().toLowerCase(), String((row as { motive_vehicle_id: string }).motive_vehicle_id)]),
    );
    const delivered = (loads ?? [])
        .map((load) => load as { id: string; picked_up_at: string | null; delivered_at: string | null; parsed_payload: unknown; eld_miles_status: string | null })
        .filter((load) => loadReadyForEldMiles(load.delivered_at) && load.eld_miles_status !== 'ready')
        .sort((left, right) => String(left.delivered_at).localeCompare(String(right.delivered_at)));
    let updated = 0;
    for (const load of delivered) {
        const truck = (searchExtrasFromPayload(load.parsed_payload).truckNumber ?? '').trim().toLowerCase();
        const vehicleId = motiveByUnit.get(truck);
        if (!vehicleId || !load.picked_up_at || !load.delivered_at) {
            await admin.from('loads').update({ eld_miles_status: 'missing', eld_loaded_miles: null, eld_deadhead_miles: null }).eq('id', load.id).eq('tenant_id', tenantId);
            updated += 1;
            continue;
        }
        const previous = delivered
            .filter((row) => row.id !== load.id && row.delivered_at && row.delivered_at < load.picked_up_at!)
            .filter((row) => (searchExtrasFromPayload(row.parsed_payload).truckNumber ?? '').trim().toLowerCase() === truck)
            .sort((left, right) => String(right.delivered_at).localeCompare(String(left.delivered_at)))[0];
        const loaded = await milesForWindow(tenantId, vehicleId, load.picked_up_at, load.delivered_at, accessToken);
        const deadhead = previous?.delivered_at
            ? await milesForWindow(tenantId, vehicleId, previous.delivered_at, load.picked_up_at, accessToken)
            : { status: 'missing' as const, miles: null };
        const missing = loaded.status === 'missing' || (previous != null && deadhead.status === 'missing');
        await admin
            .from('loads')
            .update({
                eld_loaded_miles: loaded.miles,
                eld_deadhead_miles: previous ? deadhead.miles : null,
                eld_miles_status: missing ? 'missing' : 'ready',
            })
            .eq('id', load.id)
            .eq('tenant_id', tenantId);
        updated += 1;
    }
    return updated;
}

async function milesForWindow(tenantId: string, vehicleId: string, start: string, end: string, accessToken?: string) {
    const admin = createServiceRoleClient();
    const readPoints = async () => {
        const { data } = await admin
            .from('gps_breadcrumbs')
            .select('recorded_at, lat, lng, odometer')
            .eq('tenant_id', tenantId)
            .eq('vehicle_id', vehicleId)
            .gte('recorded_at', start)
            .lte('recorded_at', end)
            .order('recorded_at');
        return (data ?? []).map((row) => ({
            recordedAt: String((row as { recorded_at: string }).recorded_at),
            lat: Number((row as { lat: number }).lat),
            lon: Number((row as { lng: number }).lng),
            odometer: (row as { odometer: number | null }).odometer == null ? null : Number((row as { odometer: number }).odometer),
        }));
    };
    let result = milesFromEldPoints(await readPoints());
    if (result.status === 'missing' && accessToken) {
        await syncLocationHistory(tenantId, accessToken, start.slice(0, 10), end.slice(0, 10));
        result = milesFromEldPoints(await readPoints());
    }
    if (result.status === 'missing') {
        const { data: trips } = await admin
            .from('ifta_trip_odometers')
            .select('log_date, start_odometer, end_odometer')
            .eq('tenant_id', tenantId)
            .eq('source', 'motive')
            .eq('vehicle_id', vehicleId)
            .gte('log_date', start.slice(0, 10))
            .lte('log_date', end.slice(0, 10))
            .order('log_date');
        const readings = (trips ?? [])
            .flatMap((trip) => [num((trip as { start_odometer?: unknown }).start_odometer), num((trip as { end_odometer?: unknown }).end_odometer)])
            .filter((value): value is number => value != null);
        if (readings.length >= 2 && readings[readings.length - 1]! >= readings[0]!) {
            const miles = Math.round((readings[readings.length - 1]! - readings[0]!) * 10) / 10;
            if (miles > 0) {
                return { status: 'ready' as const, miles };
            }
        }
    }
    return result;
}

async function registerMotiveWebhooks(tenantId: string, accessToken: string): Promise<void> {
    const admin = createServiceRoleClient();
    const secret = process.env.MOTIVE_WEBHOOK_SECRET?.trim() ?? '';
    const origin = process.env.NEXT_PUBLIC_APP_URL?.trim() || 'https://dev.tevu.app';
    const url = motiveWebhookRegistrationUrl({ url: `${origin.replace(/\/$/, '')}/api/integrations/motive/webhook`, secret });
    if (!url) {
        await admin.from('tenant_integrations').update({ webhook_status: 'polling' }).eq('tenant_id', tenantId).eq('provider', 'motive');
        return;
    }
    const result = await motivePostQuery(accessToken, url);
    const status = result.ok ? 'registered' : result.status === 401 || result.status === 403 ? 'polling' : 'error';
    await admin.from('tenant_integrations').update({ webhook_status: status }).eq('tenant_id', tenantId).eq('provider', 'motive');
}

async function syncHos(tenantId: string, accessToken: string, startDate: string, endDate: string): Promise<number> {
    const admin = createServiceRoleClient();
    const available = await motivePaginate(accessToken, '/v1/available_time', ['users', 'available_time', 'drivers']);
    const periods = await motivePaginate(accessToken, '/v1/driving_periods', ['driving_periods'], { start_date: startDate, end_date: endDate });
    const { data: links } = await admin.from('motive_driver_links').select('motive_driver_id, user_id').eq('tenant_id', tenantId);
    const userByDriver = new Map((links ?? []).map((row) => [String((row as { motive_driver_id: string }).motive_driver_id), (row as { user_id: string | null }).user_id]));
    let upserted = 0;
    for (const item of available) {
        const user = asRecord(item.user) ?? item;
        const motiveId = text(user.id);
        const clocks = asRecord(user.available_time) ?? asRecord(item.available_time);
        if (!motiveId) {
            continue;
        }
        const row = {
            tenant_id: tenantId,
            motive_driver_id: motiveId,
            user_id: userByDriver.get(motiveId) ?? null,
            driver_name: `${text(user.first_name) ?? ''} ${text(user.last_name) ?? ''}`.trim() || null,
            duty_status: text(user.duty_status),
            drive_seconds: num(clocks?.drive),
            shift_seconds: num(clocks?.shift),
            cycle_seconds: num(clocks?.cycle),
            break_seconds: num(clocks?.break),
        };
        const { error } = await admin.from('motive_available_time').upsert(row, { onConflict: 'tenant_id,motive_driver_id' });
        if (!error) upserted += 1;
    }
    for (const period of periods) {
        const motiveId = text(period.id);
        if (!motiveId) {
            continue;
        }
        const driver = asRecord(period.driver);
        const vehicle = asRecord(period.vehicle);
        const row = {
            tenant_id: tenantId,
            motive_period_id: motiveId,
            motive_driver_id: text(driver?.id) ?? text(period.driver_id),
            motive_vehicle_id: text(vehicle?.id) ?? text(period.vehicle_id),
            start_time: text(period.start_time),
            end_time: text(period.end_time),
            duration_seconds: num(period.duration),
            status: text(period.status),
            period_type: text(period.type),
        };
        const { error } = await admin.from('motive_driving_periods').upsert(row, { onConflict: 'tenant_id,motive_period_id' });
        if (!error) upserted += 1;
    }
    try {
        const violations = await motivePaginate(accessToken, '/v1/hos_violations', ['hos_violations', 'violations'], { start_date: startDate, end_date: endDate });
        for (const violation of violations) {
            const motiveId = text(violation.id);
            if (!motiveId) {
                continue;
            }
            const driver = asRecord(violation.driver) ?? asRecord(violation.user);
            const { error } = await admin.from('motive_hos_violations').upsert(
                {
                    tenant_id: tenantId,
                    motive_violation_id: motiveId,
                    motive_driver_id: text(driver?.id) ?? text(violation.driver_id) ?? text(violation.user_id),
                    violation_type: text(violation.type) ?? text(violation.violation_type),
                    name: text(violation.name),
                    start_time: text(violation.start_time),
                    end_time: text(violation.end_time),
                },
                { onConflict: 'tenant_id,motive_violation_id' },
            );
            if (!error) upserted += 1;
        }
    } catch (error) {
        if (!(error instanceof MotiveApiError) || error.code !== 'not_authorized') {
            throw error;
        }
    }
    return upserted;
}

async function syncDvir(tenantId: string, accessToken: string, updatedAfter: string | null): Promise<number> {
    const admin = createServiceRoleClient();
    const query: Record<string, string> = { start_date: daysAgo(14), end_date: isoDay(new Date()) };
    if (updatedAfter) {
        query.updated_after = updatedAfter;
    }
    const reports = await motivePaginate(accessToken, '/v3/inspection_reports', ['inspection_reports'], query);
    let upserted = 0;
    for (const report of reports) {
        const motiveId = text(report.id);
        const vehicle = asRecord(report.vehicle);
        const vehicleId = text(vehicle?.id) ?? text(report.vehicle_id);
        const vehicleNumber = text(vehicle?.number) ?? text(report.vehicle_number);
        const unitId = await unitIdForMotiveVehicle(tenantId, vehicleId, vehicleNumber);
        if (!motiveId || !unitId) {
            continue;
        }
        const defectsRaw = Array.isArray(report.defects) ? report.defects : [];
        const defects = defectsRaw
            .map((defect, index) => {
                const record = asRecord(defect);
                if (!record) {
                    return null;
                }
                const label = text(record.category) ?? text(record.area) ?? 'Defect';
                return {
                    id: text(record.id) ?? `motive-${index}`,
                    label,
                    checked: true,
                    notes: text(record.notes),
                };
            })
            .filter((defect): defect is { id: string; label: string; checked: true; notes: string | null } => Boolean(defect));
        const typeRaw = (text(report.inspection_type) ?? 'pre_trip').toLowerCase();
        const inspectionType = typeRaw === 'post_trip' || typeRaw === 'spot' ? typeRaw : 'pre_trip';
        const inspectedAt = text(report.time) ?? text(report.date) ?? new Date().toISOString();
        const row = {
            tenant_id: tenantId,
            unit_id: unitId,
            inspection_type: inspectionType,
            inspected_at: inspectedAt.length === 10 ? `${inspectedAt}T12:00:00.000Z` : inspectedAt,
            odometer: num(report.odometer) != null ? Math.round(num(report.odometer) as number) : null,
            status: defects.length > 0 ? 'defects_found' : 'pass',
            defects,
            notes: text(report.location) ?? text(report.status),
            motive_inspection_id: motiveId,
            source: 'motive',
            external_id: motiveId,
        };
        const existing = await admin.from('equipment_dvirs').select('id').eq('tenant_id', tenantId).eq('motive_inspection_id', motiveId).maybeSingle();
        if (existing.data?.id) {
            const { error } = await admin.from('equipment_dvirs').update(row).eq('id', existing.data.id).eq('tenant_id', tenantId);
            if (!error) upserted += 1;
        } else {
            const { error } = await admin.from('equipment_dvirs').insert(row);
            if (!error) upserted += 1;
        }
        if (defects.length > 0) {
            const labels = defects.map((defect) => defect.label).join(', ').slice(0, 400);
            await admin.from('equipment_fault_alerts').upsert(
                {
                    tenant_id: tenantId,
                    unit_id: unitId,
                    motive_fault_id: `dvir-${motiveId}`.slice(0, 80),
                    source: 'motive',
                    external_id: `dvir-${motiveId}`.slice(0, 80),
                    alert_kind: 'dvir',
                    code_label: 'DVIR defect',
                    code_description: labels,
                    status: 'open',
                    last_observed_at: row.inspected_at,
                },
                { onConflict: 'tenant_id,motive_fault_id' },
            );
        }
    }
    return upserted;
}

async function syncFaults(tenantId: string, accessToken: string, updatedAfter: string | null): Promise<number> {
    const admin = createServiceRoleClient();
    const query: Record<string, string> = { start_date: daysAgo(14), end_date: isoDay(new Date()) };
    if (updatedAfter) {
        query.updated_after = updatedAfter;
    }
    const faults = await motivePaginate(accessToken, '/v1/fault_codes', ['fault_codes'], query);
    let upserted = 0;
    for (const fault of faults) {
        const motiveId = text(fault.id);
        const vehicle = asRecord(fault.vehicle);
        if (!motiveId) {
            continue;
        }
        const unitId = await unitIdForMotiveVehicle(tenantId, text(vehicle?.id), text(vehicle?.number));
        const statusRaw = (text(fault.status) ?? 'open').toLowerCase();
        const row = {
            tenant_id: tenantId,
            unit_id: unitId,
            motive_fault_id: motiveId,
            source: 'motive',
            external_id: motiveId,
            alert_kind: 'fault',
            code_label: text(fault.code_label) ?? text(fault.code),
            code_description: text(fault.code_description),
            status: statusRaw === 'closed' ? 'closed' : 'open',
            fault_type: text(fault.type),
            fmi: text(fault.fmi),
            first_observed_at: text(fault.first_observed_at),
            last_observed_at: text(fault.last_observed_at),
        };
        const { error } = await admin.from('equipment_fault_alerts').upsert(row, { onConflict: 'tenant_id,motive_fault_id' });
        if (!error) upserted += 1;
    }
    return upserted;
}

function isUnauthorized(error: unknown): boolean {
    return error instanceof MotiveApiError && (error.code === 'not_authorized' || error.status === 403);
}

function isTokenRejected(error: unknown): boolean {
    return error instanceof MotiveApiError && (error.code === 'unauthorized' || error.status === 401);
}

export async function runMotiveSync(
    tenantId: string,
    options: { scope?: MotiveSyncScope; scheduled?: boolean } = {},
): Promise<{ records: number; feeds: Record<string, number>; skipped?: boolean }> {
    const integration = await getPublicIntegration(tenantId, 'motive');
    if (!integration || integration.status !== 'connected') {
        throw new Error(integration?.status === 'needs_reauth' ? 'Motive needs to be reconnected.' : 'Motive is not connected.');
    }
    const settings = parseMotiveSyncSettings(integration.syncSettings);
    if (options.scheduled && settings.frequency !== 'scheduled') {
        return { records: 0, feeds: {}, skipped: true };
    }
    const locked = await acquireMotiveSyncLock(tenantId, 4 * 60 * 1000);
    if (!locked) {
        return { records: 0, feeds: {}, skipped: true };
    }

    try {
        const accessToken = await refreshMotiveAccessTokenForRun(tenantId);
        const cursors = await readMotiveSyncCursors(tenantId);
        const feedStatus: MotiveFeedStatus = { ...integration.feedStatus };
        const feeds: Record<string, number> = {};
        const scope = options.scope ?? 'all';
        const today = isoDay(new Date());
        const backfill = iftaBackfillWindow();
        const firstConnect = !cursors.ifta_backfilled;
        const windowStart = firstConnect ? backfill.start : (cursors.ifta_start ?? daysAgo(2));
        const fuelStart = firstConnect ? backfill.start : (cursors.fuel_start ?? daysAgo(2));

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
                feedStatus[feed] = 'ok';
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
                const unauthorized = isUnauthorized(error);
                const message = unauthorized ? 'Not authorized' : error instanceof Error ? error.message : 'Sync failed.';
                feedStatus[feed] = unauthorized ? 'not_authorized' : 'error';
                await writeSyncLog({
                    id: logId,
                    tenantId,
                    integrationId: integration.id,
                    provider: 'motive',
                    feed,
                    status: unauthorized ? 'unauthorized' : 'error',
                    error: message.slice(0, 2000),
                    startedAt,
                    finishedAt: new Date().toISOString(),
                });
                if (isTokenRejected(error)) {
                    await markMotiveNeedsReauth(tenantId);
                    throw new MotiveReauthError();
                }
                if (!unauthorized) {
                    throw error;
                }
            }
        };

        if (scope === 'all' || scope === 'locations') {
            await runFeed('locations', settings.locations, () => syncLocations(tenantId, accessToken));
        }
        if (scope === 'all' || scope === 'hos') {
            await runFeed('hos', settings.hos, () => syncHos(tenantId, accessToken, daysAgo(2), today));
            await computeDeliveredLoadMiles(tenantId, accessToken);
        }
        if (scope === 'all') {
            await runFeed('vehicles', settings.vehicles, () => syncVehicles(tenantId, accessToken, cursors.vehicles ?? null));
            await runFeed('drivers', settings.drivers, () => syncDrivers(tenantId, accessToken, cursors.drivers ?? null));
            await runFeed('ifta', settings.ifta, async () => {
                const trips = await syncIfta(tenantId, integration.id, accessToken, windowStart, today);
                const history = settings.locations ? await syncLocationHistory(tenantId, accessToken, windowStart, today) : 0;
                return trips + history;
            });
            await runFeed('fuel', settings.fuel, () => syncFuel(tenantId, accessToken, fuelStart, today));
            await runFeed('dvir', settings.dvir, () => syncDvir(tenantId, accessToken, cursors.dvir ?? null));
            await runFeed('faults', settings.faults, () => syncFaults(tenantId, accessToken, cursors.faults ?? null));
            cursors.vehicles = new Date().toISOString();
            cursors.drivers = new Date().toISOString();
            cursors.dvir = isoDay(new Date());
            cursors.faults = isoDay(new Date());
            cursors.ifta_start = daysAgo(2);
            cursors.fuel_start = daysAgo(2);
            cursors.ifta_backfilled = '1';
            await saveMotiveSyncCursors(tenantId, cursors);
            await registerMotiveWebhooks(tenantId, accessToken);
        }

        await saveMotiveFeedStatus(tenantId, feedStatus);
        const records = Object.values(feeds).reduce((sum, value) => sum + value, 0);
        await markMotiveSynced(tenantId, new Date().toISOString());
        return { records, feeds };
    } catch (error) {
        if (error instanceof MotiveReauthError) {
            throw error;
        }
        throw error;
    } finally {
        await releaseMotiveSyncLock(tenantId);
    }
}

export async function runScheduledMotiveSync(scope: MotiveSyncScope): Promise<{ tenants: number; records: number }> {
    const admin = createServiceRoleClient();
    const { data, error } = await admin.from('tenant_integrations').select('tenant_id, sync_settings, status').eq('provider', 'motive').eq('status', 'connected');
    if (error) {
        throw error;
    }
    let tenants = 0;
    let records = 0;
    const started = Date.now();
    for (const row of data ?? []) {
        if (Date.now() - started > 50_000) {
            break;
        }
        const tenantId = String((row as { tenant_id: string }).tenant_id);
        const settings = parseMotiveSyncSettings((row as { sync_settings?: unknown }).sync_settings);
        if (settings.frequency !== 'scheduled') {
            continue;
        }
        try {
            const result = await runMotiveSync(tenantId, { scope, scheduled: true });
            if (!result.skipped) {
                tenants += 1;
                records += result.records;
            }
        } catch {
            // One tenant must not stop the rest of the schedule.
        }
    }
    return { tenants, records };
}

export async function fetchMotiveCompany(accessToken: string): Promise<{ id: string | null; name: string | null }> {
    const payload = await motiveGetJson(accessToken, '/v1/companies');
    return firstCompany(payload);
}
