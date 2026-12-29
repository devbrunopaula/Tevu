'use server';

import { requireAccess } from '@/lib/auth/session';
import { canLogEquipmentRepair, canManageEquipmentFleet, canModifyPmSchedules, canResolveDvir, canSubmitDvir } from '@/lib/equipment/access';
import { dvirStatusFromDefects, parseDefects } from '@/lib/equipment/dvir';
import { completePmSchedule, nextDueFromInterval } from '@/lib/equipment/pm';
import {
    EQUIPMENT_INVOICES_BUCKET,
    MAX_INVOICE_BYTES,
    buildEquipmentInvoicePath,
    createEquipmentInvoiceSignedUrl,
    isAllowedInvoiceMime,
    mimeFromFileName,
} from '@/lib/equipment/storage';
import type { DvirType, MaintenanceCategory, MaintenanceStatus, UnitStatus, UnitType } from '@/lib/equipment/types';
import { motiveFeedLocks } from '@/lib/integrations/motive/locks';
import { createClient } from '@/lib/supabase/server';
import { revalidatePath } from 'next/cache';

export type ActionResult = { ok: true; id?: string; url?: string } | { ok: false; error: string };

async function equipmentAccess() {
    const access = await requireAccess('/equipment');
    if (!access.tenant) {
        return { access, error: 'This account is not linked to a company.' };
    }
    return { access, error: null };
}

function revalidateEquipment() {
    revalidatePath('/equipment');
}

export async function saveEquipmentUnit(input: {
    id?: string;
    unitNumber: string;
    unitType: UnitType;
    make?: string;
    model?: string;
    modelYear?: number | null;
    vin?: string;
    licensePlate?: string;
    plateState?: string;
    currentOdometer?: number;
    status?: UnitStatus;
    notes?: string;
}): Promise<ActionResult> {
    const gate = await equipmentAccess();
    if (gate.error || !gate.access.tenant) return { ok: false, error: gate.error ?? 'Missing company.' };
    if (!canManageEquipmentFleet(gate.access.role)) return { ok: false, error: 'Only office roles can change units.' };
    const unitNumber = input.unitNumber.trim();
    if (!unitNumber) return { ok: false, error: 'Enter a unit number.' };
    const supabase = createClient();
    const row = {
        tenant_id: gate.access.tenant.id,
        unit_number: unitNumber,
        unit_type: input.unitType,
        make: input.make?.trim() || null,
        model: input.model?.trim() || null,
        model_year: input.modelYear ?? null,
        vin: input.vin?.trim() || null,
        license_plate: input.licensePlate?.trim() || null,
        plate_state: input.plateState?.trim().toUpperCase() || null,
        current_odometer: input.currentOdometer ?? 0,
        status: input.status ?? 'active',
        notes: input.notes?.trim() || null,
        created_by: gate.access.user.id,
    };
    if (input.id) {
        const existing = await supabase.from('equipment_units').select('source').eq('tenant_id', gate.access.tenant.id).eq('id', input.id).maybeSingle();
        const motiveLocked = (existing.data as { source?: string } | null)?.source === 'motive';
        const patch = motiveLocked
            ? { notes: row.notes, status: row.status, license_plate: row.license_plate, plate_state: row.plate_state }
            : row;
        const { error } = await supabase.from('equipment_units').update(patch).eq('tenant_id', gate.access.tenant.id).eq('id', input.id);
        if (error) return { ok: false, error: error.message };
        revalidateEquipment();
        return { ok: true, id: input.id };
    }
    const locks = await motiveFeedLocks(gate.access.tenant.id);
    if (locks.vehicles && input.unitType === 'tractor') {
        return { ok: false, error: 'Synced automatically from Motive.' };
    }
    const { data, error } = await supabase.from('equipment_units').insert(row).select('id').single();
    if (error) return { ok: false, error: error.message };
    revalidateEquipment();
    return { ok: true, id: (data as { id: string }).id };
}

export async function deleteEquipmentUnit(id: string): Promise<ActionResult> {
    const gate = await equipmentAccess();
    if (gate.error || !gate.access.tenant) return { ok: false, error: gate.error ?? 'Missing company.' };
    if (!canManageEquipmentFleet(gate.access.role)) return { ok: false, error: 'Only office roles can delete units.' };
    const supabase = createClient();
    const { error } = await supabase.from('equipment_units').delete().eq('tenant_id', gate.access.tenant.id).eq('id', id);
    if (error) return { ok: false, error: error.message };
    revalidateEquipment();
    return { ok: true, id };
}

