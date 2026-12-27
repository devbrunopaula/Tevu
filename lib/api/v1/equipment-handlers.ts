import { apiError, validationError } from '@/lib/api/v1/errors';
import { finishEquipmentAuth, resolveEquipmentAuth, type EquipmentAuth } from '@/lib/api/v1/equipment-auth';
import type { EquipmentApiStore } from '@/lib/api/v1/equipment-store';
import type { ApiV1Store } from '@/lib/api/v1/store';
import { canLogEquipmentRepair, canManageEquipmentFleet, canModifyPmSchedules, canResolveDvir, canSubmitDvir } from '@/lib/equipment/access';
import { dvirStatusFromDefects, parseDefects } from '@/lib/equipment/dvir';
import { completePmSchedule } from '@/lib/equipment/pm';
import {
    MAX_INVOICE_BYTES,
    createEquipmentInvoiceSignedUrl,
    isAllowedInvoiceMime,
    isEquipmentInvoicePath,
    mimeFromFileName,
} from '@/lib/equipment/storage';
import {
    DVIR_TYPES,
    MAINTENANCE_CATEGORIES,
    MAINTENANCE_STATUSES,
    UNIT_STATUSES,
    UNIT_TYPES,
    type DvirRecord,
    type EquipmentUnitRecord,
    type MaintenanceLogRecord,
    type PmScheduleRecord,
} from '@/lib/equipment/types';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import { z } from 'zod';

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const unitSchema = z
    .object({
        unit_number: z.string().trim().min(1).max(40),
        unit_type: z.enum(UNIT_TYPES),
        make: z.string().trim().max(80).nullable().optional(),
        model: z.string().trim().max(80).nullable().optional(),
        model_year: z.number().int().min(1980).max(2100).nullable().optional(),
        vin: z.string().trim().max(32).nullable().optional(),
        license_plate: z.string().trim().max(20).nullable().optional(),
        plate_state: z.string().trim().regex(/^[A-Z]{2}$/).nullable().optional(),
        current_odometer: z.number().int().nonnegative().optional(),
        status: z.enum(UNIT_STATUSES).optional(),
        assigned_driver_id: z.string().uuid().nullable().optional(),
        dot_inspection_expires_on: day.nullable().optional(),
        registration_expires_on: day.nullable().optional(),
        notes: z.string().trim().max(2000).nullable().optional(),
    })
    .strict();

const unitPatchSchema = unitSchema.partial().refine((value) => Object.keys(value).length > 0, { message: 'Provide at least one field to update.' });

const logSchema = z
    .object({
        unit_id: z.string().uuid(),
        service_date: day.optional(),
        category: z.enum(MAINTENANCE_CATEGORIES),
        title: z.string().trim().min(1).max(160),
        vendor_name: z.string().trim().max(160).nullable().optional(),
        odometer_at_service: z.number().int().nonnegative().nullable().optional(),
        cost_cents: z.number().int().nonnegative().optional(),
        status: z.enum(MAINTENANCE_STATUSES).optional(),
        notes: z.string().trim().max(2000).nullable().optional(),
    })
    .strict();

const scheduleSchema = z
    .object({
        unit_id: z.string().uuid(),
        service_name: z.string().trim().min(1).max(160),
        interval_miles: z.number().int().positive().nullable().optional(),
        interval_days: z.number().int().positive().nullable().optional(),
        due_soon_miles: z.number().int().nonnegative().optional(),
        due_soon_days: z.number().int().nonnegative().optional(),
        last_performed_odometer: z.number().int().nonnegative().nullable().optional(),
        last_performed_on: day.nullable().optional(),
        is_active: z.boolean().optional(),
    })
    .strict()
    .refine((value) => value.interval_miles != null || value.interval_days != null, { message: 'Provide interval_miles or interval_days.' });

const completeSchema = z
    .object({
        completed: z.literal(true),
        odometer: z.number().int().nonnegative().optional(),
        performed_on: day.optional(),
        log_maintenance: z.boolean().optional(),
        cost_cents: z.number().int().nonnegative().optional(),
    })
    .strict();

const dvirSchema = z
    .object({
        unit_id: z.string().uuid(),
        inspection_type: z.enum(DVIR_TYPES),
        odometer: z.number().int().nonnegative().nullable().optional(),
        defects: z.array(z.object({ id: z.string(), label: z.string(), checked: z.boolean(), notes: z.string().nullable().optional() })).optional(),
        notes: z.string().trim().max(2000).nullable().optional(),
        inspected_at: z.string().optional(),
    })
    .strict();

function officeOnly(auth: EquipmentAuth): boolean {
    return auth.mode === 'api' || canManageEquipmentFleet(auth.role);
}

