export const REPORT_TABS = ['overview', 'revenue', 'settlements', 'profitability', 'fuel', 'metrics'] as const;
export type ReportTab = (typeof REPORT_TABS)[number];

export const REPORT_TAB_LABELS: Record<ReportTab, string> = {
    overview: 'Overview',
    revenue: 'Revenue & Lanes',
    settlements: 'Settlements',
    profitability: 'Profitability',
    fuel: 'Fuel & IFTA',
    metrics: 'Key Metrics',
};

export const REPORT_SHEETS = ['weekly', 'annual', 'loads', 'expenses'] as const;
export type ReportSheet = (typeof REPORT_SHEETS)[number];

export const REPORT_SHEET_LABELS: Record<ReportSheet, string> = {
    weekly: 'Weekly Settlements',
    annual: 'Annual Settlements',
    loads: 'Loads Detail',
    expenses: 'Expenses',
};

export const REPORT_PERIODS = ['week', 'month', 'quarter', 'year', 'custom'] as const;
export type ReportPeriod = (typeof REPORT_PERIODS)[number];

export const REPORT_PERIOD_LABELS: Record<ReportPeriod, string> = {
    week: 'Week',
    month: 'Month',
    quarter: 'Quarter',
    year: 'Year',
    custom: 'Custom',
};

export const TOP_METRICS = ['revenue', 'loads', 'miles', 'rpm'] as const;
export type TopMetric = (typeof TOP_METRICS)[number];

export const TOP_LIMITS = [5, 10, 'all'] as const;
export type TopLimit = (typeof TOP_LIMITS)[number];

export const DEFAULT_SHEET_FOR_TAB: Record<ReportTab, ReportSheet> = {
    overview: 'weekly',
    revenue: 'loads',
    settlements: 'annual',
    profitability: 'loads',
    fuel: 'expenses',
    metrics: 'loads',
};

export type ReportFilters = {
    tab: ReportTab;
    sheet: ReportSheet;
    period: ReportPeriod;
    year: number;
    truck: string;
    driver: string;
    from: string | null;
    to: string | null;
    week: string | null;
    metric: TopMetric;
    top: TopLimit;
    customer: string;
    lane: string;
};

export type DateRange = {
    startIso: string;
    endIso: string;
    label: string;
};

export type KpiDelta = {
    current: number;
    previous: number;
    deltaPercent: number | null;
    direction: 'up' | 'down' | 'flat';
};

export type ReportKpis = {
    grossRevenue: KpiDelta;
    settledAmount: KpiDelta;
    loads: KpiDelta;
    billedMiles: KpiDelta;
    netProfit: KpiDelta;
    deliveredCount: number;
    inRouteCount: number;
};

export type MonthPoint = {
    month: number;
    label: string;
    currentCents: number | null;
    previousCents: number | null;
    partial: boolean;
};

export type ExpenseSlice = {
    id: string;
    label: string;
    cents: number;
    percent: number;
};

export type WaterfallStep = {
    id: string;
    label: string;
    cents: number;
    kind: 'gross' | 'add' | 'deduct' | 'total';
};

export type SettlementEquation = {
    grossCents: number;
    refundsCents: number;
    deductionsCents: number;
    settledCents: number;
};

export type TopRow = {
    id: string;
    label: string;
    revenueCents: number;
    loads: number;
    miles: number;
    rpm: number | null;
    value: number;
};

export type WeeklyFreightRow = {
    id: string;
    freightBill: string;
    loadNumber: string;
    pickupDate: string;
    origin: string;
    destination: string;
    miles: number;
    linehaulCents: number;
    fscCents: number;
    grossCents: number;
    truck: string;
    status: string;
};

export type DeductionRow = {
    id: string;
    deduction: string;
    category: string;
    date: string;
    reference: string;
    amountCents: number;
};

export type AnnualWeekRow = {
    id: string;
    weekEnding: string;
    freightBills: number;
    revenueCents: number;
    settledCents: number;
};

export type AnnualBillRow = {
    id: string;
    freightBill: string;
    date: string;
    lane: string;
    truck: string;
    grossCents: number;
};

export type LoadsDetailRow = {
    id: string;
    loadNumber: string;
    date: string;
    customer: string;
    origin: string;
    destination: string;
    miles: number;
    revenueCents: number;
    rpm: number | null;
    truck: string;
    status: string;
};

export type ExpenseRow = {
    id: string;
    date: string;
    category: string;
    description: string;
    truck: string;
    amountCents: number;
};

