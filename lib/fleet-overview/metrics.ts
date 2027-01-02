import { DEFAULT_WEEK_DEFINITION, jsDayForWeekStart, type WeekDefinition } from '@/lib/account/week-definition';
import { buildEmptyPeriodNote } from '@/lib/fleet-overview/empty-period';
import type { FuelMpgSnapshot, FuelPurchaseRecord } from '@/lib/fuel/types';
import { sumDieselAndDefSpendCents, sumDefSpendCents, sumDieselSpendCents } from '@/lib/fuel/calculations';
import { filterPurchasesInBounds } from '@/lib/fuel/periods';
import { buildComplianceMaintenanceSummary, type FleetComplianceMaintenanceRow } from '@/lib/fleet-overview/compliance-maintenance';
import { buildPendingSettlementSummary, type FleetPendingSettlementSummary } from '@/lib/fleet-overview/pending-settlement';
import { emptyFuelMpgSnapshot } from '@/lib/fuel/snapshot';
import { referenceSnapshotBenchmark } from '@/lib/fuel/national-diesel-snapshot';
import {
    DEFAULT_TENANT_TIMEZONE,
    fleetDashboardPeriodBounds,
    fleetExpenseRangeBounds,
    endOfZonedDayUtc,
    priorFleetDashboardPeriodBounds,
    tenantWorkWeekBounds,
    zonedDayStartUtc,
    zonedWeekday,
    type FleetDashboardPeriod,
    type FleetExpenseRange,
    zonedYmd,
} from '@/lib/time/tenant-timezone';
import {
    compareNumericPeriods,
    dispatchKpis,
    isLoadStatus,
    loadAnchorInstant,
    loadsInPeriod,
    periodInstantRange,
    priorKpiPeriodBounds,
    rpmSparklineSeries,
    type DispatchLoad,
    type KpiPeriod,
    type LoadStatus,
    type PeriodMetricComparison,
} from '@/lib/loads/dispatch';

export const FLEET_KPI_PERIODS = ['month', 'ytd', 'last_year', 'last_12_months'] as const;
export type FleetKpiPeriod = FleetDashboardPeriod;

export const FLEET_KPI_PERIOD_LABELS: Record<FleetKpiPeriod, string> = {
    month: 'This month',
    ytd: 'Year to date',
    last_year: 'Last year',
    last_12_months: 'Last 12 months',
};

export const FLEET_KPI_DEFAULT_PERIOD: Record<'trucks' | 'loads' | 'delivered', FleetKpiPeriod> = {
    trucks: 'ytd',
    loads: 'ytd',
    delivered: 'ytd',
};

/** Dashboard fuel-cost KPI title (diesel + DEF purchases, not carrier share). */
export const FUEL_COST_KPI_LABEL = 'Fuel cost (diesel + DEF)';

export const AGENCY_RETENTION_LABEL = 'Agency & retention';

/** Revenue card: load gross minus fuel and operating expenses in the selected range. */
export const REVENUE_OPERATING_MARGIN_LABEL = 'Gross − expenses';

/** Profitability card: BCO (carrier) net from delivered loads in the current calendar month. */
export const BCO_NET_PROFIT_MONTH_LABEL = 'BCO net profit (this month)';

export type FleetProfitPeriod = 'month' | 'week';

export type FleetComplianceAlert = {
    id: string;
    kind: 'dot_inspection' | 'dot_medical';
    title: string;
    subjectLabel: string;
    dueLabel: string;
    expiresInDays: number;
    tone: 'danger' | 'warning';
    avatarUrl?: string | null;
};

export type FleetDocumentRow = {
    id: string;
    fileName: string;
    subtitle: string;
    amountCents: number | null;
    href: string | null;
};

export type FleetLatestLoadRow = {
    id: string;
    loadNumber: string;
    route: string;
    status: LoadStatus;
    agent: string;
    deliveryLabel: string;
    loadedMiles: number | null;
    grossCents: number | null;
    rpm: number | null;
    truckLabel: string;
    driverName: string;
    driverUserId: string | null;
    driverAvatarUrl: string | null;
};

export type FleetWeeklyProfitDay = {
    key: string;
    label: string;
    revenueCents: number;
    /** Diesel + DEF spend for the day (cents). */
    fuelAndCostCents: number;
};

export type FleetExpenseBreakdown = {
    fixedDollars: number;
    variableDollars: number;
    fuelDollars: number;
    totalDollars: number;
};

export type FleetRevenueChartSlice = {
    categories: string[];
    incomeDollars: number[];
    expenseDollars: number[];
    totalProfitCents: number;
};

export type FleetStateProfit = {
    code: string;
    avgRpm: number | null;
    loadCount: number;
};

export type FleetStateProfitTone = 'strong' | 'average' | 'weak' | 'empty';

export type FleetKpiWindow = {
    trucksInRoute: { active: number; fleetSize: number; comparison: PeriodMetricComparison; emptyNote: string | null };
    revenue1099: { totalGrossCents: number; sparkline: number[]; emptyNote: string | null };
    ratePerMile: { avgRpm: number | null; series: { label: string; value: number }[]; emptyNote: string | null };
    fuelCost: {
        totalCostCents: number;
        dieselCostCents: number;
        defCostCents: number;
        series: { label: string; value: number }[]; emptyNote: string | null
    };
    costPerMile: { avgCpm: number | null; series: { label: string; value: number }[]; emptyNote: string | null };
    totalLoads: { count: number; comparison: PeriodMetricComparison; sparkline: number[]; emptyNote: string | null };
    deliveredLoads: { count: number; comparison: PeriodMetricComparison; emptyNote: string | null };
};

export type FleetOverviewMetrics = {
    trucksInRoute: FleetKpiWindow['trucksInRoute'];
    totalLoads: FleetKpiWindow['totalLoads'];
    deliveredLoads: FleetKpiWindow['deliveredLoads'];
    /** Precomputed dashboard period windows (tenant timezone). */
    kpiByPeriod: Record<FleetKpiPeriod, FleetKpiWindow>;
    timeZone: string;
    profitability: {
        netProfitCents: number;
        totalGrossCents: number;
        fuelAndCostCents: number;
        netProfitEmptyNote: string | null;
        totalGrossEmptyNote: string | null;
        fuelAndCostEmptyNote: string | null;
        weeklyDays: FleetWeeklyProfitDay[];
        weeklyDaysByRange: {
            this_week: FleetWeeklyProfitDay[];
            last_week: FleetWeeklyProfitDay[];
        };
        last7DaysRevenue: { label: string; revenueCents: number }[];
        /** Same month last year, comparable MTD in tenant TZ; null when not meaningful. */
        bcoNetProfitYoyPct: number | null;
        bcoNetSparkline: {
            currentYearLabel: string;
            priorYearLabel: string;
            currentDollars: number[];
            priorDollars: number[];
        };
    };
    /** Month average RPM and fuel series for the Statistics card. */
    pulse: {
        avgRpm: number | null;
        rpmSparkline: number[];
        fuelCostCents: number | null;
        fuelSparkline: number[];
    };
    /** Route-state profitability for the mini map (origin + destination), scoped to dashboard period. */
    stateProfits: FleetStateProfit[];
    stateProfitsByPeriod: Record<FleetKpiPeriod, FleetStateProfit[]>;
    expenseByRange: Record<FleetExpenseRange, FleetExpenseBreakdown>;
    revenueByRange: Record<FleetExpenseRange, FleetRevenueChartSlice>;
    latestLoads: FleetLatestLoadRow[];
    complianceAlerts: FleetComplianceAlert[];
    recentDocuments: FleetDocumentRow[];
    liveTracking: { inRouteCount: number; hasLivePositions: boolean };
    fuelMpgSnapshot: FuelMpgSnapshot;
    pendingSettlement: FleetPendingSettlementSummary;
    complianceMaintenance: FleetComplianceMaintenanceRow[];
    costBreakdown?: {
        fixedMonthlyDollars: number;
        variableMonthlyDollars: number;
        fuelMonthlyDollars: number;
        totalMonthlyDollars: number;
    };
};

