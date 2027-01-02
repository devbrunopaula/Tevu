export type FuelType = 'diesel' | 'def' | 'gasoline';

/** Optional receipt / station fields on `public.fuel_purchases` (see receipt-fields migration). */
export type FuelPurchaseReceiptMetadata = {
    vehicleExternalId?: string | null;
    receiptNumber?: string | null;
    invoiceNumber?: string | null;
    authCode?: string | null;
    pumpPricePerGallon?: number | null;
    carrierDiscountPricePerGallon?: number | null;
    discountCents?: number | null;
    paymentMethod?: string | null;
    stationCity?: string | null;
    stationAddress?: string | null;
    receiptStoragePath?: string | null;
    odometer?: number | null;
};

export type FuelPurchaseRecord = {
    id: string;
    purchasedAt: Date;
    gallons: number;
    totalCents: number;
    fuelType: FuelType;
} & FuelPurchaseReceiptMetadata;

/** JSON-safe fuel row for server → client Reports (Date becomes an ISO string). */
export type SerializedFuelPurchase = Omit<FuelPurchaseRecord, 'purchasedAt'> & { purchasedAt: string };

export function hydrateFuelPurchases(rows: readonly SerializedFuelPurchase[]): FuelPurchaseRecord[] {
    return rows.map((row) => ({
        ...row,
        purchasedAt: new Date(row.purchasedAt),
    }));
}

export function serializeFuelPurchases(rows: readonly FuelPurchaseRecord[]): SerializedFuelPurchase[] {
    return rows.map((row) => ({
        ...row,
        purchasedAt: row.purchasedAt.toISOString(),
    }));
}

export type FuelSnapshotPeriod = 'week' | 'month' | 'last_month' | '30_days' | 'ytd' | 'last_year' | 'last_12_months';

export const FUEL_SNAPSHOT_PERIOD_OPTIONS: { value: FuelSnapshotPeriod; label: string }[] = [
    { value: 'week', label: 'This week' },
    { value: 'month', label: 'This month' },
    { value: 'last_month', label: 'Last month' },
    { value: '30_days', label: 'Last 30 days' },
    { value: 'ytd', label: 'This year' },
    { value: 'last_year', label: 'Last year' },
    { value: 'last_12_months', label: 'Last 12 months' },
];

/** Fuel & MPG snapshot on the dashboard tracks diesel gallons/MPG only (DEF excluded from gallons). */
export const FUEL_MPG_SNAPSHOT_TITLE = 'Fuel & MPG (diesel)';

export type NationalDieselWeek = {
    periodEnd: string;
    dollarsPerGallon: number;
};

export type NationalDieselBenchmark = {
    source: 'database' | 'reference';
    weeks: NationalDieselWeek[];
};

export type FuelSnapshotSlice = {
    gallons: number;
    avgPricePerGallon: number | null;
    mpg: number | null;
    /** Diesel purchase spend only (DEF excluded — see dieselAndDefSpendCents on KPI card). */
    fuelSpendCents: number;
    defSpendCents: number;
    emptyNote: string | null;
    grossRevenueCents: number;
    fuelCostSharePct: number;
    nationalAvgPerGallon: number;
    vsNationalCents: number | null;
    nationalPeriodDeltaCents: number;
    nationalTrend: 'up' | 'down' | 'flat';
    sparklineNational: number[];
    sparklineCompany: Array<number | null>;
};

export type FuelMpgSnapshot = {
    byPeriod: Record<FuelSnapshotPeriod, FuelSnapshotSlice>;
};