async function readJson(request: Request): Promise<unknown | Response> {
    try {
        return await request.json();
    } catch {
        return apiError(400, 'invalid_request', 'Request body must be JSON.');
    }
}

function publicUnit(row: EquipmentUnitRecord) {
    return {
        id: row.id,
        unit_number: row.unitNumber,
        unit_type: row.unitType,
        make: row.make,
        model: row.model,
        model_year: row.modelYear,
        vin: row.vin,
        license_plate: row.licensePlate,
        plate_state: row.plateState,
        current_odometer: row.currentOdometer,
        status: row.status,
        assigned_driver_id: row.assignedDriverId,
        dot_inspection_expires_on: row.dotInspectionExpiresOn,
        registration_expires_on: row.registrationExpiresOn,
        notes: row.notes,
        created_at: row.createdAt,
        updated_at: row.updatedAt,
    };
}

function publicLog(row: MaintenanceLogRecord) {
    return {
        id: row.id,
        unit_id: row.unitId,
        service_date: row.serviceDate,
        category: row.category,
        title: row.title,
        vendor_name: row.vendorName,
        odometer_at_service: row.odometerAtService,
        cost_cents: row.costCents,
        status: row.status,
        invoice_file_name: row.invoiceFileName,
        invoice_mime_type: row.invoiceMimeType,
        has_invoice: Boolean(row.invoiceStoragePath),
        notes: row.notes,
        created_at: row.createdAt,
        updated_at: row.updatedAt,
    };
}

function publicSchedule(row: PmScheduleRecord) {
    return {
        id: row.id,
        unit_id: row.unitId,
        service_name: row.serviceName,
        interval_miles: row.intervalMiles,
        interval_days: row.intervalDays,
        due_soon_miles: row.dueSoonMiles,
        due_soon_days: row.dueSoonDays,
        last_performed_odometer: row.lastPerformedOdometer,
        last_performed_on: row.lastPerformedOn,
        next_due_odometer: row.nextDueOdometer,
        next_due_on: row.nextDueOn,
        is_active: row.isActive,
        created_at: row.createdAt,
        updated_at: row.updatedAt,
    };
}

function publicDvir(row: DvirRecord) {
    return {
        id: row.id,
        unit_id: row.unitId,
        driver_user_id: row.driverUserId,
        inspection_type: row.inspectionType,
        inspected_at: row.inspectedAt,
        odometer: row.odometer,
        status: row.status,
        defects: row.defects,
        notes: row.notes,
        resolved_at: row.resolvedAt,
        resolved_by: row.resolvedBy,
        created_at: row.createdAt,
        updated_at: row.updatedAt,
    };
}

async function withAuth(
    request: Request,
    authStore: ApiV1Store,
    scope: 'equipment:read' | 'equipment:write',
    now: Date,
    run: (auth: EquipmentAuth) => Promise<Response>,
): Promise<Response> {
    const auth = await resolveEquipmentAuth(request, authStore, scope, now);
    if (auth instanceof Response) {
        return auth;
    }
    const response = await run(auth);
    return finishEquipmentAuth(request, authStore, auth, response, now);
}

export async function handleListEquipment(request: Request, authStore: ApiV1Store, store: EquipmentApiStore, now = new Date()) {
    return withAuth(request, authStore, 'equipment:read', now, async (auth) => {
        const rows = await store.listUnits(auth.tenantId);
        return Response.json({ data: rows.map(publicUnit) });
    });
}

export async function handleCreateEquipment(request: Request, authStore: ApiV1Store, store: EquipmentApiStore, now = new Date()) {
    return withAuth(request, authStore, 'equipment:write', now, async (auth) => {
        if (!officeOnly(auth)) return apiError(403, 'forbidden', 'Only office roles can add units.');
        const body = await readJson(request);
        if (body instanceof Response) return body;
        const parsed = unitSchema.safeParse(body);
        if (!parsed.success) return validationError(parsed.error);
        const created = await store.createUnit(
            auth.tenantId,
            {
                unitNumber: parsed.data.unit_number,
                unitType: parsed.data.unit_type,
                make: parsed.data.make,
                model: parsed.data.model,
                modelYear: parsed.data.model_year,
                vin: parsed.data.vin,
                licensePlate: parsed.data.license_plate,
                plateState: parsed.data.plate_state,
                currentOdometer: parsed.data.current_odometer,
                status: parsed.data.status,
                assignedDriverId: parsed.data.assigned_driver_id,
                dotInspectionExpiresOn: parsed.data.dot_inspection_expires_on,
                registrationExpiresOn: parsed.data.registration_expires_on,
                notes: parsed.data.notes,
            },
            auth.userId,
            now,
        );
        return Response.json({ data: publicUnit(created) }, { status: 201 });
    });
}