function startOfLast30Days(now: Date): Date {
    const start = new Date(now);
    start.setHours(0, 0, 0, 0);
    start.setDate(start.getDate() - 29);
    return start;
}

function priorLast30Days(now: Date): { start: Date; end: Date } {
    const end = new Date(now);
    end.setHours(0, 0, 0, 0);
    end.setMilliseconds(-1);
    const start = new Date(end);
    start.setDate(start.getDate() - 29);
    start.setHours(0, 0, 0, 0);
    const priorEnd = new Date(start);
    priorEnd.setMilliseconds(-1);
    const priorStart = new Date(priorEnd);
    priorStart.setDate(priorStart.getDate() - 29);
    priorStart.setHours(0, 0, 0, 0);
    return { start: priorStart, end: priorEnd };
}

function priorYtdInstantRange(now: Date): { start: Date; end: Date } {
    const year = now.getFullYear() - 1;
    const start = new Date(year, 0, 1, 0, 0, 0, 0);
    const end = new Date(year, now.getMonth(), now.getDate(), 23, 59, 59, 999);
    return { start, end };
}

function filterLoadsByInstantBounds(loads: readonly DispatchLoad[], bounds: { start: Date; end: Date }): DispatchLoad[] {
    const startMs = bounds.start.getTime();
    const endMs = bounds.end.getTime();
    return loads.filter((load) => {
        const anchor = loadAnchorInstant(load);
        return anchor != null && anchor.getTime() >= startMs && anchor.getTime() <= endMs;
    });
}

function countDeliveredOrSettled(loads: readonly DispatchLoad[]): number {
    return loads.filter((load) => load.status === 'delivered' || load.status === 'settled').length;
}

function countInRoute(loads: readonly DispatchLoad[]): number {
    return loads.filter((load) => load.status === 'in_route').length;
}

export function loadTotalGrossCents(load: Pick<DispatchLoad, 'linehaulCents' | 'fscCents' | 'accessorialsCents'>): number {
    return (load.linehaulCents ?? 0) + (load.fscCents ?? 0) + (load.accessorialsCents ?? 0);
}

export function sumNetProfitCents(loads: readonly DispatchLoad[]): number | null {
    if (loads.length === 0) {
        return null;
    }
    let total = 0;
    let any = false;
    for (const load of loads) {
        if (load.bcoGrossCents != null) {
            total += load.bcoGrossCents;
            any = true;
        }
    }
    return any ? total : null;
}

export function sumTotalGrossCents(loads: readonly DispatchLoad[]): number | null {
    if (loads.length === 0) {
        return null;
    }
    let total = 0;
    let any = false;
    for (const load of loads) {
        const gross = loadTotalGrossCents(load);
        if (gross > 0) {
            total += gross;
            any = true;
        }
    }
    return any ? total : null;
}

export function deriveFuelAndCostCents(totalGrossCents: number | null, netProfitCents: number | null): number | null {
    if (totalGrossCents == null || netProfitCents == null) {
        return null;
    }
    return Math.max(0, totalGrossCents - netProfitCents);
}

const WEEKDAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

function weekdayToFleetIndex(weekday: number, weekStartDay: WeekDefinition['weekStartDay']): number {
    const start = jsDayForWeekStart(weekStartDay);
    return (weekday - start + 7) % 7;
}

const EXPENSE_RANGES: FleetExpenseRange[] = ['week', 'month', 'quarter', 'ytd'];

export function weeklyProfitDays(
    loads: readonly DispatchLoad[],
    fuelPurchases: readonly FuelPurchaseRecord[],
    now: Date,
    weekDef: WeekDefinition = DEFAULT_WEEK_DEFINITION,
    timeZone: string = DEFAULT_TENANT_TIMEZONE,
    weekOffset = 0,
): FleetWeeklyProfitDay[] {
    const bounds = tenantWorkWeekBounds(now, timeZone, weekDef, weekOffset);
    const weekLoads = filterLoadsByInstantBounds(loads, bounds);
    const weekPurchases = filterPurchasesInBounds(fuelPurchases, bounds);
    const buckets = new Map<number, DispatchLoad[]>();
    const fuelBuckets = new Map<number, number>();
    for (let index = 0; index < 7; index += 1) {
        buckets.set(index, []);
        fuelBuckets.set(index, 0);
    }
    for (const load of weekLoads) {
        const anchor = loadAnchorInstant(load);
        if (!anchor) {
            continue;
        }
        const dayIndex = weekdayToFleetIndex(zonedWeekday(anchor, timeZone), weekDef.weekStartDay);
        buckets.get(dayIndex)?.push(load);
    }
    for (const purchase of weekPurchases) {
        const dayIndex = weekdayToFleetIndex(zonedWeekday(purchase.purchasedAt, timeZone), weekDef.weekStartDay);
        fuelBuckets.set(dayIndex, (fuelBuckets.get(dayIndex) ?? 0) + Math.max(0, purchase.totalCents));
    }
    return WEEKDAY_LABELS.map((label, index) => {
        const dayLoads = buckets.get(index) ?? [];
        const revenueCents = sumTotalGrossCents(dayLoads) ?? 0;
        const fuelAndCostCents = fuelBuckets.get(index) ?? 0;
        return { key: `d-${index}`, label, revenueCents, fuelAndCostCents };
    });
}

function prorateMonthlyDollars(monthlyDollars: number, bounds: { start: Date; end: Date }, monthBounds: { start: Date; end: Date }): number {
    const monthSpan = Math.max(monthBounds.end.getTime() - monthBounds.start.getTime() + 1, 1);
    const overlapStart = Math.max(bounds.start.getTime(), monthBounds.start.getTime());
    const overlapEnd = Math.min(bounds.end.getTime(), monthBounds.end.getTime());
    if (overlapEnd < overlapStart) {
        return 0;
    }
    const overlapMs = overlapEnd - overlapStart + 1;
    return Math.round((monthlyDollars * overlapMs) / monthSpan);
}

function sumGrossDollarsInBounds(loads: readonly DispatchLoad[], bounds: { start: Date; end: Date }): number {
    return Math.round((sumTotalGrossCents(filterLoadsByInstantBounds(loads, bounds)) ?? 0) / 100);
}

function sumFuelDollarsInBounds(purchases: readonly FuelPurchaseRecord[], bounds: { start: Date; end: Date }): number {
    return Math.round(sumDieselAndDefSpendCents(filterPurchasesInBounds(purchases, bounds)) / 100);
}

