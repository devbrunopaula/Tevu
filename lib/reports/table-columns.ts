import type { ColumnWidthDef } from '@/lib/table/column-width-persistence';

export const REPORTS_WEEKLY_TABLE_ID = 'reports-weekly';
export const REPORTS_WEEKLY_DEDUCTIONS_TABLE_ID = 'reports-weekly-deductions';
export const REPORTS_ANNUAL_WEEKS_TABLE_ID = 'reports-annual-weeks';
export const REPORTS_ANNUAL_BILLS_TABLE_ID = 'reports-annual-bills';
export const REPORTS_LOADS_TABLE_ID = 'reports-loads';
export const REPORTS_EXPENSES_TABLE_ID = 'reports-expenses';
export const REPORTS_PROFIT_TABLE_ID = 'reports-profitability';

export const WEEKLY_COLUMNS = ['freightBill', 'loadNumber', 'pickupDate', 'origin', 'destination', 'miles', 'linehaul', 'fsc', 'gross', 'truck'] as const;
export type WeeklyColumnId = (typeof WEEKLY_COLUMNS)[number];
export const WEEKLY_COLUMN_LABELS: Record<WeeklyColumnId, string> = {
    freightBill: 'Freight bill',
    loadNumber: 'Load #',
    pickupDate: 'Pickup date',
    origin: 'Origin',
    destination: 'Destination',
    miles: 'Miles',
    linehaul: 'Linehaul',
    fsc: 'FSC',
    gross: 'Gross',
    truck: 'Truck',
};

export const DEDUCTION_COLUMNS = ['deduction', 'category', 'date', 'reference', 'amount'] as const;
export type DeductionColumnId = (typeof DEDUCTION_COLUMNS)[number];
export const DEDUCTION_COLUMN_LABELS: Record<DeductionColumnId, string> = {
    deduction: 'Deduction',
    category: 'Category',
    date: 'Date',
    reference: 'Reference',
    amount: 'Amount',
};

export const ANNUAL_WEEK_COLUMNS = ['weekEnding', 'freightBills', 'revenue', 'settled'] as const;
export type AnnualWeekColumnId = (typeof ANNUAL_WEEK_COLUMNS)[number];
export const ANNUAL_WEEK_COLUMN_LABELS: Record<AnnualWeekColumnId, string> = {
    weekEnding: 'Settlement week',
    freightBills: 'Freight bills',
    revenue: 'Revenue',
    settled: 'Settled',
};

export const ANNUAL_BILL_COLUMNS = ['freightBill', 'date', 'lane', 'truck', 'gross'] as const;
export type AnnualBillColumnId = (typeof ANNUAL_BILL_COLUMNS)[number];
export const ANNUAL_BILL_COLUMN_LABELS: Record<AnnualBillColumnId, string> = {
    freightBill: 'Freight bill',
    date: 'Date',
    lane: 'Origin → Destination',
    truck: 'Truck',
    gross: 'Gross',
};

export const LOADS_DETAIL_COLUMNS = ['loadNumber', 'date', 'customer', 'origin', 'destination', 'miles', 'revenue', 'rpm', 'truck', 'status'] as const;
export type LoadsDetailColumnId = (typeof LOADS_DETAIL_COLUMNS)[number];
export const LOADS_DETAIL_COLUMN_LABELS: Record<LoadsDetailColumnId, string> = {
    loadNumber: 'Load #',
    date: 'Date',
    customer: 'Customer',
    origin: 'Origin',
    destination: 'Destination',
    miles: 'Miles',
    revenue: 'Revenue',
    rpm: 'RPM',
    truck: 'Truck',
    status: 'Status',
};

export const EXPENSE_COLUMNS = ['date', 'category', 'description', 'truck', 'amount'] as const;
export type ExpenseColumnId = (typeof EXPENSE_COLUMNS)[number];
export const EXPENSE_COLUMN_LABELS: Record<ExpenseColumnId, string> = {
    date: 'Date',
    category: 'Category',
    description: 'Description',
    truck: 'Truck',
    amount: 'Amount',
};

export const PROFIT_COLUMNS = ['truck', 'loads', 'miles', 'gross', 'rpm', 'cpm', 'netEarnings', 'profitPerLoad', 'profitPerDay'] as const;
export type ProfitColumnId = (typeof PROFIT_COLUMNS)[number];
export const PROFIT_COLUMN_LABELS: Record<ProfitColumnId, string> = {
    truck: 'Truck',
    loads: 'Loads',
    miles: 'Miles',
    gross: 'Gross',
    rpm: 'RPM',
    cpm: 'CPM',
    netEarnings: 'Net Earnings',
    profitPerLoad: 'Profit / load',
    profitPerDay: 'Profit / day',
};

export function columnDefs(ids: readonly string[], defaults: Record<string, number>): ColumnWidthDef[] {
    return ids.map((id) => ({
        id,
        defaultWidth: defaults[id] ?? 112,
        minWidth: id === 'lane' || id === 'origin' || id === 'destination' ? 168 : id === 'truck' || id === 'freightBill' ? 88 : 64,
        maxWidth: 320,
    }));
}

export const WEEKLY_WIDTHS: Record<WeeklyColumnId, number> = {
    freightBill: 112,
    loadNumber: 88,
    pickupDate: 104,
    origin: 128,
    destination: 128,
    miles: 72,
    linehaul: 96,
    fsc: 88,
    gross: 96,
    truck: 88,
};

export const DEDUCTION_WIDTHS: Record<DeductionColumnId, number> = {
    deduction: 220,
    category: 120,
    date: 112,
    reference: 140,
    amount: 112,
};

export const ANNUAL_WEEK_WIDTHS: Record<AnnualWeekColumnId, number> = {
    weekEnding: 140,
    freightBills: 112,
    revenue: 112,
    settled: 112,
};

export const ANNUAL_BILL_WIDTHS: Record<AnnualBillColumnId, number> = {
    freightBill: 96,
    date: 72,
    lane: 216,
    truck: 76,
    gross: 112,
};

export const LOADS_DETAIL_WIDTHS: Record<LoadsDetailColumnId, number> = {
    loadNumber: 88,
    date: 88,
    customer: 160,
    origin: 128,
    destination: 128,
    miles: 72,
    revenue: 104,
    rpm: 72,
    truck: 88,
    status: 96,
};

export const EXPENSE_WIDTHS: Record<ExpenseColumnId, number> = {
    date: 104,
    category: 120,
    description: 220,
    truck: 88,
    amount: 104,
};

export const PROFIT_WIDTHS: Record<ProfitColumnId, number> = {
    truck: 112,
    loads: 72,
    miles: 88,
    gross: 112,
    rpm: 80,
    cpm: 80,
    netEarnings: 120,
    profitPerLoad: 112,
    profitPerDay: 112,
};

export const NOWRAP_COLUMNS = new Set(['origin', 'destination', 'lane', 'pickupDate', 'date', 'weekEnding', 'truck', 'freightBill', 'loadNumber']);
