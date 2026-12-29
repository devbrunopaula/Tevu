export const UNIT_TYPES = ['tractor', 'trailer_dry_van', 'trailer_reefer', 'trailer_flatbed', 'trailer_step_deck', 'other'] as const;
export type UnitType = (typeof UNIT_TYPES)[number];

export const UNIT_STATUSES = ['active', 'pm_due_soon', 'in_shop', 'out_of_service', 'inactive'] as const;
export type UnitStatus = (typeof UNIT_STATUSES)[number];

export const MAINTENANCE_CATEGORIES = ['preventive_maintenance', 'repair', 'tires', 'brakes', 'electrical', 'engine', 'dot_inspection', 'reefer', 'other'] as const;
export type MaintenanceCategory = (typeof MAINTENANCE_CATEGORIES)[number];

export const MAINTENANCE_STATUSES = ['open', 'in_shop', 'completed'] as const;
export type MaintenanceStatus = (typeof MAINTENANCE_STATUSES)[number];

export const DVIR_TYPES = ['pre_trip', 'post_trip', 'spot'] as const;
export type DvirType = (typeof DVIR_TYPES)[number];

export const DVIR_STATUSES = ['pass', 'defects_found', 'resolved'] as const;
export type DvirStatus = (typeof DVIR_STATUSES)[number];

export const PM_READINESS = ['on_track', 'due_soon', 'overdue'] as const;
export type PmReadiness = (typeof PM_READINESS)[number];

export const DVIR_CHECKLIST = [
    { id: 'brakes', label: 'Brakes' },
    { id: 'tires_wheels', label: 'Tires & Wheels' },
    { id: 'lights_reflectors', label: 'Lights & Reflectors' },
    { id: 'steering', label: 'Steering' },
    { id: 'coupling_fifth_wheel', label: 'Coupling / Fifth Wheel' },
    { id: 'engine_fluids', label: 'Engine / Fluids' },
    { id: 'mirrors_windshield', label: 'Mirrors & Windshield' },
    { id: 'emergency_equipment', label: 'Emergency Equipment' },
] as const;

export type DvirChecklistId = (typeof DVIR_CHECKLIST)[number]['id'];

export type DvirDefect = {
    id: string;
    label: string;
    checked: boolean;
    notes?: string | null;
};

export type EquipmentUnitRecord = {
    id: string;
    tenantId: string;
    unitNumber: string;
    unitType: UnitType;
    make: string | null;
    model: string | null;
    modelYear: number | null;
    vin: string | null;
    licensePlate: string | null;
    plateState: string | null;
    currentOdometer: number;
    status: UnitStatus;
    assignedDriverId: string | null;
    dotInspectionExpiresOn: string | null;
    registrationExpiresOn: string | null;
    notes: string | null;
    source: string;
    externalId: string | null;
    isDemo: boolean;
    createdBy: string | null;
    createdAt: string;
    updatedAt: string;
};

export type MaintenanceLogRecord = {
    id: string;
    tenantId: string;
    unitId: string;
    serviceDate: string;
    category: MaintenanceCategory;
    title: string;
    vendorName: string | null;
    odometerAtService: number | null;
    costCents: number;
    status: MaintenanceStatus;
    invoiceStoragePath: string | null;
    invoiceFileName: string | null;
    invoiceMimeType: string | null;
    notes: string | null;
    isDemo: boolean;
    createdBy: string | null;
    createdAt: string;
    updatedAt: string;
};

export type PmScheduleRecord = {
    id: string;
    tenantId: string;
    unitId: string;
    serviceName: string;
    intervalMiles: number | null;
    intervalDays: number | null;
    dueSoonMiles: number;
    dueSoonDays: number;
    lastPerformedOdometer: number | null;
    lastPerformedOn: string | null;
    nextDueOdometer: number | null;
    nextDueOn: string | null;
    isActive: boolean;
    isDemo: boolean;
    createdAt: string;
    updatedAt: string;
};

export type DvirRecord = {
    id: string;
    tenantId: string;
    unitId: string;
    driverUserId: string | null;
    inspectionType: DvirType;
    inspectedAt: string;
    odometer: number | null;
    status: DvirStatus;
    defects: DvirDefect[];
    notes: string | null;
    source: string;
    externalId: string | null;
    resolvedAt: string | null;
    resolvedBy: string | null;
    isDemo: boolean;
    createdAt: string;
    updatedAt: string;
};

export const UNIT_TYPE_LABELS: Record<UnitType, string> = {
    tractor: 'Tractor',
    trailer_dry_van: 'Dry Van',
    trailer_reefer: 'Reefer',
    trailer_flatbed: 'Flatbed',
    trailer_step_deck: 'Step Deck',
    other: 'Other',
};

export const UNIT_STATUS_LABELS: Record<UnitStatus, string> = {
    active: 'Active',
    pm_due_soon: 'PM Due Soon',
    in_shop: 'In Shop',
    out_of_service: 'Out of Service',
    inactive: 'Inactive',
};

export const MAINTENANCE_CATEGORY_LABELS: Record<MaintenanceCategory, string> = {
    preventive_maintenance: 'Preventive Maintenance',
    repair: 'Repair',
    tires: 'Tires',
    brakes: 'Brakes',
    electrical: 'Electrical',
    engine: 'Engine',
    dot_inspection: 'DOT Inspection',
    reefer: 'Reefer',
    other: 'Other',
};

export const MAINTENANCE_STATUS_LABELS: Record<MaintenanceStatus, string> = {
    open: 'Open',
    in_shop: 'In Shop',
    completed: 'Completed',
};

export const DVIR_TYPE_LABELS: Record<DvirType, string> = {
    pre_trip: 'Pre-Trip',
    post_trip: 'Post-Trip',
    spot: 'Spot',
};

export const DVIR_STATUS_LABELS: Record<DvirStatus, string> = {
    pass: 'Pass',
    defects_found: 'Defects Found',
    resolved: 'Resolved',
};

export const PM_READINESS_LABELS: Record<PmReadiness, string> = {
    on_track: 'On Track',
    due_soon: 'PM Due Soon',
    overdue: 'Overdue',
};

export function isTractor(unitType: UnitType): boolean {
    return unitType === 'tractor';
}

export function isTrailer(unitType: UnitType): boolean {
    return unitType !== 'tractor' && unitType !== 'other';
}

export function makeModelYear(unit: Pick<EquipmentUnitRecord, 'make' | 'model' | 'modelYear'>): string {
    const parts = [unit.modelYear ? String(unit.modelYear) : null, unit.make, unit.model].filter(Boolean);
    return parts.length > 0 ? parts.join(' ') : '—';
}