function monthNetProfitCents(
    loads: readonly DispatchLoad[],
    year: number,
    month: number,
    throughDay: number,
    timeZone: string,
): number {
    const start = zonedDayStartUtc(year, month, 1, timeZone);
    const end = endOfZonedDayUtc(zonedDayStartUtc(year, month, throughDay, timeZone), timeZone);
    return sumNetProfitCents(filterLoadsByInstantBounds(loads, { start, end })) ?? 0;
}

function priorYearMonthToDateBounds(now: Date, timeZone: string): { start: Date; end: Date } {
    const ymd = zonedYmd(now, timeZone);
    const start = zonedDayStartUtc(ymd.year - 1, ymd.month, 1, timeZone);
    const end = endOfZonedDayUtc(zonedDayStartUtc(ymd.year - 1, ymd.month, ymd.day, timeZone), timeZone);
    return { start, end };
}

export function buildBcoNetProfitYoy(
    loads: readonly DispatchLoad[],
    now: Date,
    timeZone: string,
    currentMonthNetCents: number,
): {
    bcoNetProfitYoyPct: number | null;
    bcoNetSparkline: FleetOverviewMetrics['profitability']['bcoNetSparkline'];
} {
    const ymd = zonedYmd(now, timeZone);
    const priorBounds = priorYearMonthToDateBounds(now, timeZone);
    const priorMtdNet = sumNetProfitCents(filterLoadsByInstantBounds(loads, priorBounds)) ?? 0;
    let bcoNetProfitYoyPct: number | null = null;
    if (priorMtdNet > 0 && currentMonthNetCents > 0) {
        bcoNetProfitYoyPct = Math.round(((currentMonthNetCents - priorMtdNet) / priorMtdNet) * 1000) / 10;
    }

    const currentDollars: number[] = [];
    const priorDollars: number[] = [];
    for (let month = 1; month <= ymd.month; month += 1) {
        const lastDay = month === ymd.month ? ymd.day : new Date(Date.UTC(ymd.year, month, 0)).getUTCDate();
        currentDollars.push(Math.round(monthNetProfitCents(loads, ymd.year, month, lastDay, timeZone) / 100));
        priorDollars.push(Math.round(monthNetProfitCents(loads, ymd.year - 1, month, lastDay, timeZone) / 100));
    }

    return {
        bcoNetProfitYoyPct,
        bcoNetSparkline: {
            currentYearLabel: String(ymd.year),
            priorYearLabel: String(ymd.year - 1),
            currentDollars,
            priorDollars,
        },
    };
}

/** Drop zero-only points so charts do not smooth across fabricated empty buckets. */
export function sparseRevenueChartPoints(slice: FleetRevenueChartSlice): FleetRevenueChartSlice {
    const rows = slice.categories
        .map((category, index) => ({
            category,
            income: slice.incomeDollars[index] ?? 0,
            expense: slice.expenseDollars[index] ?? 0,
        }))
        .filter((row) => row.income > 0 || row.expense > 0);
    if (rows.length === 0) {
        return slice;
    }
    return {
        categories: rows.map((row) => row.category),
        incomeDollars: rows.map((row) => row.income),
        expenseDollars: rows.map((row) => row.expense),
        totalProfitCents: slice.totalProfitCents,
    };
}

function monthWeekSlices(now: Date, timeZone: string, weekDef: WeekDefinition): { label: string; bounds: { start: Date; end: Date } }[] {
    const monthBounds = fleetDashboardPeriodBounds('month', now, timeZone);
    const slices: { label: string; bounds: { start: Date; end: Date } }[] = [];
    const seen = new Set<string>();
    for (let offset = 0; offset < 6; offset += 1) {
        const anchor = new Date(monthBounds.start.getTime() + offset * 7 * 86_400_000);
        if (anchor.getTime() > monthBounds.end.getTime()) {
            break;
        }
        const week = tenantWorkWeekBounds(anchor, timeZone, weekDef, 0);
        const start = new Date(Math.max(week.start.getTime(), monthBounds.start.getTime()));
        const end = new Date(Math.min(week.end.getTime(), monthBounds.end.getTime()));
        const key = `${start.getTime()}-${end.getTime()}`;
        if (seen.has(key)) {
            continue;
        }
        seen.add(key);
        slices.push({ label: `W${slices.length + 1}`, bounds: { start, end } });
    }
    return slices;
}

export function buildRevenueByRange(input: {
    loads: readonly DispatchLoad[];
    now: Date;
    timeZone: string;
    weekDef: WeekDefinition;
    fuelPurchases: readonly FuelPurchaseRecord[];
    expenseByRange: Record<FleetExpenseRange, FleetExpenseBreakdown>;
    weeklyDaysThisWeek: FleetWeeklyProfitDay[];
}): Record<FleetExpenseRange, FleetRevenueChartSlice> {
    const monthBounds = fleetDashboardPeriodBounds('month', input.now, input.timeZone);
    const result = {} as Record<FleetExpenseRange, FleetRevenueChartSlice>;

    result.week = (() => {
        const days = input.weeklyDaysThisWeek;
        const incomeDollars = days.map((day) => Math.round(day.revenueCents / 100));
        const expenseDollars = days.map((day) => Math.round(day.fuelAndCostCents / 100));
        const slice = input.expenseByRange.week;
        const extraPerDay =
            days.length > 0 ? Math.round((slice.fixedDollars + slice.variableDollars) / Math.max(days.filter((d) => d.revenueCents > 0 || d.fuelAndCostCents > 0).length, 1)) : 0;
        const adjustedExp = expenseDollars.map((fuel, idx) => (incomeDollars[idx] > 0 || fuel > 0 ? fuel + extraPerDay : fuel));
        const sumInc = incomeDollars.reduce((a, b) => a + b, 0);
        const sumExp = adjustedExp.reduce((a, b) => a + b, 0);
        return {
            categories: days.map((d) => d.label),
            incomeDollars,
            expenseDollars: adjustedExp,
            totalProfitCents: (sumInc - sumExp) * 100,
        };
    })();

    result.month = (() => {
        const weeks = monthWeekSlices(input.now, input.timeZone, input.weekDef);
        const incomeDollars = weeks.map((week) => sumGrossDollarsInBounds(input.loads, week.bounds));
        const expenseDollars = weeks.map((week) => {
            const fuel = sumFuelDollarsInBounds(input.fuelPurchases, week.bounds);
            if (fuel > 0) {
                return fuel;
            }
            return 0;
        });
        const sumInc = sumGrossDollarsInBounds(input.loads, monthBounds);
        const sumExp = input.expenseByRange.month.totalDollars;
        return {
            categories: weeks.map((week) => week.label),
            incomeDollars,
            expenseDollars,
            totalProfitCents: (sumInc - sumExp) * 100,
        };
    })();

    result.quarter = (() => {
        const bounds = fleetExpenseRangeBounds('quarter', input.now, input.timeZone, input.weekDef);
        const quarterMs = bounds.end.getTime() - bounds.start.getTime() + 1;
        const chunkMs = Math.max(1, Math.ceil(quarterMs / 6));
        const categories = ['P1', 'P2', 'P3', 'P4', 'P5', 'MTD'];
        const incomeDollars: number[] = [];
        const expenseDollars: number[] = [];
        for (let index = 0; index < 5; index += 1) {
            const start = new Date(bounds.start.getTime() + index * chunkMs);
            const end = new Date(Math.min(bounds.end.getTime(), start.getTime() + chunkMs - 1));
            const slice = { start, end };
            incomeDollars.push(sumGrossDollarsInBounds(input.loads, slice));
            expenseDollars.push(sumFuelDollarsInBounds(input.fuelPurchases, slice));
        }
        incomeDollars.push(sumGrossDollarsInBounds(input.loads, bounds));
        expenseDollars.push(input.expenseByRange.quarter.totalDollars);
        const sumInc = incomeDollars[5] ?? 0;
        const sumExp = expenseDollars[5] ?? 0;
        return { categories, incomeDollars, expenseDollars, totalProfitCents: (sumInc - sumExp) * 100 };
    })();

    result.ytd = (() => {
        const ytdBounds = fleetDashboardPeriodBounds('ytd', input.now, input.timeZone);
        const ymd = zonedYmd(input.now, input.timeZone);
        const monthCount = ymd.month;
        const categories = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'].slice(0, Math.max(monthCount, 1));
        const incomeDollars: number[] = [];
        const expenseDollars: number[] = [];
        for (let month = 1; month <= categories.length; month += 1) {
            const start = zonedDayStartUtc(ymd.year, month, 1, input.timeZone);
            const lastDay = new Date(Date.UTC(ymd.year, month, 0)).getUTCDate();
            const end = endOfZonedDayUtc(zonedDayStartUtc(ymd.year, month, lastDay, input.timeZone), input.timeZone);
            const sliceBounds = {
                start,
                end: new Date(Math.min(end.getTime(), ytdBounds.end.getTime())),
            };
            if (sliceBounds.end.getTime() < sliceBounds.start.getTime()) {
                incomeDollars.push(0);
                expenseDollars.push(0);
                continue;
            }
            incomeDollars.push(sumGrossDollarsInBounds(input.loads, sliceBounds));
            expenseDollars.push(sumFuelDollarsInBounds(input.fuelPurchases, sliceBounds));
        }
        const sumInc = incomeDollars.reduce((a, b) => a + b, 0);
        const sumExp = input.expenseByRange.ytd.totalDollars;
        return { categories, incomeDollars, expenseDollars, totalProfitCents: (sumInc - sumExp) * 100 };
    })();

    return result;
}

