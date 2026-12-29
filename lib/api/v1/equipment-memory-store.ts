import { newId } from '@/lib/api/v1/keys';
import type { DvirWrite, EquipmentApiStore, MaintenanceWrite, PmScheduleWrite, UnitWrite } from '@/lib/api/v1/equipment-store';
import { nextDueFromInterval } from '@/lib/equipment/pm';
import { buildEquipmentInvoicePath } from '@/lib/equipment/storage';
import type { DvirRecord, EquipmentUnitRecord, MaintenanceLogRecord, PmScheduleRecord } from '@/lib/equipment/types';

export class MemoryEquipmentStore implements EquipmentApiStore {
    units: EquipmentUnitRecord[] = [];
    logs: MaintenanceLogRecord[] = [];
    schedules: PmScheduleRecord[] = [];
    dvirs: DvirRecord[] = [];

    async listUnits(tenantId: string) {
        return this.units.filter((row) => row.tenantId === tenantId);
    }
    async getUnit(tenantId: string, id: string) {
        return this.units.find((row) => row.tenantId === tenantId && row.id === id) ?? null;
    }
    async createUnit(tenantId: string, input: UnitWrite, createdBy: string | null, now: Date) {
        const record: EquipmentUnitRecord = {
            id: newId(),
            tenantId,
            unitNumber: input.unitNumber,
            unitType: input.unitType,
            make: input.make ?? null,
            model: input.model ?? null,
            modelYear: input.modelYear ?? null,
            vin: input.vin ?? null,
            licensePlate: input.licensePlate ?? null,
            plateState: input.plateState ?? null,
            currentOdometer: input.currentOdometer ?? 0,
            status: input.status ?? 'active',
            assignedDriverId: input.assignedDriverId ?? null,
            dotInspectionExpiresOn: input.dotInspectionExpiresOn ?? null,
            registrationExpiresOn: input.registrationExpiresOn ?? null,
            notes: input.notes ?? null,
            source: 'manual',
            externalId: null,
            isDemo: false,
            createdBy,
            createdAt: now.toISOString(),
            updatedAt: now.toISOString(),
        };
        this.units.push(record);
        return record;
    }
    async updateUnit(tenantId: string, id: string, input: Partial<UnitWrite>, now: Date) {
        const current = await this.getUnit(tenantId, id);
        if (!current) return null;
        const next = {
            ...current,
            unitNumber: input.unitNumber ?? current.unitNumber,
            unitType: input.unitType ?? current.unitType,
            make: input.make === undefined ? current.make : input.make,
            model: input.model === undefined ? current.model : input.model,
            modelYear: input.modelYear === undefined ? current.modelYear : input.modelYear,
            vin: input.vin === undefined ? current.vin : input.vin,
            licensePlate: input.licensePlate === undefined ? current.licensePlate : input.licensePlate,
            plateState: input.plateState === undefined ? current.plateState : input.plateState,
            currentOdometer: input.currentOdometer ?? current.currentOdometer,
            status: input.status ?? current.status,
            assignedDriverId: input.assignedDriverId === undefined ? current.assignedDriverId : input.assignedDriverId,
            dotInspectionExpiresOn: input.dotInspectionExpiresOn === undefined ? current.dotInspectionExpiresOn : input.dotInspectionExpiresOn,
            registrationExpiresOn: input.registrationExpiresOn === undefined ? current.registrationExpiresOn : input.registrationExpiresOn,
            notes: input.notes === undefined ? current.notes : input.notes,
            updatedAt: now.toISOString(),
        };
        this.units = this.units.map((row) => (row.id === id ? next : row));
        return next;
    }
    async deleteUnit(tenantId: string, id: string) {
        const before = this.units.length;
        this.units = this.units.filter((row) => !(row.tenantId === tenantId && row.id === id));
        this.logs = this.logs.filter((row) => row.unitId !== id);
        this.schedules = this.schedules.filter((row) => row.unitId !== id);
        this.dvirs = this.dvirs.filter((row) => row.unitId !== id);
        return this.units.length < before;
    }
    async listLogs(tenantId: string) {
        return this.logs.filter((row) => row.tenantId === tenantId);
    }
    async getLog(tenantId: string, id: string) {
        return this.logs.find((row) => row.tenantId === tenantId && row.id === id) ?? null;
    }
    async createLog(tenantId: string, input: MaintenanceWrite, createdBy: string | null, now: Date) {
        const record: MaintenanceLogRecord = {
            id: newId(),
            tenantId,
            unitId: input.unitId,
            serviceDate: input.serviceDate ?? now.toISOString().slice(0, 10),
            category: input.category,
            title: input.title,
            vendorName: input.vendorName ?? null,
            odometerAtService: input.odometerAtService ?? null,
            costCents: input.costCents ?? 0,
            status: input.status ?? 'completed',
            invoiceStoragePath: input.invoiceStoragePath ?? null,
            invoiceFileName: input.invoiceFileName ?? null,
            invoiceMimeType: input.invoiceMimeType ?? null,
            notes: input.notes ?? null,
            isDemo: false,
            createdBy,
            createdAt: now.toISOString(),
            updatedAt: now.toISOString(),
        };
        this.logs.push(record);
        return record;
    }
    async updateLog(tenantId: string, id: string, input: Partial<MaintenanceWrite>, now: Date) {
        const current = await this.getLog(tenantId, id);
        if (!current) return null;
        const next = {
            ...current,
            unitId: input.unitId ?? current.unitId,
            serviceDate: input.serviceDate ?? current.serviceDate,
            category: input.category ?? current.category,
            title: input.title ?? current.title,
            vendorName: input.vendorName === undefined ? current.vendorName : input.vendorName,
            odometerAtService: input.odometerAtService === undefined ? current.odometerAtService : input.odometerAtService,
            costCents: input.costCents ?? current.costCents,
            status: input.status ?? current.status,
            invoiceStoragePath: input.invoiceStoragePath === undefined ? current.invoiceStoragePath : input.invoiceStoragePath,
            invoiceFileName: input.invoiceFileName === undefined ? current.invoiceFileName : input.invoiceFileName,
            invoiceMimeType: input.invoiceMimeType === undefined ? current.invoiceMimeType : input.invoiceMimeType,
            notes: input.notes === undefined ? current.notes : input.notes,
            updatedAt: now.toISOString(),
        };
        this.logs = this.logs.map((row) => (row.id === id ? next : row));
        return next;
    }
    async uploadInvoice(tenantId: string, id: string, file: { fileName: string; mimeType: string; bytes: Uint8Array }, now: Date) {
        const current = await this.getLog(tenantId, id);
        if (!current) return null;
        return this.updateLog(
            tenantId,
            id,
            {
                invoiceStoragePath: buildEquipmentInvoicePath(tenantId, file.fileName),
                invoiceFileName: file.fileName,
                invoiceMimeType: file.mimeType,
            },
            now,
        );
    }
    async listSchedules(tenantId: string) {
        return this.schedules.filter((row) => row.tenantId === tenantId);
    }
    async getSchedule(tenantId: string, id: string) {
        return this.schedules.find((row) => row.tenantId === tenantId && row.id === id) ?? null;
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
        const record: PmScheduleRecord = {
            id: newId(),
            tenantId,
            unitId: input.unitId,
            serviceName: input.serviceName,
            intervalMiles: input.intervalMiles ?? null,
            intervalDays: input.intervalDays ?? null,
            dueSoonMiles: input.dueSoonMiles ?? 2500,
            dueSoonDays: input.dueSoonDays ?? 30,
            lastPerformedOdometer: input.lastPerformedOdometer ?? null,
            lastPerformedOn: input.lastPerformedOn ?? null,
            nextDueOdometer: input.nextDueOdometer ?? computed.nextDueOdometer,
            nextDueOn: input.nextDueOn ?? computed.nextDueOn,
            isActive: input.isActive !== false,
            isDemo: false,
            createdAt: now.toISOString(),
            updatedAt: now.toISOString(),
        };
        this.schedules.push(record);
        return record;
    }
    async updateSchedule(tenantId: string, id: string, input: Partial<PmScheduleWrite>, now: Date) {
        const current = await this.getSchedule(tenantId, id);
        if (!current) return null;
        const next = {
            ...current,
            serviceName: input.serviceName ?? current.serviceName,
            intervalMiles: input.intervalMiles === undefined ? current.intervalMiles : input.intervalMiles,
            intervalDays: input.intervalDays === undefined ? current.intervalDays : input.intervalDays,
            dueSoonMiles: input.dueSoonMiles ?? current.dueSoonMiles,
            dueSoonDays: input.dueSoonDays ?? current.dueSoonDays,
            lastPerformedOdometer: input.lastPerformedOdometer === undefined ? current.lastPerformedOdometer : input.lastPerformedOdometer,
            lastPerformedOn: input.lastPerformedOn === undefined ? current.lastPerformedOn : input.lastPerformedOn,
            nextDueOdometer: input.nextDueOdometer === undefined ? current.nextDueOdometer : input.nextDueOdometer,
            nextDueOn: input.nextDueOn === undefined ? current.nextDueOn : input.nextDueOn,
            isActive: input.isActive ?? current.isActive,
            updatedAt: now.toISOString(),
        };
        this.schedules = this.schedules.map((row) => (row.id === id ? next : row));
        return next;
    }
    async listDvirs(tenantId: string) {
        return this.dvirs.filter((row) => row.tenantId === tenantId);
    }
    async getDvir(tenantId: string, id: string) {
        return this.dvirs.find((row) => row.tenantId === tenantId && row.id === id) ?? null;
    }
    async createDvir(tenantId: string, input: DvirWrite, now: Date) {
        const record: DvirRecord = {
            id: newId(),
            tenantId,
            unitId: input.unitId,
            driverUserId: input.driverUserId ?? null,
            inspectionType: input.inspectionType,
            inspectedAt: input.inspectedAt ?? now.toISOString(),
            odometer: input.odometer ?? null,
            status: input.status ?? 'pass',
            defects: input.defects ?? [],
            notes: input.notes ?? null,
            source: 'manual',
            externalId: null,
            resolvedAt: null,
            resolvedBy: null,
            isDemo: false,
            createdAt: now.toISOString(),
            updatedAt: now.toISOString(),
        };
        this.dvirs.push(record);
        return record;
    }
    async updateDvir(tenantId: string, id: string, patch: Partial<DvirRecord>, now: Date) {
        const current = await this.getDvir(tenantId, id);
        if (!current) return null;
        const next = { ...current, ...patch, id: current.id, tenantId: current.tenantId, updatedAt: now.toISOString() };
        this.dvirs = this.dvirs.map((row) => (row.id === id ? next : row));
        return next;
    }
}
