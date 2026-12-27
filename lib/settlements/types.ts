export const DRIVER_TYPES = ['owner_operator', 'company_driver', 'team'] as const;
export type DriverType = (typeof DRIVER_TYPES)[number];

export const DRIVER_TYPE_LABELS: Record<DriverType, string> = {
    owner_operator: 'Owner-Operator',
    company_driver: 'Company Driver',
    team: 'Team',
};

export const PAY_PLAN_TYPES = ['percent_of_gross', 'per_mile', 'flat_per_load'] as const;
export type PayPlanType = (typeof PAY_PLAN_TYPES)[number];

export const PAY_PLAN_TYPE_LABELS: Record<PayPlanType, string> = {
    percent_of_gross: '% of Gross',
    per_mile: 'Per Mile',
    flat_per_load: 'Flat Rate per Load',
};

export const SETTLEMENT_STATUSES = ['draft', 'approved', 'paid'] as const;
export type SettlementStatus = (typeof SETTLEMENT_STATUSES)[number];

export const SETTLEMENT_STATUS_LABELS: Record<SettlementStatus, string> = {
    draft: 'Draft',
    approved: 'Approved',
    paid: 'Paid',
};

export const DEDUCTION_CATEGORIES = ['insurance', 'truck_lease', 'trailer_rent', 'eld_compliance', 'maintenance_escrow', 'advances', 'other'] as const;
export type DeductionCategory = (typeof DEDUCTION_CATEGORIES)[number];

export const DEDUCTION_CATEGORY_LABELS: Record<DeductionCategory, string> = {
    insurance: 'Insurance',
    truck_lease: 'Truck Lease',
    trailer_rent: 'Trailer Rent',
    eld_compliance: 'ELD/Compliance',
    maintenance_escrow: 'Maintenance Escrow',
    advances: 'Advances',
    other: 'Other',
};

export const DEDUCTION_FREQUENCIES = ['per_settlement', 'weekly', 'monthly', 'one_time'] as const;
export type DeductionFrequency = (typeof DEDUCTION_FREQUENCIES)[number];

export const DEDUCTION_FREQUENCY_LABELS: Record<DeductionFrequency, string> = {
    per_settlement: 'Per Settlement',
    weekly: 'Weekly',
    monthly: 'Monthly',
    one_time: 'One-Time',
};

export const SETTLEMENT_ITEM_KINDS = ['load', 'addition', 'fuel', 'recurring', 'escrow', 'one_time_deduction'] as const;
export type SettlementItemKind = (typeof SETTLEMENT_ITEM_KINDS)[number];

export const ADDITION_KINDS = ['detention', 'layover', 'bonus', 'reimbursement'] as const;
export type AdditionKind = (typeof ADDITION_KINDS)[number];

export const ONE_TIME_DEDUCTION_KINDS = ['advance', 'repair', 'escrow'] as const;
export type OneTimeDeductionKind = (typeof ONE_TIME_DEDUCTION_KINDS)[number];

export const VIEW_MODES = ['driver', 'truck'] as const;
export type SettlementViewMode = (typeof VIEW_MODES)[number];

export type PayPlanRecord = {
    id: string;
    tenantId: string;
    name: string;
    planType: PayPlanType;
    driverType: DriverType;
    percentOfGross: number | null;
    percentOfFsc: number | null;
    percentOfAccessorials: number | null;
    loadedCentsPerMile: number | null;
    emptyCentsPerMile: number | null;
    flatCentsPerLoad: number | null;
    isDefault: boolean;
    isActive: boolean;
    assignedDriverUserIds: string[];
    createdAt: string;
    updatedAt: string;
};

export type DeductionRuleRecord = {
    id: string;
    tenantId: string;
    name: string;
    category: DeductionCategory;
    frequency: DeductionFrequency;
    amountCents: number;
    driverUserId: string | null;
    driverName: string | null;
    truckLabel: string | null;
    isActive: boolean;
    isEscrow: boolean;
    escrowBalanceCents: number;
    escrowHistory: EscrowHistoryEntry[];
    createdAt: string;
    updatedAt: string;
};

export type EscrowHistoryEntry = {
    at: string;
    kind: 'withhold' | 'release';
    amountCents: number;
    settlementId: string | null;
    note: string | null;
};

export type SettlementItemRecord = {
    id: string;
    tenantId: string;
    settlementId: string;
    kind: SettlementItemKind;
    loadId: string | null;
    fuelPurchaseId: string | null;
    deductionRuleId: string | null;
    description: string;
    amountCents: number;
    included: boolean;
    sortOrder: number;
};

export type SettlementRecord = {
    id: string;
    tenantId: string;
    statementNumber: string;
    driverUserId: string | null;
    driverName: string;
    truckLabel: string | null;
    driverType: DriverType;
    payPlanId: string | null;
    periodStart: string;
    periodEnd: string;
    status: SettlementStatus;
    loadsCount: number;
    grossPayCents: number;
    additionsCents: number;
    fuelDeductionsCents: number;
    recurringEscrowCents: number;
    deductionsCents: number;
    netPayCents: number;
    paymentMethod: string | null;
    paymentReference: string | null;
    approvedAt: string | null;
    paidAt: string | null;
    createdAt: string;
    updatedAt: string;
    items: SettlementItemRecord[];
};

export type SettlementDriverOption = {
    userId: string;
    name: string;
    role: string;
    driverType: DriverType;
    truckLabel: string | null;
    payPlanId: string | null;
};

export type EligibleLoad = {
    id: string;
    loadNumber: string | null;
    driverName: string | null;
    truckNumber: string | null;
    deliveryDate: string | null;
    deliveredAt: string | null;
    loadedMiles: number | null;
    deadheadMiles: number | null;
    linehaulCents: number | null;
    fscCents: number | null;
    accessorialsCents: number | null;
    status: string;
};

export type EligibleFuelStop = {
    id: string;
    purchasedAt: string;
    gallons: number;
    totalCents: number;
    pricePerGallon: number | null;
    vendor: string | null;
    paymentMethod: string | null;
    vehicleExternalId: string | null;
    deductedSettlementId: string | null;
    deductedStatementNumber: string | null;
};

export type SettlementBreakdown = {
    grossPayCents: number;
    additionsCents: number;
    fuelDeductionsCents: number;
    recurringEscrowCents: number;
    deductionsCents: number;
    netPayCents: number;
    loadsCount: number;
};

export type YearEndDriverRow = {
    driverUserId: string | null;
    driverName: string;
    driverType: DriverType;
    grossPaidCents: number;
    deductionsCents: number;
    netPaidCents: number;
    statementCount: number;
    necEligible: boolean;
};