export function buildExpenseByRange(input: {
    now: Date;
    timeZone: string;
    weekDef: WeekDefinition;
    fuelPurchases: readonly FuelPurchaseRecord[];
    fixedMonthlyDollars: number;
    variableMonthlyDollars: number;
    profileFuelMonthlyDollars: number;
}): Record<FleetExpenseRange, FleetExpenseBreakdown> {
    const monthBounds = fleetDashboardPeriodBounds('month', input.now, input.timeZone);
    const result = {} as Record<FleetExpenseRange, FleetExpenseBreakdown>;

    for (const range of EXPENSE_RANGES) {
        const bounds = fleetExpenseRangeBounds(range, input.now, input.timeZone, input.weekDef);
        const periodFuelCents = sumDieselAndDefSpendCents(filterPurchasesInBounds(input.fuelPurchases, bounds));
        const fuelDollars =
            periodFuelCents > 0
                ? Math.round(periodFuelCents / 100)
                : prorateMonthlyDollars(input.profileFuelMonthlyDollars, bounds, monthBounds);
        const fixedDollars = prorateMonthlyDollars(input.fixedMonthlyDollars, bounds, monthBounds);
        const variableDollars = prorateMonthlyDollars(input.variableMonthlyDollars, bounds, monthBounds);
        const totalDollars = fixedDollars + variableDollars + fuelDollars;
        result[range] = { fixedDollars, variableDollars, fuelDollars, totalDollars };
    }
    return result;
}

const STATE_NAME_TO_CODE: Record<string, string> = {
    alabama: 'AL',
    alaska: 'AK',
    arizona: 'AZ',
    arkansas: 'AR',
    california: 'CA',
    colorado: 'CO',
    connecticut: 'CT',
    delaware: 'DE',
    'district of columbia': 'DC',
    florida: 'FL',
    georgia: 'GA',
    hawaii: 'HI',
    idaho: 'ID',
    illinois: 'IL',
    indiana: 'IN',
    iowa: 'IA',
    kansas: 'KS',
    kentucky: 'KY',
    louisiana: 'LA',
    maine: 'ME',
    maryland: 'MD',
    massachusetts: 'MA',
    michigan: 'MI',
    minnesota: 'MN',
    mississippi: 'MS',
    missouri: 'MO',
    montana: 'MT',
    nebraska: 'NE',
    nevada: 'NV',
    'new hampshire': 'NH',
    'new jersey': 'NJ',
    'new mexico': 'NM',
    'new york': 'NY',
    'north carolina': 'NC',
    'north dakota': 'ND',
    ohio: 'OH',
    oklahoma: 'OK',
    oregon: 'OR',
    pennsylvania: 'PA',
    'rhode island': 'RI',
    'south carolina': 'SC',
    'south dakota': 'SD',
    tennessee: 'TN',
    texas: 'TX',
    utah: 'UT',
    vermont: 'VT',
    virginia: 'VA',
    washington: 'WA',
    'west virginia': 'WV',
    wisconsin: 'WI',
    wyoming: 'WY',
};

export function stateCodeFromLabel(value: string | null | undefined): string | null {
    if (!value) {
        return null;
    }
    const trimmed = value.trim();
    if (/^[A-Za-z]{2}$/.test(trimmed)) {
        return trimmed.toUpperCase();
    }
    return STATE_NAME_TO_CODE[trimmed.toLowerCase()] ?? null;
}

/** Profit-map bands: strong ≥ $3.25/mi, average $2.50–$3.24, weak below $2.50. */
export function stateProfitTone(avgRpm: number | null): FleetStateProfitTone {
    if (avgRpm == null || !Number.isFinite(avgRpm)) {
        return 'empty';
    }
    if (avgRpm >= 3.25) {
        return 'strong';
    }
    if (avgRpm >= 2.5) {
        return 'average';
    }
    return 'weak';
}

export function routeStateCodesForLoad(load: Pick<DispatchLoad, 'originState' | 'destinationState'>): string[] {
    const codes = new Set<string>();
    const origin = stateCodeFromLabel(load.originState);
    const destination = stateCodeFromLabel(load.destinationState);
    if (origin) {
        codes.add(origin);
    }
    if (destination) {
        codes.add(destination);
    }
    return Array.from(codes);
}

export function buildStateProfits(loads: readonly DispatchLoad[], bounds?: { start: Date; end: Date }): FleetStateProfit[] {
    const scoped = bounds ? filterLoadsByInstantBounds(loads, bounds) : loads;
    const buckets = new Map<string, DispatchLoad[]>();
    for (const load of scoped) {
        for (const code of routeStateCodesForLoad(load)) {
            const list = buckets.get(code) ?? [];
            list.push(load);
            buckets.set(code, list);
        }
    }
    return Array.from(buckets.entries())
        .map(([code, stateLoads]) => ({
            code,
            loadCount: stateLoads.length,
            avgRpm: dispatchKpis(stateLoads).avgRpm,
        }))
        .sort((left, right) => left.code.localeCompare(right.code));
}