export type ProfitabilityRow = {
    id: string;
    truckLabel: string;
    loadCount: number;
    miles: number;
    revenueCents: number;
    rpm: number | null;
    cpm: number | null;
    netEarningsCents: number;
    profitPerLoadCents: number | null;
    profitPerDayCents: number | null;
};

export type FuelMetrics = {
    gallons: number;
    fuelCents: number;
    avgPrice: number | null;
    iftaMiles: number;
    mpg: number | null;
};

export type KeyMetrics = {
    rpm: number | null;
    cpm: number | null;
    deadheadPercent: number;
    loadedPercent: number;
    avgRevenuePerLoadCents: number | null;
    profitMarginPercent: number | null;
};

export type ReportSnapshot = {
    filters: ReportFilters;
    range: DateRange;
    previousRange: DateRange;
    companyName: string;
    trucks: string[];
    drivers: string[];
    customers: string[];
    lanes: string[];
    kpis: ReportKpis;
    revenueByMonth: MonthPoint[];
    partialMonthLabel: string | null;
    expenses: ExpenseSlice[];
    expenseTotalCents: number;
    waterfall: WaterfallStep[];
    settledByMonth: MonthPoint[];
    settlementKpis: {
        gross: KpiDelta;
        refundsCents: number;
        deductions: KpiDelta;
        settled: KpiDelta;
        statementCount: number;
    };
    revenueKpis: {
        topCustomerShare: number;
        topCustomerName: string;
        topCustomerRevenueCents: number;
        topLane: string;
        topLaneRpm: number | null;
        topLaneDelta: number | null;
        avgRevenuePerLoadCents: number;
        avgRevenueDelta: number | null;
        loadCount: number;
        activeCustomers: number;
        newCustomers: number;
    };
    topCustomers: TopRow[];
    topAgencies: TopRow[];
    topLanes: TopRow[];
    topShippers: TopRow[];
    weekly: {
        weekStartIso: string;
        weekEndIso: string;
        weekLabel: string;
        equation: SettlementEquation;
        freight: WeeklyFreightRow[];
        deductions: DeductionRow[];
    };
    annual: {
        equation: SettlementEquation;
        weeks: AnnualWeekRow[];
        bills: AnnualBillRow[];
        deductions: DeductionRow[];
    };
    loadsDetail: LoadsDetailRow[];
    expensesSheet: ExpenseRow[];
    profitability: ProfitabilityRow[];
    fuel: FuelMetrics;
    metrics: KeyMetrics;
    hasData: boolean;
    emptyMessage: string | null;
};

export type ReportSourceLoad = {
    id: string;
    tenantId: string;
    loadNumber: string | null;
    status: string;
    agentCode: string | null;
    driverName: string | null;
    originCity: string | null;
    originState: string | null;
    destinationCity: string | null;
    destinationState: string | null;
    pickupDate: string | null;
    deliveryDate: string | null;
    loadedMiles: number | null;
    deadheadMiles: number | null;
    linehaulCents: number | null;
    fscCents: number | null;
    accessorialsCents: number | null;
    bcoGrossCents: number | null;
    rpm: number | null;
    brokerOrAgent: string | null;
    truckNumber: string | null;
    trailerNumber: string | null;
    referenceNumber: string | null;
    customerName: string | null;
    shipperName: string | null;
};

export type ReportSourceSettlement = {
    id: string;
    tenantId: string;
    driverUserId: string | null;
    driverName: string;
    truckLabel: string | null;
    periodStart: string;
    periodEnd: string;
    status: string;
    grossPayCents: number;
    additionsCents: number;
    deductionsCents: number;
    netPayCents: number;
    items: Array<{
        id: string;
        kind: string;
        description: string;
        amountCents: number;
        included: boolean;
    }>;
};

export type ReportSourceFuel = {
    id: string;
    tenantId: string;
    purchasedAt: string;
    gallons: number;
    totalCents: number;
    fuelType: string;
    vehicleExternalId: string | null;
};

export type ReportSourceMaintenance = {
    id: string;
    tenantId: string;
    serviceDate: string;
    category: string;
    title: string;
    costCents: number;
    unitLabel: string | null;
};

export type ReportSourceBundle = {
    tenantId: string;
    companyName: string;
    loads: ReportSourceLoad[];
    settlements: ReportSourceSettlement[];
    fuel: ReportSourceFuel[];
    maintenance: ReportSourceMaintenance[];
    costPerMile: number;
    driverPayPerMile: number;
    truckCostPerMile: number;
};