export async function handleGetEquipment(request: Request, authStore: ApiV1Store, store: EquipmentApiStore, id: string, now = new Date()) {
    return withAuth(request, authStore, 'equipment:read', now, async (auth) => {
        const row = await store.getUnit(auth.tenantId, id);
        if (!row) return apiError(404, 'not_found', 'Unit not found.');
        return Response.json({ data: publicUnit(row) });
    });
}

export async function handlePatchEquipment(request: Request, authStore: ApiV1Store, store: EquipmentApiStore, id: string, now = new Date()) {
    return withAuth(request, authStore, 'equipment:write', now, async (auth) => {
        if (!officeOnly(auth)) return apiError(403, 'forbidden', 'Only office roles can update units.');
        const body = await readJson(request);
        if (body instanceof Response) return body;
        const parsed = unitPatchSchema.safeParse(body);
        if (!parsed.success) return validationError(parsed.error);
        const updated = await store.updateUnit(
            auth.tenantId,
            id,
            {
                unitNumber: parsed.data.unit_number,
                unitType: parsed.data.unit_type,
                make: parsed.data.make,
                model: parsed.data.model,
                modelYear: parsed.data.model_year,
                vin: parsed.data.vin,
                licensePlate: parsed.data.license_plate,
                plateState: parsed.data.plate_state,
                currentOdometer: parsed.data.current_odometer,
                status: parsed.data.status,
                assignedDriverId: parsed.data.assigned_driver_id,
                dotInspectionExpiresOn: parsed.data.dot_inspection_expires_on,
                registrationExpiresOn: parsed.data.registration_expires_on,
                notes: parsed.data.notes,
            },
            now,
        );
        if (!updated) return apiError(404, 'not_found', 'Unit not found.');
        return Response.json({ data: publicUnit(updated) });
    });
}

export async function handleDeleteEquipment(request: Request, authStore: ApiV1Store, store: EquipmentApiStore, id: string, now = new Date()) {
    return withAuth(request, authStore, 'equipment:write', now, async (auth) => {
        if (!officeOnly(auth)) return apiError(403, 'forbidden', 'Only office roles can delete units.');
        const deleted = await store.deleteUnit(auth.tenantId, id);
        if (!deleted) return apiError(404, 'not_found', 'Unit not found.');
        return Response.json({ data: { id, deleted: true } });
    });
}

export async function handleListMaintenance(request: Request, authStore: ApiV1Store, store: EquipmentApiStore, now = new Date()) {
    return withAuth(request, authStore, 'equipment:read', now, async (auth) => {
        const rows = await store.listLogs(auth.tenantId);
        return Response.json({ data: rows.map(publicLog) });
    });
}

export async function handleCreateMaintenance(request: Request, authStore: ApiV1Store, store: EquipmentApiStore, now = new Date()) {
    return withAuth(request, authStore, 'equipment:write', now, async (auth) => {
        if (auth.mode === 'session' && !canLogEquipmentRepair(auth.role)) {
            return apiError(403, 'forbidden', 'You cannot log repairs.');
        }
        const body = await readJson(request);
        if (body instanceof Response) return body;
        const parsed = logSchema.safeParse(body);
        if (!parsed.success) return validationError(parsed.error);
        const unit = await store.getUnit(auth.tenantId, parsed.data.unit_id);
        if (!unit) return apiError(404, 'not_found', 'Unit not found.');
        const created = await store.createLog(
            auth.tenantId,
            {
                unitId: parsed.data.unit_id,
                serviceDate: parsed.data.service_date,
                category: parsed.data.category,
                title: parsed.data.title,
                vendorName: parsed.data.vendor_name,
                odometerAtService: parsed.data.odometer_at_service,
                costCents: parsed.data.cost_cents,
                status: parsed.data.status,
                notes: parsed.data.notes,
            },
            auth.userId,
            now,
        );
        return Response.json({ data: publicLog(created) }, { status: 201 });
    });
}

export async function handleGetMaintenanceInvoice(request: Request, authStore: ApiV1Store, store: EquipmentApiStore, id: string, now = new Date()) {
    return withAuth(request, authStore, 'equipment:read', now, async (auth) => {
        const log = await store.getLog(auth.tenantId, id);
        if (!log) return apiError(404, 'not_found', 'Maintenance record not found.');
        if (!log.invoiceStoragePath || !isEquipmentInvoicePath(auth.tenantId, log.invoiceStoragePath)) {
            return apiError(404, 'not_found', 'No invoice is stored for this record.');
        }
        const signed = await createEquipmentInvoiceSignedUrl(createServiceRoleClient(), auth.tenantId, log.invoiceStoragePath);
        if (!signed) return apiError(404, 'not_found', 'Invoice could not be signed.');
        return Response.json({ data: { url: signed, file_name: log.invoiceFileName, mime_type: log.invoiceMimeType, expires_in: 120 } });
    });
}