export async function saveMaintenanceLog(input: {
    id?: string;
    unitId: string;
    serviceDate: string;
    category: MaintenanceCategory;
    title: string;
    vendorName?: string;
    odometerAtService?: number | null;
    costCents: number;
    status: MaintenanceStatus;
    notes?: string;
}): Promise<ActionResult> {
    const gate = await equipmentAccess();
    if (gate.error || !gate.access.tenant) return { ok: false, error: gate.error ?? 'Missing company.' };
    if (!canLogEquipmentRepair(gate.access.role)) return { ok: false, error: 'You cannot log repairs.' };
    const title = input.title.trim();
    if (!title) return { ok: false, error: 'Enter a repair title.' };
    const supabase = createClient();
    const row = {
        tenant_id: gate.access.tenant.id,
        unit_id: input.unitId,
        service_date: input.serviceDate,
        category: input.category,
        title,
        vendor_name: input.vendorName?.trim() || null,
        odometer_at_service: input.odometerAtService ?? null,
        cost_cents: Math.max(0, Math.round(input.costCents)),
        status: input.status,
        notes: input.notes?.trim() || null,
        created_by: gate.access.user.id,
    };
    if (input.id) {
        const { error } = await supabase.from('equipment_maintenance_logs').update(row).eq('tenant_id', gate.access.tenant.id).eq('id', input.id);
        if (error) return { ok: false, error: error.message };
        revalidateEquipment();
        return { ok: true, id: input.id };
    }
    const { data, error } = await supabase.from('equipment_maintenance_logs').insert(row).select('id').single();
    if (error) return { ok: false, error: error.message };
    revalidateEquipment();
    return { ok: true, id: (data as { id: string }).id };
}

export async function uploadMaintenanceInvoice(logId: string, formData: FormData): Promise<ActionResult> {
    const gate = await equipmentAccess();
    if (gate.error || !gate.access.tenant) return { ok: false, error: gate.error ?? 'Missing company.' };
    if (!canLogEquipmentRepair(gate.access.role)) return { ok: false, error: 'You cannot upload invoices.' };
    const file = formData.get('file');
    if (!(file instanceof File) || file.size === 0) return { ok: false, error: 'Choose a PDF, JPG, or PNG invoice.' };
    if (file.size > MAX_INVOICE_BYTES) return { ok: false, error: 'Invoice must be 10 MB or smaller.' };
    const mime = file.type || mimeFromFileName(file.name);
    if (!isAllowedInvoiceMime(mime)) return { ok: false, error: 'Invoice must be a PDF, JPG, or PNG.' };
    const tenantId = gate.access.tenant.id;
    const path = buildEquipmentInvoicePath(tenantId, file.name);
    const supabase = createClient();
    const uploaded = await supabase.storage.from(EQUIPMENT_INVOICES_BUCKET).upload(path, file, { contentType: mime, upsert: false });
    if (uploaded.error) return { ok: false, error: uploaded.error.message };
    const { error } = await supabase
        .from('equipment_maintenance_logs')
        .update({ invoice_storage_path: path, invoice_file_name: file.name, invoice_mime_type: mime })
        .eq('tenant_id', tenantId)
        .eq('id', logId);
    if (error) return { ok: false, error: error.message };
    revalidateEquipment();
    return { ok: true, id: logId };
}

export async function getMaintenanceInvoiceUrl(logId: string): Promise<ActionResult> {
    const gate = await equipmentAccess();
    if (gate.error || !gate.access.tenant) return { ok: false, error: gate.error ?? 'Missing company.' };
    const supabase = createClient();
    const { data, error } = await supabase
        .from('equipment_maintenance_logs')
        .select('invoice_storage_path')
        .eq('tenant_id', gate.access.tenant.id)
        .eq('id', logId)
        .maybeSingle();
    if (error) return { ok: false, error: error.message };
    const path = (data as { invoice_storage_path?: string | null } | null)?.invoice_storage_path;
    if (!path) return { ok: false, error: 'No invoice is stored for this record.' };
    const url = await createEquipmentInvoiceSignedUrl(supabase, gate.access.tenant.id, path);
    if (!url) return { ok: false, error: 'Invoice could not be opened.' };
    return { ok: true, url };
}

export async function savePmSchedule(input: {
    unitId: string;
    serviceName: string;
    intervalMiles?: number | null;
    intervalDays?: number | null;
}): Promise<ActionResult> {
    const gate = await equipmentAccess();
    if (gate.error || !gate.access.tenant) return { ok: false, error: gate.error ?? 'Missing company.' };
    if (!canModifyPmSchedules(gate.access.role)) return { ok: false, error: 'Only office roles can change PM schedules.' };
    const serviceName = input.serviceName.trim();
    if (!serviceName) return { ok: false, error: 'Enter a service name.' };
    if (!input.intervalMiles && !input.intervalDays) return { ok: false, error: 'Enter an interval in miles or days.' };
    const supabase = createClient();
    const { data: unit } = await supabase.from('equipment_units').select('current_odometer').eq('tenant_id', gate.access.tenant.id).eq('id', input.unitId).maybeSingle();
    const today = new Date().toISOString().slice(0, 10);
    const next = nextDueFromInterval({
        intervalMiles: input.intervalMiles ?? null,
        intervalDays: input.intervalDays ?? null,
        lastPerformedOdometer: null,
        lastPerformedOn: null,
        currentOdometer: (unit as { current_odometer?: number } | null)?.current_odometer ?? 0,
        today,
    });
    const { data, error } = await supabase
        .from('equipment_pm_schedules')
        .insert({
            tenant_id: gate.access.tenant.id,
            unit_id: input.unitId,
            service_name: serviceName,
            interval_miles: input.intervalMiles ?? null,
            interval_days: input.intervalDays ?? null,
            next_due_odometer: next.nextDueOdometer,
            next_due_on: next.nextDueOn,
        })
        .select('id')
        .single();
    if (error) return { ok: false, error: error.message };
    revalidateEquipment();
    return { ok: true, id: (data as { id: string }).id };
}

