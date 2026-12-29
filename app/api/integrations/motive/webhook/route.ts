import { NextResponse } from 'next/server';
import { motiveWebhookSignatureMatches } from '@/lib/integrations/motive/webhook-signature';
import { createServiceRoleClient } from '@/lib/supabase/service-role';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function asRecord(value: unknown): Record<string, unknown> | null {
    return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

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

async function tenantForVehicle(motiveVehicleId: string): Promise<string | null> {
    const admin = createServiceRoleClient();
    const { data } = await admin.from('equipment_units').select('tenant_id').eq('motive_vehicle_id', motiveVehicleId).limit(2);
    if (!data || data.length !== 1) {
        return null;
    }
    return String(data[0]?.tenant_id ?? '') || null;
}

async function tenantForDriver(motiveDriverId: string): Promise<string | null> {
    const admin = createServiceRoleClient();
    const { data } = await admin.from('motive_driver_links').select('tenant_id').eq('motive_driver_id', motiveDriverId).limit(2);
    if (!data || data.length !== 1) {
        return null;
    }
    return String(data[0]?.tenant_id ?? '') || null;
}

export async function POST(request: Request) {
    const secret = process.env.MOTIVE_WEBHOOK_SECRET?.trim() ?? '';
    const rawBody = await request.text();
    if (!secret || !motiveWebhookSignatureMatches(rawBody, secret, request.headers.get('x-kt-webhook-signature'))) {
        return NextResponse.json({ error: 'Invalid signature.' }, { status: 403 });
    }

    let payload: unknown;
    try {
        payload = JSON.parse(rawBody) as unknown;
    } catch {
        return NextResponse.json({ error: 'Invalid payload.' }, { status: 400 });
    }
    const body = asRecord(payload);
    const action = text(body?.action);
    if (!action) {
        return NextResponse.json({ ok: true });
    }
    const vehicle = asRecord(body?.vehicle);
    const user = asRecord(body?.user) ?? asRecord(body?.driver);
    const vehicleId = text(body?.vehicle_id) ?? text(vehicle?.id);
    const driverId = text(body?.user_id) ?? text(body?.driver_id) ?? text(user?.id);
    const tenantId = vehicleId ? await tenantForVehicle(vehicleId) : driverId ? await tenantForDriver(driverId) : null;
    if (!tenantId) {
        return NextResponse.json({ ok: true });
    }
    const admin = createServiceRoleClient();

    if (action === 'vehicle_location_updated' || action === 'vehicle_location_received') {
        const lat = num(body?.lat);
        const lon = num(body?.lon);
        const locatedAt = text(body?.located_at);
        if (vehicleId && lat != null && lon != null && locatedAt) {
            await admin.from('vehicle_live_locations').upsert(
                {
                    tenant_id: tenantId,
                    motive_vehicle_id: vehicleId,
                    vehicle_number: text(body?.vehicle_number) ?? text(vehicle?.number),
                    lat,
                    lon,
                    speed_mph: num(body?.speed),
                    heading: num(body?.bearing),
                    located_at: locatedAt,
                    description: text(body?.description),
                },
                { onConflict: 'tenant_id,motive_vehicle_id' },
            );
        }
    }

    if (action === 'fault_code_opened' || action === 'fault_code_closed') {
        const faultId = text(body?.id);
        if (faultId) {
            await admin.from('equipment_fault_alerts').upsert(
                {
                    tenant_id: tenantId,
                    motive_fault_id: faultId,
                    code_label: text(body?.code_label) ?? text(body?.code),
                    code_description: text(body?.code_description),
                    status: action === 'fault_code_closed' ? 'closed' : 'open',
                    fault_type: text(body?.type),
                    fmi: text(body?.fmi),
                    first_observed_at: text(body?.first_observed_at),
                    last_observed_at: text(body?.last_observed_at),
                },
                { onConflict: 'tenant_id,motive_fault_id' },
            );
        }
    }

    if (action === 'user_duty_status_updated' && driverId) {
        await admin
            .from('motive_available_time')
            .update({ duty_status: text(body?.duty_status) ?? text(user?.duty_status) })
            .eq('tenant_id', tenantId)
            .eq('motive_driver_id', driverId);
    }

    if (action === 'hos_violation_upserted') {
        const violationId = text(body?.id);
        if (violationId) {
            await admin.from('motive_hos_violations').upsert(
                {
                    tenant_id: tenantId,
                    motive_violation_id: violationId,
                    motive_driver_id: driverId,
                    violation_type: text(body?.type) ?? text(body?.violation_type),
                    name: text(body?.name),
                    start_time: text(body?.start_time),
                    end_time: text(body?.end_time),
                },
                { onConflict: 'tenant_id,motive_violation_id' },
            );
        }
    }

    if (action === 'inspection_report_upserted') {
        const reportId = text(body?.id);
        const unit = vehicleId
            ? await admin.from('equipment_units').select('id').eq('tenant_id', tenantId).eq('motive_vehicle_id', vehicleId).maybeSingle()
            : { data: null };
        if (reportId && unit.data?.id) {
            const existing = await admin.from('equipment_dvirs').select('id').eq('tenant_id', tenantId).eq('motive_inspection_id', reportId).maybeSingle();
            const row = {
                tenant_id: tenantId,
                unit_id: unit.data.id,
                inspection_type: 'pre_trip',
                inspected_at: text(body?.time) ?? text(body?.date) ?? new Date().toISOString(),
                status: 'pass',
                defects: [],
                motive_inspection_id: reportId,
                source: 'motive',
                external_id: reportId,
            };
            if (existing.data?.id) {
                await admin.from('equipment_dvirs').update(row).eq('id', existing.data.id).eq('tenant_id', tenantId);
            } else {
                await admin.from('equipment_dvirs').insert(row);
            }
        }
    }

    return NextResponse.json({ ok: true });
}