async function readInvoiceUpload(request: Request): Promise<{ fileName: string; mimeType: string; bytes: Uint8Array } | Response> {
    const contentType = request.headers.get('content-type') ?? '';
    if (contentType.includes('multipart/form-data')) {
        const form = await request.formData();
        const file = form.get('file');
        if (!(file instanceof File) || file.size === 0) {
            return apiError(400, 'invalid_request', 'Attach a PDF, JPG, or PNG invoice.');
        }
        if (file.size > MAX_INVOICE_BYTES) {
            return apiError(400, 'invalid_request', 'Invoice must be 10 MB or smaller.');
        }
        const mimeType = file.type || mimeFromFileName(file.name);
        if (!isAllowedInvoiceMime(mimeType)) {
            return apiError(400, 'invalid_request', 'Invoice must be a PDF, JPG, or PNG.');
        }
        return { fileName: file.name, mimeType, bytes: new Uint8Array(await file.arrayBuffer()) };
    }
    const body = await readJson(request);
    if (body instanceof Response) return body;
    const parsed = z
        .object({
            file_name: z.string().trim().min(1).max(180),
            mime_type: z.string().trim().min(1).max(80).optional(),
            content_base64: z.string().min(1),
        })
        .strict()
        .safeParse(body);
    if (!parsed.success) return validationError(parsed.error);
    let bytes: Uint8Array;
    try {
        bytes = new Uint8Array(Buffer.from(parsed.data.content_base64, 'base64'));
    } catch {
        return apiError(400, 'invalid_request', 'Invoice content must be base64.');
    }
    if (bytes.byteLength === 0 || bytes.byteLength > MAX_INVOICE_BYTES) {
        return apiError(400, 'invalid_request', 'Invoice must be 10 MB or smaller.');
    }
    const mimeType = parsed.data.mime_type || mimeFromFileName(parsed.data.file_name);
    if (!isAllowedInvoiceMime(mimeType)) {
        return apiError(400, 'invalid_request', 'Invoice must be a PDF, JPG, or PNG.');
    }
    return { fileName: parsed.data.file_name, mimeType, bytes };
}

export async function handleUploadMaintenanceInvoice(request: Request, authStore: ApiV1Store, store: EquipmentApiStore, id: string, now = new Date()) {
    return withAuth(request, authStore, 'equipment:write', now, async (auth) => {
        if (auth.mode === 'session' && !canLogEquipmentRepair(auth.role)) {
            return apiError(403, 'forbidden', 'You cannot upload invoices.');
        }
        const log = await store.getLog(auth.tenantId, id);
        if (!log) return apiError(404, 'not_found', 'Maintenance record not found.');
        const file = await readInvoiceUpload(request);
        if (file instanceof Response) return file;
        const updated = await store.uploadInvoice(auth.tenantId, id, file, now);
        if (!updated) return apiError(404, 'not_found', 'Maintenance record not found.');
        return Response.json({ data: publicLog(updated) });
    });
}

export async function handleListPmSchedules(request: Request, authStore: ApiV1Store, store: EquipmentApiStore, now = new Date()) {
    return withAuth(request, authStore, 'equipment:read', now, async (auth) => {
        const rows = await store.listSchedules(auth.tenantId);
        return Response.json({ data: rows.map(publicSchedule) });
    });
}

export async function handleCreatePmSchedule(request: Request, authStore: ApiV1Store, store: EquipmentApiStore, now = new Date()) {
    return withAuth(request, authStore, 'equipment:write', now, async (auth) => {
        if (auth.mode === 'session' && !canModifyPmSchedules(auth.role)) {
            return apiError(403, 'forbidden', 'Only office roles can change PM schedules.');
        }
        const body = await readJson(request);
        if (body instanceof Response) return body;
        const parsed = scheduleSchema.safeParse(body);
        if (!parsed.success) return validationError(parsed.error);
        const unit = await store.getUnit(auth.tenantId, parsed.data.unit_id);
        if (!unit) return apiError(404, 'not_found', 'Unit not found.');
        const created = await store.createSchedule(
            auth.tenantId,
            {
                unitId: parsed.data.unit_id,
                serviceName: parsed.data.service_name,
                intervalMiles: parsed.data.interval_miles,
                intervalDays: parsed.data.interval_days,
                dueSoonMiles: parsed.data.due_soon_miles,
                dueSoonDays: parsed.data.due_soon_days,
                lastPerformedOdometer: parsed.data.last_performed_odometer,
                lastPerformedOn: parsed.data.last_performed_on,
                isActive: parsed.data.is_active,
            },
            now,
        );
        return Response.json({ data: publicSchedule(created) }, { status: 201 });
    });
}