export function formatCompactMoney(cents: number | null): string {
    if (cents == null || !Number.isFinite(cents)) {
        return '—';
    }
    const dollars = cents / 100;
    if (Math.abs(dollars) >= 1000) {
        const compact = dollars / 1000;
        const rounded = Math.round(compact * 10) / 10;
        return `$${rounded % 1 === 0 ? rounded.toFixed(0) : rounded.toFixed(1)}K`;
    }
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(dollars);
}

export function formatExpiresInDays(days: number): string {
    if (days <= 0) {
        return 'Expired';
    }
    if (days === 1) {
        return 'Expires in 1 day';
    }
    return `Expires in ${days} days`;
}

function daysUntil(dateIso: string, now: Date): number {
    const due = new Date(`${dateIso}T12:00:00`);
    const today = new Date(now);
    today.setHours(12, 0, 0, 0);
    return Math.ceil((due.getTime() - today.getTime()) / (24 * 60 * 60 * 1000));
}

function formatDueDate(dateIso: string): string {
    const due = new Date(`${dateIso}T12:00:00`);
    return due.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export type ComplianceSource = {
    truckUnitLabel: string | null;
    dotInspectionDueOn: string | null;
    pmServiceDueOn: string | null;
    pmServiceLabel: string | null;
    operators: Array<{
        id: string;
        userId: string;
        displayName: string;
        medicalExpiresOn: string | null;
        avatarUrl: string | null;
    }>;
};

export function buildComplianceAlerts(source: ComplianceSource, now: Date): FleetComplianceAlert[] {
    const alerts: FleetComplianceAlert[] = [];
    const horizonDays = 45;

    if (source.dotInspectionDueOn) {
        const expiresInDays = daysUntil(source.dotInspectionDueOn, now);
        if (expiresInDays <= horizonDays) {
            alerts.push({
                id: `dot-inspection-${source.dotInspectionDueOn}`,
                kind: 'dot_inspection',
                title: 'DOT Annual Inspection',
                subjectLabel: source.truckUnitLabel ? `Truck #${source.truckUnitLabel}` : 'Fleet truck',
                dueLabel: `Annual DOT inspection due ${formatDueDate(source.dotInspectionDueOn)}`,
                expiresInDays,
                tone: expiresInDays <= 10 ? 'danger' : 'warning',
            });
        }
    }

    for (const operator of source.operators) {
        if (!operator.medicalExpiresOn) {
            continue;
        }
        const expiresInDays = daysUntil(operator.medicalExpiresOn, now);
        if (expiresInDays > horizonDays) {
            continue;
        }
        alerts.push({
            id: `dot-medical-${operator.id}`,
            kind: 'dot_medical',
            title: 'DOT Medical Card',
            subjectLabel: operator.displayName,
            dueLabel: `Medical examiner certificate due ${formatDueDate(operator.medicalExpiresOn)}`,
            expiresInDays,
            tone: expiresInDays <= 10 ? 'danger' : 'warning',
            avatarUrl: operator.avatarUrl,
        });
    }

    alerts.sort((left, right) => left.expiresInDays - right.expiresInDays);
    return alerts.slice(0, 4);
}

export type FleetMemberLookup = Map<string, { userId: string; name: string; avatarUrl: string | null }>;

function resolveDriver(
    driverName: string | null,
    members: FleetMemberLookup,
): { name: string; userId: string | null; avatarUrl: string | null } {
    const trimmed = driverName?.trim() ?? '';
    if (!trimmed) {
        return { name: 'Unassigned', userId: null, avatarUrl: null };
    }
    const lower = trimmed.toLowerCase();
    for (const member of Array.from(members.values())) {
        if (member.name.toLowerCase() === lower) {
            return { name: member.name, userId: member.userId, avatarUrl: member.avatarUrl };
        }
    }
    return { name: trimmed, userId: null, avatarUrl: null };
}

export function buildLatestLoadRows(loads: readonly DispatchLoad[], members: FleetMemberLookup, truckLabel: string | null, limit = 5): FleetLatestLoadRow[] {
    const sorted = [...loads].sort((left, right) => {
        const leftMs = loadAnchorInstant(left)?.getTime() ?? 0;
        const rightMs = loadAnchorInstant(right)?.getTime() ?? 0;
        return rightMs - leftMs;
    });
    const rows: FleetLatestLoadRow[] = [];
    for (const load of sorted) {
        if (!isLoadStatus(load.status)) {
            continue;
        }
        const driver = resolveDriver(load.driverName, members);
        const grossCents =
            load.linehaulCents != null || load.fscCents != null || load.accessorialsCents != null
                ? (load.linehaulCents ?? 0) + (load.fscCents ?? 0) + (load.accessorialsCents ?? 0)
                : null;
        const miles = typeof load.loadedMiles === 'number' && load.loadedMiles > 0 ? load.loadedMiles : null;
        const rpm = grossCents != null && miles != null ? grossCents / 100 / miles : null;
        rows.push({
            id: load.id,
            loadNumber: (load.loadNumber ?? load.id.slice(0, 8)).replace(/^#/, ''),
            route: `${load.originCity ?? '—'}, ${load.originState ?? '—'} → ${load.destinationCity ?? '—'}, ${load.destinationState ?? '—'}`,
            status: load.status,
            agent: load.agentCode && /^[A-Z]{3}$/.test(load.agentCode) ? load.agentCode : '—',
            deliveryLabel: formatDeliveryLabel(load),
            loadedMiles: miles,
            grossCents,
            rpm,
            truckLabel: truckLabel ? `T-${truckLabel.replace(/^T-?/i, '')}` : '—',
            driverName: driver.name,
            driverUserId: driver.userId,
            driverAvatarUrl: driver.avatarUrl,
        });
        if (rows.length >= limit) {
            break;
        }
    }
    return rows;
}

function formatDeliveryLabel(load: Pick<DispatchLoad, 'deliveryAt' | 'deliveryDate'>): string {
    const timestamp = load.deliveryAt ?? load.deliveryDate;
    if (!timestamp) {
        return '—';
    }
    const day = timestamp.slice(0, 10);
    const timeMatch = /(?:T|\s)(\d{2}:\d{2})/.exec(timestamp);
    const parsed = new Date(`${day}T12:00:00`);
    const dateLabel = parsed.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    if (timeMatch) {
        const [hour, minute] = timeMatch[1].split(':').map(Number);
        const clock = new Date(2000, 0, 1, hour, minute);
        const timeLabel = clock.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
        return `${dateLabel} · ${timeLabel}`;
    }
    return dateLabel;
}

export function buildRecentDocuments(loads: readonly DispatchLoad[], limit = 3): FleetDocumentRow[] {
    const items: Array<{ sortMs: number; row: FleetDocumentRow }> = [];
    for (const load of loads) {
        for (const document of load.documents) {
            if (document.docType !== 'rate_confirmation' && document.docType !== 'pod') {
                continue;
            }
            const anchor = loadAnchorInstant(load)?.getTime() ?? 0;
            const loadNumber = (load.loadNumber ?? load.id.slice(0, 8)).replace(/^#/, '');
            const amountCents = document.docType === 'rate_confirmation' ? load.linehaulCents : load.bcoGrossCents;
            const prefix = document.docType === 'rate_confirmation' ? 'RC' : 'POD';
            const fileName = document.fileName || `${prefix}-${loadNumber}.pdf`;
            const subtitleType = document.docType === 'rate_confirmation' ? 'Rate Confirmation' : 'Proof of Delivery';
            const subtitleDate = formatDeliveryLabel(load);
            items.push({
                sortMs: anchor,
                row: {
                    id: document.id,
                    fileName,
                    subtitle: `${subtitleType} · ${subtitleDate}`,
                    amountCents,
                    href: `/loads/${load.id}`,
                },
            });
        }
    }
    items.sort((left, right) => right.sortMs - left.sortMs);
    return items.slice(0, limit).map((entry) => entry.row);
}

function fleetKpiBounds(period: FleetKpiPeriod, now: Date, timeZone: string): { start: Date; end: Date } {
    return fleetDashboardPeriodBounds(period, now, timeZone);
}

function fleetKpiPriorMeta(period: FleetKpiPeriod, now: Date, timeZone: string) {
    return priorFleetDashboardPeriodBounds(period, now, timeZone);
}

function nonNegativeCents(value: number | null | undefined): number {
    if (value == null || !Number.isFinite(value)) {
        return 0;
    }
    return Math.max(0, Math.round(value));
}

export type FleetKpiSnapshotOptions = {
    weekDefinition?: WeekDefinition;
    timeZone?: string;
    fuelPurchases?: readonly FuelPurchaseRecord[];
};

/** Counts for one Fleet Overview KPI window. Trucks are in-route loads, delivered loads are delivered or settled, and total loads are every load anchored in the window. */
export function fleetKpiSnapshot(
    loads: readonly DispatchLoad[],
    period: FleetKpiPeriod,
    now: Date,
    fleetTruckCount: number,
    options: FleetKpiSnapshotOptions = {},
): FleetKpiWindow {
    const weekDef = options.weekDefinition ?? DEFAULT_WEEK_DEFINITION;
    const timeZone = options.timeZone ?? DEFAULT_TENANT_TIMEZONE;
    const fuelPurchases = options.fuelPurchases ?? [];

    const bounds = fleetKpiBounds(period, now, timeZone);
    const priorMeta = fleetKpiPriorMeta(period, now, timeZone);
    const current = filterLoadsByInstantBounds(loads, bounds);
    const prior = filterLoadsByInstantBounds(loads, priorMeta);
    const active = countInRoute(current);
    const delivered = countDeliveredOrSettled(current);
    const bucketCount = 7;
    const revenueBuckets = new Array<number>(bucketCount).fill(0);
    const spanMs = Math.max(bounds.end.getTime() - bounds.start.getTime(), 1);
    for (const load of current) {
        const instant = loadAnchorInstant(load);
        if (!instant) continue;
        const ratio = (instant.getTime() - bounds.start.getTime()) / spanMs;
        const idx = Math.max(0, Math.min(bucketCount - 1, Math.floor(ratio * bucketCount)));
        revenueBuckets[idx] += Math.round(loadTotalGrossCents(load) / 100);
    }

    const periodPurchases = filterPurchasesInBounds(fuelPurchases, bounds);
    const priorPurchases = filterPurchasesInBounds(fuelPurchases, priorMeta);
    const priorYearLabel = priorMeta.labelYear != null ? String(priorMeta.labelYear) : null;
    const ytdPriorYearBounds = period === 'ytd' ? fleetDashboardPeriodBounds('last_year', now, timeZone) : null;
    const notePriorLabel = period === 'ytd' ? String(zonedYmd(now, timeZone).year - 1) : priorYearLabel;
    const priorFuelBounds = ytdPriorYearBounds ?? priorMeta;
    const priorFuelPurchases = filterPurchasesInBounds(fuelPurchases, priorFuelBounds);
    const dieselCostCents = sumDieselSpendCents(periodPurchases);
    const defCostCents = sumDefSpendCents(periodPurchases);
    const fuelCostCents = dieselCostCents + defCostCents;
    const priorFuelCostCents = sumDieselAndDefSpendCents(priorFuelPurchases);

    const ratePerMile = computeRatePerMileWindow(current, period, timeZone);
    const fuelCost = {
        ...computeFuelCostWindow(periodPurchases, period, timeZone, fuelCostCents),
        dieselCostCents,
        defCostCents,
    };
    const costPerMile = computeCostPerMileWindow(current, period, timeZone, fuelCostCents);
    const totalGrossCents = nonNegativeCents(sumTotalGrossCents(current));
    const priorGrossCents = nonNegativeCents(sumTotalGrossCents(prior));
    const priorNoteLoads = ytdPriorYearBounds ? filterLoadsByInstantBounds(loads, ytdPriorYearBounds) : prior;
    const priorNoteGrossCents =
        ytdPriorYearBounds != null ? nonNegativeCents(sumTotalGrossCents(priorNoteLoads)) : priorGrossCents;
    const priorNoteDelivered = ytdPriorYearBounds ? countDeliveredOrSettled(priorNoteLoads) : countDeliveredOrSettled(prior);

    return {
        trucksInRoute: {
            active,
            fleetSize: fleetTruckCount,
            comparison: compareNumericPeriods(active, countInRoute(prior)),
            emptyNote:
                active === 0
                    ? buildEmptyPeriodNote({
                          period,
                          metric: 'loads',
                          currentValue: 0,
                          priorTotal: priorNoteLoads.length > 0 ? priorNoteLoads.length : null,
                          priorLabel: notePriorLabel,
                      })
                    : null,
        },
        revenue1099: {
            totalGrossCents,
            sparkline: revenueBuckets,
            emptyNote: buildEmptyPeriodNote({
                period,
                metric: 'revenue',
                currentValue: totalGrossCents,
                priorTotal: priorNoteGrossCents > 0 ? priorNoteGrossCents : null,
                priorLabel: notePriorLabel,
            }),
        },
        ratePerMile: {
            ...ratePerMile,
            emptyNote: buildEmptyPeriodNote({
                period,
                metric: 'miles',
                currentValue: ratePerMile.avgRpm != null && ratePerMile.avgRpm > 0 ? 1 : 0,
                priorTotal: null,
                priorLabel: priorYearLabel,
            }),
        },
        fuelCost: {
            ...fuelCost,
            emptyNote: buildEmptyPeriodNote({
                period,
                metric: 'fuel',
                currentValue: fuelCostCents,
                priorTotal: priorFuelCostCents > 0 ? priorFuelCostCents : null,
                priorLabel: notePriorLabel,
            }),
        },
        costPerMile: {
            ...costPerMile,
            emptyNote: buildEmptyPeriodNote({
                period,
                metric: 'miles',
                currentValue: costPerMile.avgCpm != null && costPerMile.avgCpm > 0 ? 1 : 0,
                priorTotal: null,
                priorLabel: priorYearLabel,
            }),
        },
        totalLoads: {
            count: current.length,
            comparison: compareNumericPeriods(current.length, prior.length),
            sparkline: fleetSparklineFromLoads(current),
            emptyNote: buildEmptyPeriodNote({
                period,
                metric: 'loads',
                currentValue: current.length,
                priorTotal: priorNoteLoads.length > 0 ? priorNoteLoads.length : null,
                priorLabel: notePriorLabel,
            }),
        },
        deliveredLoads: {
            count: delivered,
            comparison: compareNumericPeriods(delivered, countDeliveredOrSettled(prior)),
            emptyNote: buildEmptyPeriodNote({
                period,
                metric: 'loads',
                currentValue: delivered,
                priorTotal: priorNoteDelivered > 0 ? priorNoteDelivered : null,
                priorLabel: notePriorLabel,
            }),
        },
    };
}

export function buildFleetOverviewMetrics(input: {
    loads: readonly DispatchLoad[];
    fleetTruckCount: number;
    truckUnitLabel: string | null;
    members: FleetMemberLookup;
    compliance: ComplianceSource;
    now: Date;
    weekDefinition?: WeekDefinition;
    fuelPurchases?: readonly FuelPurchaseRecord[];
    timeZone?: string;
}): FleetOverviewMetrics {
    const weekDef = input.weekDefinition ?? DEFAULT_WEEK_DEFINITION;
    const timeZone = input.timeZone ?? DEFAULT_TENANT_TIMEZONE;
    const fuelPurchases = input.fuelPurchases ?? [];
    const { loads, now, fleetTruckCount } = input;
    const snapshotOptions: FleetKpiSnapshotOptions = { weekDefinition: weekDef, timeZone, fuelPurchases };
    const kpiByPeriod = {
        month: fleetKpiSnapshot(loads, 'month', now, fleetTruckCount, snapshotOptions),
        ytd: fleetKpiSnapshot(loads, 'ytd', now, fleetTruckCount, snapshotOptions),
        last_year: fleetKpiSnapshot(loads, 'last_year', now, fleetTruckCount, snapshotOptions),
        last_12_months: fleetKpiSnapshot(loads, 'last_12_months', now, fleetTruckCount, snapshotOptions),
    };

    const monthBounds = fleetDashboardPeriodBounds('month', now, timeZone);
    const monthLoads = filterLoadsByInstantBounds(loads, monthBounds);
    const monthPurchases = filterPurchasesInBounds(fuelPurchases, monthBounds);
    const netProfitCents = nonNegativeCents(sumNetProfitCents(monthLoads));
    const totalGrossCents = nonNegativeCents(sumTotalGrossCents(monthLoads));
    const agencyRetentionCents = nonNegativeCents(deriveFuelAndCostCents(totalGrossCents, netProfitCents));
    const monthFuelSpendCents = sumDieselAndDefSpendCents(monthPurchases);
    const priorMonthMeta = priorFleetDashboardPeriodBounds('month', now, timeZone);
    const priorMonthPurchases = filterPurchasesInBounds(fuelPurchases, priorMonthMeta);
    const priorMonthFuel = sumDieselAndDefSpendCents(priorMonthPurchases);
    const priorMonthGross = nonNegativeCents(sumTotalGrossCents(filterLoadsByInstantBounds(loads, priorMonthMeta)));

    const ytdBounds = fleetDashboardPeriodBounds('ytd', now, timeZone);
    const lastYearBounds = fleetDashboardPeriodBounds('last_year', now, timeZone);
    const last12Bounds = fleetDashboardPeriodBounds('last_12_months', now, timeZone);
    const stateProfitsByPeriod = {
        month: buildStateProfits(loads, monthBounds),
        ytd: buildStateProfits(loads, ytdBounds),
        last_year: buildStateProfits(loads, lastYearBounds),
        last_12_months: buildStateProfits(loads, last12Bounds),
    };
    const weeklyDaysThisWeek = weeklyProfitDays(loads, fuelPurchases, now, weekDef, timeZone, 0);
    const weeklyDaysLastWeek = weeklyProfitDays(loads, fuelPurchases, now, weekDef, timeZone, -1);
    const monthKpis = dispatchKpis(monthLoads);
    const expenseByRange = buildExpenseByRange({
        now,
        timeZone,
        weekDef,
        fuelPurchases,
        fixedMonthlyDollars: 0,
        variableMonthlyDollars: 0,
        profileFuelMonthlyDollars: 0,
    });
    const revenueByRangeRaw = buildRevenueByRange({
        loads,
        now,
        timeZone,
        weekDef,
        fuelPurchases,
        expenseByRange,
        weeklyDaysThisWeek,
    });
    const revenueByRange = {
        week: sparseRevenueChartPoints(revenueByRangeRaw.week),
        month: sparseRevenueChartPoints(revenueByRangeRaw.month),
        quarter: sparseRevenueChartPoints(revenueByRangeRaw.quarter),
        ytd: sparseRevenueChartPoints(revenueByRangeRaw.ytd),
    };
    const bcoYoy = buildBcoNetProfitYoy(loads, now, timeZone, netProfitCents);

    return {
        trucksInRoute: kpiByPeriod.ytd.trucksInRoute,
        totalLoads: kpiByPeriod.ytd.totalLoads,
        deliveredLoads: kpiByPeriod.ytd.deliveredLoads,
        kpiByPeriod,
        timeZone,
        profitability: {
            netProfitCents,
            totalGrossCents,
            fuelAndCostCents: agencyRetentionCents,
            netProfitEmptyNote: buildEmptyPeriodNote({ period: 'month', metric: 'profit', currentValue: netProfitCents, priorTotal: null }),
            totalGrossEmptyNote: buildEmptyPeriodNote({
                period: 'month',
                metric: 'revenue',
                currentValue: totalGrossCents,
                priorTotal: priorMonthGross > 0 ? priorMonthGross : null,
            }),
            fuelAndCostEmptyNote: null,
            weeklyDays: weeklyDaysThisWeek,
            weeklyDaysByRange: {
                this_week: weeklyDaysThisWeek,
                last_week: weeklyDaysLastWeek,
            },
            last7DaysRevenue: buildLast7DaysRevenueSeries(loads, now),
            bcoNetProfitYoyPct: bcoYoy.bcoNetProfitYoyPct,
            bcoNetSparkline: bcoYoy.bcoNetSparkline,
        },
        pulse: {
            avgRpm: monthKpis.avgRpm,
            rpmSparkline: rpmSparklineSeries(monthLoads),
            fuelCostCents: monthFuelSpendCents,
            fuelSparkline: weeklyDaysThisWeek.map((day) => Math.round(day.fuelAndCostCents / 100)),
        },
        stateProfits: stateProfitsByPeriod.ytd,
        stateProfitsByPeriod,
        expenseByRange,
        revenueByRange,
        latestLoads: buildLatestLoadRows(loads, input.members, input.truckUnitLabel),
        complianceAlerts: buildComplianceAlerts(input.compliance, now),
        recentDocuments: buildRecentDocuments(loads),
        liveTracking: {
            inRouteCount: countInRoute(loads),
            hasLivePositions: false,
        },
        fuelMpgSnapshot: emptyFuelMpgSnapshot(referenceSnapshotBenchmark(), now, weekDef, timeZone),
        pendingSettlement: buildPendingSettlementSummary(loads, now),
        complianceMaintenance: buildComplianceMaintenanceSummary(input.compliance, now),
    };
}

export function fleetSparklineFromLoads(loads: readonly DispatchLoad[]): number[] {
    const counts = new Array<number>(4).fill(0);
    const sorted = [...loads].sort((left, right) => {
        const leftMs = loadAnchorInstant(left)?.getTime() ?? 0;
        const rightMs = loadAnchorInstant(right)?.getTime() ?? 0;
        return leftMs - rightMs;
    });
    if (sorted.length === 0) {
        return counts;
    }
    sorted.forEach((load, index) => {
        const bucket = Math.min(counts.length - 1, Math.round((index * (counts.length - 1)) / Math.max(sorted.length - 1, 1)));
        counts[bucket] += 1;
    });
    return counts;
}

export function trucksRadialPercent(active: number, fleetSize: number): number {
    if (fleetSize <= 0) {
        return 0;
    }
    return Math.round((active / fleetSize) * 100);
}

export function deliveredRadialPercent(deliveredCount: number, totalLoads: number): number {
    if (totalLoads <= 0) {
        return 0;
    }
    return Math.min(100, Math.round((deliveredCount / totalLoads) * 100));
}

export function formatDeltaBadge(comparison: PeriodMetricComparison): string | null {
    if (comparison.trend === 'new' && comparison.current > 0) {
        return `+${comparison.current}`;
    }
    if (comparison.changePercent == null) {
        return null;
    }
    const rounded = Math.round(comparison.changePercent);
    if (rounded === 0) {
        return null;
    }
    return `${rounded > 0 ? '+' : ''}${rounded}%`;
}

export function activeLoadStatusesForKpi(): LoadStatus[] {
    return ['booked', 'picked_up', 'in_route'];
}

export function dispatchKpiLoads(loads: readonly DispatchLoad[]): ReturnType<typeof dispatchKpis> {
    return dispatchKpis(loads);
}

export type { PeriodMetricComparison, KpiPeriod };

const SHORT_DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

function buildLast7DaysRevenueSeries(loads: readonly DispatchLoad[], now: Date): { label: string; revenueCents: number }[] {
    const todayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    const dayMs = 24 * 60 * 60 * 1000;
    const days = Array.from({ length: 7 }, (_, i) => {
        const start = new Date(todayStart.getTime() - (6 - i) * dayMs);
        return {
            startMs: start.getTime(),
            endMs: start.getTime() + dayMs,
            label: SHORT_DAY_LABELS[start.getUTCDay()],
            revenueCents: 0,
        };
    });
    for (const load of loads) {
        const instant = loadAnchorInstant(load);
        if (!instant) continue;
        const ms = instant.getTime();
        for (const bucket of days) {
            if (ms >= bucket.startMs && ms < bucket.endMs) {
                bucket.revenueCents += loadTotalGrossCents(load);
                break;
            }
        }
    }
    return days.map(({ label, revenueCents }) => ({ label, revenueCents }));
}


const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;
const FULL_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'] as const;

function periodBucketKeyAndLabel(
    instant: Date,
    period: FleetKpiPeriod,
    timeZone: string,
): { key: string; label: string; sortMs: number } {
    const { year: y, month: m, day: d } = zonedYmd(instant, timeZone);
    const monthIndex = m - 1;
    if (period === 'ytd' || period === 'last_year' || period === 'last_12_months') {
        return {
            key: `${y}-${String(m).padStart(2, '0')}`,
            label: SHORT_MONTHS[monthIndex],
            sortMs: Date.UTC(y, monthIndex, 1),
        };
    }
    const dayKey = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    return {
        key: dayKey,
        label: SHORT_DAY_LABELS[new Date(instant).getUTCDay()],
        sortMs: Date.UTC(y, monthIndex, d),
    };
}

function loadPeriodBucketKeyAndLabel(load: DispatchLoad, period: FleetKpiPeriod, timeZone: string) {
    const instant = loadAnchorInstant(load);
    if (!instant) return null;
    return periodBucketKeyAndLabel(instant, period, timeZone);
}

function computeRatePerMileWindow(
    loads: readonly DispatchLoad[],
    period: FleetKpiPeriod,
    timeZone: string,
): { avgRpm: number | null; series: { label: string; value: number }[] } {
    let grossCents = 0;
    let totalMiles = 0;
    const buckets = new Map<string, { label: string; sortMs: number; grossCents: number; miles: number }>();
    for (const load of loads) {
        const miles = load.loadedMiles ?? 0;
        const gross = loadTotalGrossCents(load);
        if (miles <= 0 || gross <= 0) continue;
        grossCents += gross;
        totalMiles += miles;
        const info = loadPeriodBucketKeyAndLabel(load, period, timeZone);
        if (!info) continue;
        const existing = buckets.get(info.key);
        if (existing) {
            existing.grossCents += gross;
            existing.miles += miles;
        } else {
            buckets.set(info.key, { label: info.label, sortMs: info.sortMs, grossCents: gross, miles });
        }
    }
    const series = Array.from(buckets.values())
        .sort((a, b) => a.sortMs - b.sortMs)
        .map((b) => ({ label: b.label, value: Number((b.grossCents / 100 / b.miles).toFixed(2)) }));
    const avgRpm = totalMiles > 0 ? grossCents / 100 / totalMiles : null;
    return { avgRpm, series };
}

function computeFuelCostWindow(
    periodPurchases: readonly FuelPurchaseRecord[],
    period: FleetKpiPeriod,
    timeZone: string,
    totalCostCents: number,
): { totalCostCents: number; series: { label: string; value: number }[] } {
    const buckets = new Map<string, { label: string; sortMs: number; costCents: number }>();
    for (const purchase of periodPurchases) {
        if (purchase.fuelType !== 'diesel' && purchase.fuelType !== 'def') {
            continue;
        }
        const info = periodBucketKeyAndLabel(purchase.purchasedAt, period, timeZone);
        const existing = buckets.get(info.key);
        if (existing) {
            existing.costCents += purchase.totalCents;
        } else {
            buckets.set(info.key, { label: info.label, sortMs: info.sortMs, costCents: purchase.totalCents });
        }
    }
    const series = Array.from(buckets.values())
        .sort((a, b) => a.sortMs - b.sortMs)
        .map((b) => ({ label: b.label, value: Math.round(b.costCents / 100) }));
    return { totalCostCents, series };
}

function computeCostPerMileWindow(
    loads: readonly DispatchLoad[],
    period: FleetKpiPeriod,
    timeZone: string,
    fuelSpendCents: number,
): { avgCpm: number | null; series: { label: string; value: number }[] } {
    let totalMiles = 0;
    const buckets = new Map<string, { label: string; sortMs: number; miles: number }>();
    for (const load of loads) {
        const miles = load.loadedMiles ?? 0;
        if (miles <= 0) continue;
        totalMiles += miles;
        const info = loadPeriodBucketKeyAndLabel(load, period, timeZone);
        if (!info) continue;
        const existing = buckets.get(info.key);
        if (existing) {
            existing.miles += miles;
        } else {
            buckets.set(info.key, { label: info.label, sortMs: info.sortMs, miles });
        }
    }
    const sortedBuckets = Array.from(buckets.values()).sort((a, b) => a.sortMs - b.sortMs);
    const series = sortedBuckets.map((bucket) => {
        const share = totalMiles > 0 ? bucket.miles / totalMiles : 0;
        const bucketFuelCents = fuelSpendCents * share;
        const cpm = bucket.miles > 0 ? bucketFuelCents / 100 / bucket.miles : 0;
        return { label: bucket.label, value: Number(cpm.toFixed(2)) };
    });
    const avgCpm = totalMiles > 0 ? fuelSpendCents / 100 / totalMiles : null;
    return { avgCpm, series };
}