export async function markPmCompleted(scheduleId: string, logMaintenance = true): Promise<ActionResult> {
    const gate = await equipmentAccess();
    if (gate.error || !gate.access.tenant) return { ok: false, error: gate.error ?? 'Missing company.' };
    if (!canModifyPmSchedules(gate.access.role)) return { ok: false, error: 'Only office roles can complete PM schedules.' };
    const supabase = createClient();
    const tenantId = gate.access.tenant.id;
    const { data: schedule, error } = await supabase.from('equipment_pm_schedules').select('*').eq('tenant_id', tenantId).eq('id', scheduleId).maybeSingle();
    if (error || !schedule) return { ok: false, error: error?.message ?? 'PM schedule not found.' };
    const row = schedule as Record<string, unknown>;
    const { data: unit } = await supabase.from('equipment_units').select('current_odometer').eq('tenant_id', tenantId).eq('id', String(row.unit_id)).maybeSingle();
    const today = new Date().toISOString().slice(0, 10);
    const odometer = (unit as { current_odometer?: number } | null)?.current_odometer ?? 0;
    const next = completePmSchedule(
        {
            id: String(row.id),
            tenantId,
            unitId: String(row.unit_id),
            serviceName: String(row.service_name),
            intervalMiles: (row.interval_miles as number | null) ?? null,
            intervalDays: (row.interval_days as number | null) ?? null,
            dueSoonMiles: Number(row.due_soon_miles ?? 2500),
            dueSoonDays: Number(row.due_soon_days ?? 30),
            lastPerformedOdometer: (row.last_performed_odometer as number | null) ?? null,
            lastPerformedOn: (row.last_performed_on as string | null) ?? null,
            nextDueOdometer: (row.next_due_odometer as number | null) ?? null,
            nextDueOn: (row.next_due_on as string | null) ?? null,
            isActive: row.is_active !== false,
            isDemo: row.is_demo === true,
            createdAt: String(row.created_at ?? ''),
            updatedAt: String(row.updated_at ?? ''),
        },
        { odometer, performedOn: today },
    );
    const updated = await supabase
        .from('equipment_pm_schedules')
        .update({
            last_performed_odometer: next.lastPerformedOdometer,
            last_performed_on: next.lastPerformedOn,
            next_due_odometer: next.nextDueOdometer,
            next_due_on: next.nextDueOn,
        })
        .eq('tenant_id', tenantId)
        .eq('id', scheduleId);
    if (updated.error) return { ok: false, error: updated.error.message };
    if (logMaintenance) {
        await supabase.from('equipment_maintenance_logs').insert({
            tenant_id: tenantId,
            unit_id: String(row.unit_id),
            service_date: today,
            category: 'preventive_maintenance',
            title: String(row.service_name),
            odometer_at_service: odometer,
            cost_cents: 0,
            status: 'completed',
            created_by: gate.access.user.id,
        });
    }
    revalidateEquipment();
    return { ok: true, id: scheduleId };
}

export async function submitDvir(input: {
    unitId: string;
    inspectionType: DvirType;
    odometer?: number | null;
    defects: unknown;
    notes?: string;
}): Promise<ActionResult> {
    const gate = await equipmentAccess();
    if (gate.error || !gate.access.tenant) return { ok: false, error: gate.error ?? 'Missing company.' };
    if (!canSubmitDvir(gate.access.role)) return { ok: false, error: 'You cannot submit a DVIR.' };
    const defects = parseDefects(input.defects);
    const supabase = createClient();
    const { data, error } = await supabase
        .from('equipment_dvirs')
        .insert({
            tenant_id: gate.access.tenant.id,
            unit_id: input.unitId,
            driver_user_id: gate.access.user.id,
            inspection_type: input.inspectionType,
            odometer: input.odometer ?? null,
            status: dvirStatusFromDefects(defects),
            defects,
            notes: input.notes?.trim() || null,
        })
        .select('id')
        .single();
    if (error) return { ok: false, error: error.message };
    revalidateEquipment();
    return { ok: true, id: (data as { id: string }).id };
}

export async function resolveDvir(id: string): Promise<ActionResult> {
    const gate = await equipmentAccess();
    if (gate.error || !gate.access.tenant) return { ok: false, error: gate.error ?? 'Missing company.' };
    if (!canResolveDvir(gate.access.role)) return { ok: false, error: 'Only office roles can resolve DVIR defects.' };
    const supabase = createClient();
    const { error } = await supabase
        .from('equipment_dvirs')
        .update({ status: 'resolved', resolved_at: new Date().toISOString(), resolved_by: gate.access.user.id })
        .eq('tenant_id', gate.access.tenant.id)
        .eq('id', id);
    if (error) return { ok: false, error: error.message };
    revalidateEquipment();
    return { ok: true, id };
}
