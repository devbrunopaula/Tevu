import type { DvirWrite, EquipmentApiStore, MaintenanceWrite, PmScheduleWrite, UnitWrite } from '@/lib/api/v1/equipment-store';
import { mapDvirRow, mapLogRow, mapScheduleRow, mapUnitRow } from '@/lib/equipment/map';
import { nextDueFromInterval } from '@/lib/equipment/pm';
import { EQUIPMENT_INVOICES_BUCKET, buildEquipmentInvoicePath } from '@/lib/equipment/storage';
import type { DvirRecord } from '@/lib/equipment/types';
import type { SupabaseClient } from '@supabase/supabase-js';

export class SupabaseEquipmentStore implements EquipmentApiStore {
    constructor(private readonly supabase: SupabaseClient) {}

    async listUnits(tenantId: string) {
        const { data, error } = await this.supabase.from('equipment_units').select('*').eq('tenant_id', tenantId).order('unit_number');
        if (error) throw error;
        return ((data as Record<string, unknown>[] | null) ?? []).map(mapUnitRow);
    }
    async getUnit(tenantId: string, id: string) {
        const { data, error } = await this.supabase.from('equipment_units').select('*').eq('tenant_id', tenantId).eq('id', id).maybeSingle();
        if (error) throw error;
        return data ? mapUnitRow(data as Record<string, unknown>) : null;
    }
    async createUnit(tenantId: string, input: UnitWrite, createdBy: string | null) {
        const { data, error } = await this.supabase
            .from('equipment_units')
            .insert({
                tenant_id: tenantId,
                unit_number: input.unitNumber,
                unit_type: input.unitType,
                make: input.make ?? null,
                model: input.model ?? null,
                model_year: input.modelYear ?? null,
                vin: input.vin ?? null,
                license_plate: input.licensePlate ?? null,
                plate_state: input.plateState ?? null,
                current_odometer: input.currentOdometer ?? 0,
                status: input.status ?? 'active',
                assigned_driver_id: input.assignedDriverId ?? null,
                dot_inspection_expires_on: input.dotInspectionExpiresOn ?? null,
                registration_expires_on: input.registrationExpiresOn ?? null,
                notes: input.notes ?? null,
                created_by: createdBy,
            })
            .select('*')
            .single();
        if (error) throw error;
        return mapUnitRow(data as Record<string, unknown>);
    }
    async updateUnit(tenantId: string, id: string, input: Partial<UnitWrite>) {
        const patch: Record<string, unknown> = {};
        const current = await this.getUnit(tenantId, id);
        const motiveLocked = current?.source === 'motive';
        if (!motiveLocked && input.unitNumber !== undefined) patch.unit_number = input.unitNumber;
        if (!motiveLocked && input.unitType !== undefined) patch.unit_type = input.unitType;
        if (!motiveLocked && input.make !== undefined) patch.make = input.make;
        if (!motiveLocked && input.model !== undefined) patch.model = input.model;
        if (!motiveLocked && input.modelYear !== undefined) patch.model_year = input.modelYear;
        if (!motiveLocked && input.vin !== undefined) patch.vin = input.vin;
        if (input.licensePlate !== undefined) patch.license_plate = input.licensePlate;
        if (input.plateState !== undefined) patch.plate_state = input.plateState;
        if (!motiveLocked && input.currentOdometer !== undefined) patch.current_odometer = input.currentOdometer;
        if (input.status !== undefined) patch.status = input.status;
        if (input.assignedDriverId !== undefined) patch.assigned_driver_id = input.assignedDriverId;
        if (input.dotInspectionExpiresOn !== undefined) patch.dot_inspection_expires_on = input.dotInspectionExpiresOn;
        if (input.registrationExpiresOn !== undefined) patch.registration_expires_on = input.registrationExpiresOn;
        if (input.notes !== undefined) patch.notes = input.notes;
        const { data, error } = await this.supabase.from('equipment_units').update(patch).eq('tenant_id', tenantId).eq('id', id).select('*').maybeSingle();
        if (error) throw error;
        return data ? mapUnitRow(data as Record<string, unknown>) : null;
    }
    async deleteUnit(tenantId: string, id: string) {
        const { data, error } = await this.supabase.from('equipment_units').delete().eq('tenant_id', tenantId).eq('id', id).select('id');
        if (error) throw error;
        return ((data as { id: string }[] | null) ?? []).length > 0;
    }
    async listLogs(tenantId: string) {
        const { data, error } = await this.supabase.from('equipment_maintenance_logs').select('*').eq('tenant_id', tenantId).order('service_date', { ascending: false });
        if (error) throw error;
        return ((data as Record<string, unknown>[] | null) ?? []).map(mapLogRow);
    }
    async getLog(tenantId: string, id: string) {
        const { data, error } = await this.supabase.from('equipment_maintenance_logs').select('*').eq('tenant_id', tenantId).eq('id', id).maybeSingle();
        if (error) throw error;
        return data ? mapLogRow(data as Record<string, unknown>) : null;
    }
    async createLog(tenantId: string, input: MaintenanceWrite, createdBy: string | null, now: Date) {
        const { data, error } = await this.supabase
            .from('equipment_maintenance_logs')
            .insert({
                tenant_id: tenantId,
                unit_id: input.unitId,
                service_date: input.serviceDate ?? now.toISOString().slice(0, 10),
                category: input.category,
                title: input.title,
                vendor_name: input.vendorName ?? null,
                odometer_at_service: input.odometerAtService ?? null,
                cost_cents: input.costCents ?? 0,
                status: input.status ?? 'completed',
                invoice_storage_path: input.invoiceStoragePath ?? null,
                invoice_file_name: input.invoiceFileName ?? null,
                invoice_mime_type: input.invoiceMimeType ?? null,
                notes: input.notes ?? null,
                created_by: createdBy,
            })
            .select('*')
            .single();
        if (error) throw error;
        return mapLogRow(data as Record<string, unknown>);
    }
    async updateLog(tenantId: string, id: string, input: Partial<MaintenanceWrite>) {
        const patch: Record<string, unknown> = {};
        if (input.unitId !== undefined) patch.unit_id = input.unitId;
        if (input.serviceDate !== undefined) patch.service_date = input.serviceDate;
        if (input.category !== undefined) patch.category = input.category;
        if (input.title !== undefined) patch.title = input.title;
        if (input.vendorName !== undefined) patch.vendor_name = input.vendorName;
        if (input.odometerAtService !== undefined) patch.odometer_at_service = input.odometerAtService;
        if (input.costCents !== undefined) patch.cost_cents = input.costCents;
        if (input.status !== undefined) patch.status = input.status;
        if (input.invoiceStoragePath !== undefined) patch.invoice_storage_path = input.invoiceStoragePath;
        if (input.invoiceFileName !== undefined) patch.invoice_file_name = input.invoiceFileName;
        if (input.invoiceMimeType !== undefined) patch.invoice_mime_type = input.invoiceMimeType;
        if (input.notes !== undefined) patch.notes = input.notes;
        const { data, error } = await this.supabase.from('equipment_maintenance_logs').update(patch).eq('tenant_id', tenantId).eq('id', id).select('*').maybeSingle();
        if (error) throw error;
        return data ? mapLogRow(data as Record<string, unknown>) : null;
    }
    async uploadInvoice(tenantId: string, id: string, file: { fileName: string; mimeType: string; bytes: Uint8Array }) {
        const current = await this.getLog(tenantId, id);
        if (!current) return null;
        const path = buildEquipmentInvoicePath(tenantId, file.fileName);
        const uploaded = await this.supabase.storage.from(EQUIPMENT_INVOICES_BUCKET).upload(path, file.bytes, { contentType: file.mimeType, upsert: false });
        if (uploaded.error) throw uploaded.error;
        return this.updateLog(tenantId, id, {
            invoiceStoragePath: path,
            invoiceFileName: file.fileName,
            invoiceMimeType: file.mimeType,
        });
    }
    async listSchedules(tenantId: string) {
        const { data, error } = await this.supabase.from('equipment_pm_schedules').select('*').eq('tenant_id', tenantId).order('service_name');
        if (error) throw error;
        return ((data as Record<string, unknown>[] | null) ?? []).map(mapScheduleRow);
    }
    async getSchedule(tenantId: string, id: string) {
        const { data, error } = await this.supabase.from('equipment_pm_schedules').select('*').eq('tenant_id', tenantId).eq('id', id).maybeSingle();
        if (error) throw error;
        return data ? mapScheduleRow(data as Record<string, unknown>) : null;
    }
    async createSchedule(tenantId: string, input: PmScheduleWrite, now: Date) {
        const unit = await this.getUnit(tenantId, input.unitId);
        const today = now.toISOString().slice(0, 10);
        const computed = nextDueFromInterval({
            intervalMiles: input.intervalMiles ?? null,
            intervalDays: input.intervalDays ?? null,
            lastPerformedOdometer: input.lastPerformedOdometer ?? null,
            lastPerformedOn: input.lastPerformedOn ?? null,
            currentOdometer: unit?.currentOdometer ?? 0,
            today,
        });
        const { data, error } = await this.supabase
            .from('equipment_pm_schedules')
            .insert({
                tenant_id: tenantId,
                unit_id: input.unitId,
                service_name: input.serviceName,
                interval_miles: input.intervalMiles ?? null,
                interval_days: input.intervalDays ?? null,
                due_soon_miles: input.dueSoonMiles ?? 2500,
                due_soon_days: input.dueSoonDays ?? 30,
                last_performed_odometer: input.lastPerformedOdometer ?? null,
                last_performed_on: input.lastPerformedOn ?? null,
                next_due_odometer: input.nextDueOdometer ?? computed.nextDueOdometer,
                next_due_on: input.nextDueOn ?? computed.nextDueOn,
                is_active: input.isActive !== false,
            })
            .select('*')
            .single();
        if (error) throw error;
        return mapScheduleRow(data as Record<string, unknown>);
    }
    async updateSchedule(tenantId: string, id: string, input: Partial<PmScheduleWrite>) {
        const patch: Record<string, unknown> = {};
        if (input.serviceName !== undefined) patch.service_name = input.serviceName;
        if (input.intervalMiles !== undefined) patch.interval_miles = input.intervalMiles;
        if (input.intervalDays !== undefined) patch.interval_days = input.intervalDays;
        if (input.dueSoonMiles !== undefined) patch.due_soon_miles = input.dueSoonMiles;
        if (input.dueSoonDays !== undefined) patch.due_soon_days = input.dueSoonDays;
        if (input.lastPerformedOdometer !== undefined) patch.last_performed_odometer = input.lastPerformedOdometer;
        if (input.lastPerformedOn !== undefined) patch.last_performed_on = input.lastPerformedOn;
        if (input.nextDueOdometer !== undefined) patch.next_due_odometer = input.nextDueOdometer;
        if (input.nextDueOn !== undefined) patch.next_due_on = input.nextDueOn;
        if (input.isActive !== undefined) patch.is_active = input.isActive;
        const { data, error } = await this.supabase.from('equipment_pm_schedules').update(patch).eq('tenant_id', tenantId).eq('id', id).select('*').maybeSingle();
        if (error) throw error;
        return data ? mapScheduleRow(data as Record<string, unknown>) : null;
    }
    async listDvirs(tenantId: string) {
        const { data, error } = await this.supabase.from('equipment_dvirs').select('*').eq('tenant_id', tenantId).order('inspected_at', { ascending: false });
        if (error) throw error;
        return ((data as Record<string, unknown>[] | null) ?? []).map(mapDvirRow);
    }
    async getDvir(tenantId: string, id: string) {
        const { data, error } = await this.supabase.from('equipment_dvirs').select('*').eq('tenant_id', tenantId).eq('id', id).maybeSingle();
        if (error) throw error;
        return data ? mapDvirRow(data as Record<string, unknown>) : null;
    }
    async createDvir(tenantId: string, input: DvirWrite, now: Date) {
        const { data, error } = await this.supabase
            .from('equipment_dvirs')
            .insert({
                tenant_id: tenantId,
                unit_id: input.unitId,
                driver_user_id: input.driverUserId ?? null,
                inspection_type: input.inspectionType,
                inspected_at: input.inspectedAt ?? now.toISOString(),
                odometer: input.odometer ?? null,
                status: input.status ?? 'pass',
                defects: input.defects ?? [],
                notes: input.notes ?? null,
            })
            .select('*')
            .single();
        if (error) throw error;
        return mapDvirRow(data as Record<string, unknown>);
    }
    async updateDvir(tenantId: string, id: string, patch: Partial<DvirRecord>) {
        const row: Record<string, unknown> = {};
        if (patch.status !== undefined) row.status = patch.status;
        if (patch.defects !== undefined) row.defects = patch.defects;
        if (patch.notes !== undefined) row.notes = patch.notes;
        if (patch.resolvedAt !== undefined) row.resolved_at = patch.resolvedAt;
        if (patch.resolvedBy !== undefined) row.resolved_by = patch.resolvedBy;
        const { data, error } = await this.supabase.from('equipment_dvirs').update(row).eq('tenant_id', tenantId).eq('id', id).select('*').maybeSingle();
        if (error) throw error;
        return data ? mapDvirRow(data as Record<string, unknown>) : null;
    }
}
