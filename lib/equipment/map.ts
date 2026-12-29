import { parseDefects } from '@/lib/equipment/dvir';
import type {
    DvirRecord,
    DvirStatus,
    DvirType,
    EquipmentUnitRecord,
    MaintenanceCategory,
    MaintenanceLogRecord,
    MaintenanceStatus,
    PmScheduleRecord,
    UnitStatus,
    UnitType,
} from '@/lib/equipment/types';

function text(value: unknown): string | null {
    return typeof value === 'string' && value.trim() ? value : null;
}

function num(value: unknown): number | null {
    if (typeof value === 'number' && Number.isFinite(value)) {
        return value;
    }
    if (typeof value === 'string' && value.trim() && Number.isFinite(Number(value))) {
        return Number(value);
    }
    return null;
}

export function mapUnitRow(row: Record<string, unknown>): EquipmentUnitRecord {
    return {
        id: String(row.id),
        tenantId: String(row.tenant_id),
        unitNumber: String(row.unit_number ?? ''),
        unitType: row.unit_type as UnitType,
        make: text(row.make),
        model: text(row.model),
        modelYear: num(row.model_year),
        vin: text(row.vin),
        licensePlate: text(row.license_plate),
        plateState: text(row.plate_state),
        currentOdometer: num(row.current_odometer) ?? 0,
        status: (row.status as UnitStatus) ?? 'active',
        assignedDriverId: text(row.assigned_driver_id),
        dotInspectionExpiresOn: text(row.dot_inspection_expires_on),
        registrationExpiresOn: text(row.registration_expires_on),
        notes: text(row.notes),
        source: text(row.source) ?? 'manual',
        externalId: text(row.external_id),
        isDemo: row.is_demo === true,
        createdBy: text(row.created_by),
        createdAt: String(row.created_at ?? ''),
        updatedAt: String(row.updated_at ?? ''),
    };
}

export function mapLogRow(row: Record<string, unknown>): MaintenanceLogRecord {
    return {
        id: String(row.id),
        tenantId: String(row.tenant_id),
        unitId: String(row.unit_id),
        serviceDate: String(row.service_date ?? ''),
        category: row.category as MaintenanceCategory,
        title: String(row.title ?? ''),
        vendorName: text(row.vendor_name),
        odometerAtService: num(row.odometer_at_service),
        costCents: num(row.cost_cents) ?? 0,
        status: (row.status as MaintenanceStatus) ?? 'completed',
        invoiceStoragePath: text(row.invoice_storage_path),
        invoiceFileName: text(row.invoice_file_name),
        invoiceMimeType: text(row.invoice_mime_type),
        notes: text(row.notes),
        isDemo: row.is_demo === true,
        createdBy: text(row.created_by),
        createdAt: String(row.created_at ?? ''),
        updatedAt: String(row.updated_at ?? ''),
    };
}

export function mapScheduleRow(row: Record<string, unknown>): PmScheduleRecord {
    return {
        id: String(row.id),
        tenantId: String(row.tenant_id),
        unitId: String(row.unit_id),
        serviceName: String(row.service_name ?? ''),
        intervalMiles: num(row.interval_miles),
        intervalDays: num(row.interval_days),
        dueSoonMiles: num(row.due_soon_miles) ?? 2500,
        dueSoonDays: num(row.due_soon_days) ?? 30,
        lastPerformedOdometer: num(row.last_performed_odometer),
        lastPerformedOn: text(row.last_performed_on),
        nextDueOdometer: num(row.next_due_odometer),
        nextDueOn: text(row.next_due_on),
        isActive: row.is_active !== false,
        isDemo: row.is_demo === true,
        createdAt: String(row.created_at ?? ''),
        updatedAt: String(row.updated_at ?? ''),
    };
}

export function mapDvirRow(row: Record<string, unknown>): DvirRecord {
    return {
        id: String(row.id),
        tenantId: String(row.tenant_id),
        unitId: String(row.unit_id),
        driverUserId: text(row.driver_user_id),
        inspectionType: row.inspection_type as DvirType,
        inspectedAt: String(row.inspected_at ?? ''),
        odometer: num(row.odometer),
        status: (row.status as DvirStatus) ?? 'pass',
        defects: parseDefects(row.defects),
        notes: text(row.notes),
        source: text(row.source) ?? 'manual',
        externalId: text(row.external_id),
        resolvedAt: text(row.resolved_at),
        resolvedBy: text(row.resolved_by),
        isDemo: row.is_demo === true,
        createdAt: String(row.created_at ?? ''),
        updatedAt: String(row.updated_at ?? ''),
    };
}
