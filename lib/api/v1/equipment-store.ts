import type { DvirRecord, EquipmentUnitRecord, MaintenanceLogRecord, PmScheduleRecord } from '@/lib/equipment/types';

export type UnitWrite = {
    unitNumber: string;
    unitType: EquipmentUnitRecord['unitType'];
    make?: string | null;
    model?: string | null;
    modelYear?: number | null;
    vin?: string | null;
    licensePlate?: string | null;
    plateState?: string | null;
    currentOdometer?: number;
    status?: EquipmentUnitRecord['status'];
    assignedDriverId?: string | null;
    dotInspectionExpiresOn?: string | null;
    registrationExpiresOn?: string | null;
    notes?: string | null;
};

export type MaintenanceWrite = {
    unitId: string;
    serviceDate?: string;
    category: MaintenanceLogRecord['category'];
    title: string;
    vendorName?: string | null;
    odometerAtService?: number | null;
    costCents?: number;
    status?: MaintenanceLogRecord['status'];
    invoiceStoragePath?: string | null;
    invoiceFileName?: string | null;
    invoiceMimeType?: string | null;
    notes?: string | null;
};

export type PmScheduleWrite = {
    unitId: string;
    serviceName: string;
    intervalMiles?: number | null;
    intervalDays?: number | null;
    dueSoonMiles?: number;
    dueSoonDays?: number;
    lastPerformedOdometer?: number | null;
    lastPerformedOn?: string | null;
    nextDueOdometer?: number | null;
    nextDueOn?: string | null;
    isActive?: boolean;
};

export type DvirWrite = {
    unitId: string;
    driverUserId?: string | null;
    inspectionType: DvirRecord['inspectionType'];
    inspectedAt?: string;
    odometer?: number | null;
    status?: DvirRecord['status'];
    defects?: DvirRecord['defects'];
    notes?: string | null;
};

export type EquipmentApiStore = {
    listUnits(tenantId: string): Promise<EquipmentUnitRecord[]>;
    getUnit(tenantId: string, id: string): Promise<EquipmentUnitRecord | null>;
    createUnit(tenantId: string, input: UnitWrite, createdBy: string | null, now: Date): Promise<EquipmentUnitRecord>;
    updateUnit(tenantId: string, id: string, input: Partial<UnitWrite>, now: Date): Promise<EquipmentUnitRecord | null>;
    deleteUnit(tenantId: string, id: string): Promise<boolean>;
    listLogs(tenantId: string): Promise<MaintenanceLogRecord[]>;
    getLog(tenantId: string, id: string): Promise<MaintenanceLogRecord | null>;
    createLog(tenantId: string, input: MaintenanceWrite, createdBy: string | null, now: Date): Promise<MaintenanceLogRecord>;
    updateLog(tenantId: string, id: string, input: Partial<MaintenanceWrite>, now: Date): Promise<MaintenanceLogRecord | null>;
    uploadInvoice(
        tenantId: string,
        id: string,
        file: { fileName: string; mimeType: string; bytes: Uint8Array },
        now: Date,
    ): Promise<MaintenanceLogRecord | null>;
    listSchedules(tenantId: string): Promise<PmScheduleRecord[]>;
    getSchedule(tenantId: string, id: string): Promise<PmScheduleRecord | null>;
    createSchedule(tenantId: string, input: PmScheduleWrite, now: Date): Promise<PmScheduleRecord>;
    updateSchedule(tenantId: string, id: string, input: Partial<PmScheduleWrite>, now: Date): Promise<PmScheduleRecord | null>;
    listDvirs(tenantId: string): Promise<DvirRecord[]>;
    getDvir(tenantId: string, id: string): Promise<DvirRecord | null>;
    createDvir(tenantId: string, input: DvirWrite, now: Date): Promise<DvirRecord>;
    updateDvir(tenantId: string, id: string, patch: Partial<DvirRecord>, now: Date): Promise<DvirRecord | null>;
};
