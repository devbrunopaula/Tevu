export type FuelType = 'diesel' | 'def' | 'gasoline';

export type FuelPurchaseRecord = {
    id: string;
    purchasedAt: Date;
    gallons: number;
    totalCents: number;
    fuelType: FuelType;
};

export type FuelSnapshotPeriod = 'week' | 'month' | 'last_month' | '30_days' | 'ytd';

export const FUEL_SNAPSHOT_PERIOD_OPTIONS: { value: FuelSnapshotPeriod; label: string }[] = [
    { value: 'week', label: 'This week' },
    { value: 'month', label: 'This month' },
    { value: 'last_month', label: 'Last month' },
    { value: '30_days', label: 'Last 30 days' },
    { value: 'ytd', label: 'This year' },
];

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
    fuelSpendCents: number;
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