export async function handlePatchPmSchedule(request: Request, authStore: ApiV1Store, store: EquipmentApiStore, id: string, now = new Date()) {
    return withAuth(request, authStore, 'equipment:write', now, async (auth) => {
        if (auth.mode === 'session' && !canModifyPmSchedules(auth.role)) {
            return apiError(403, 'forbidden', 'Only office roles can change PM schedules.');
        }
        const body = await readJson(request);
        if (body instanceof Response) return body;
        const parsed = completeSchema.safeParse(body);
        if (!parsed.success) return validationError(parsed.error);
        const schedule = await store.getSchedule(auth.tenantId, id);
        if (!schedule) return apiError(404, 'not_found', 'PM schedule not found.');
        const unit = await store.getUnit(auth.tenantId, schedule.unitId);
        const performedOn = parsed.data.performed_on ?? now.toISOString().slice(0, 10);
        const odometer = parsed.data.odometer ?? unit?.currentOdometer ?? schedule.lastPerformedOdometer ?? 0;
        const next = completePmSchedule(schedule, { odometer, performedOn });
        const updated = await store.updateSchedule(auth.tenantId, id, next, now);
        if (!updated) return apiError(404, 'not_found', 'PM schedule not found.');
        if (parsed.data.log_maintenance) {
            await store.createLog(
                auth.tenantId,
                {
                    unitId: schedule.unitId,
                    serviceDate: performedOn,
                    category: 'preventive_maintenance',
                    title: schedule.serviceName,
                    odometerAtService: odometer,
                    costCents: parsed.data.cost_cents ?? 0,
                    status: 'completed',
                },
                auth.userId,
                now,
            );
        }
        return Response.json({ data: publicSchedule(updated) });
    });
}

export async function handleListDvirs(request: Request, authStore: ApiV1Store, store: EquipmentApiStore, now = new Date()) {
    return withAuth(request, authStore, 'equipment:read', now, async (auth) => {
        const rows = await store.listDvirs(auth.tenantId);
        return Response.json({ data: rows.map(publicDvir) });
    });
}

export async function handleCreateDvir(request: Request, authStore: ApiV1Store, store: EquipmentApiStore, now = new Date()) {
    return withAuth(request, authStore, 'equipment:write', now, async (auth) => {
        if (auth.mode === 'session' && !canSubmitDvir(auth.role)) {
            return apiError(403, 'forbidden', 'You cannot submit a DVIR.');
        }
        const body = await readJson(request);
        if (body instanceof Response) return body;
        const parsed = dvirSchema.safeParse(body);
        if (!parsed.success) return validationError(parsed.error);
        const unit = await store.getUnit(auth.tenantId, parsed.data.unit_id);
        if (!unit) return apiError(404, 'not_found', 'Unit not found.');
        const defects = parseDefects(parsed.data.defects ?? []);
        const created = await store.createDvir(
            auth.tenantId,
            {
                unitId: parsed.data.unit_id,
                driverUserId: auth.userId,
                inspectionType: parsed.data.inspection_type,
                inspectedAt: parsed.data.inspected_at,
                odometer: parsed.data.odometer,
                status: dvirStatusFromDefects(defects),
                defects,
                notes: parsed.data.notes,
            },
            now,
        );
        return Response.json({ data: publicDvir(created) }, { status: 201 });
    });
}

export async function handlePatchDvir(request: Request, authStore: ApiV1Store, store: EquipmentApiStore, id: string, now = new Date()) {
    return withAuth(request, authStore, 'equipment:write', now, async (auth) => {
        if (auth.mode === 'session' && !canResolveDvir(auth.role)) {
            return apiError(403, 'forbidden', 'Only office roles can resolve DVIR defects.');
        }
        const current = await store.getDvir(auth.tenantId, id);
        if (!current) return apiError(404, 'not_found', 'DVIR not found.');
        const updated = await store.updateDvir(
            auth.tenantId,
            id,
            { status: 'resolved', resolvedAt: now.toISOString(), resolvedBy: auth.userId },
            now,
        );
        if (!updated) return apiError(404, 'not_found', 'DVIR not found.');
        return Response.json({ data: publicDvir(updated) });
    });
}
