import { DEFAULT_WEEK_DEFINITION, jsDayForWeekStart, WEEK_CUTOFF_HOUR, WEEK_CUTOFF_MINUTE, type WeekDefinition } from '@/lib/account/week-definition';
import type { LoadsAppliedFilters, LoadsDatePreset } from '@/lib/loads/filter-types';
import { loadMatchesExpandedSearch, type DispatchLoadSearchable, type LoadSearchExtras } from '@/lib/loads/search';
import { buildLaneStops, roundRpm, type ParsedStop } from '@/lib/ratecon-parser';

/** Stand-in until Settings (issue #22) stores a carrier target. */
export const DEFAULT_TARGET_RPM = 2.75;

export const LOAD_STATUSES = ['booked', 'picked_up', 'in_route', 'delivered', 'settled'] as const;
export type LoadStatus = (typeof LOAD_STATUSES)[number];

export const LOAD_STATUS_LABELS: Record<LoadStatus, string> = {
    booked: 'Booked',
    picked_up: 'Picked Up',
    in_route: 'In Route',
    delivered: 'Delivered',
    settled: 'Settled',
};

export const DISPATCH_STATUSES = ['not_sent', 'confirmed'] as const;
export type DispatchStatus = (typeof DISPATCH_STATUSES)[number];

export const DISPATCH_STATUS_LABELS: Record<DispatchStatus, string> = {
    not_sent: 'Not Sent',
    confirmed: 'Confirmed',
};

export const DISPATCH_PERIODS = ['week', 'last_week', 'month', 'last_month', 'ytd', 'all'] as const;
export type DispatchPeriod = (typeof DISPATCH_PERIODS)[number];

export const DISPATCH_PERIOD_LABELS: Record<DispatchPeriod, string> = {
    week: 'This Week',
    last_week: 'Last Week',
    month: 'This Month',
    last_month: 'Last Month',
    ytd: 'YTD',
    all: 'All',
};

export const KPI_PERIODS = ['week', 'last_week', 'month', 'last_month'] as const;
export type KpiPeriod = (typeof KPI_PERIODS)[number];

export function isKpiPeriod(period: DispatchPeriod): period is KpiPeriod {
    return (KPI_PERIODS as readonly string[]).includes(period);
}

/** KPI card period defaults to the table period, or This Week when the table is All Time / YTD. */
export function kpiPeriodFromTable(period: DispatchPeriod): KpiPeriod {
    return isKpiPeriod(period) ? period : 'week';
}

export const DISPATCH_COLUMNS = ['freightBill', 'status', 'agent', 'driver', 'dispatch', 'pickup', 'delivery', 'rpm', 'pod', 'rateCon'] as const;
export type DispatchColumn = (typeof DISPATCH_COLUMNS)[number];

export const DISPATCH_COLUMN_LABELS: Record<DispatchColumn, string> = {
    freightBill: 'Freight Bill #',
    status: 'Status',
    agent: 'Agent',
    driver: 'Driver',
    dispatch: 'Dispatch',
    pickup: 'Pickup',
    delivery: 'Delivery',
    rpm: 'RPM',
    pod: 'POD',
    rateCon: 'Rate Con',
};

export const DISPATCH_COLUMN_ALIGN: Record<DispatchColumn, 'left' | 'center' | 'right'> = {
    freightBill: 'left',
    status: 'center',
    agent: 'center',
    driver: 'left',
    dispatch: 'center',
    pickup: 'left',
    delivery: 'left',
    rpm: 'right',
    pod: 'center',
    rateCon: 'center',
};

/** Desktop (≥1200px) DataTable column widths (px). */
export const DISPATCH_COLUMN_WIDTH: Record<DispatchColumn, number> = {
    freightBill: 100,
    status: 108,
    agent: 52,
    driver: 96,
    dispatch: 96,
    pickup: 136,
    delivery: 136,
    rpm: 68,
    pod: 52,
    rateCon: 72,
};

/** Tablet (<1200px) defaults — tighter so seven columns + RPM stay inside the card (~634px + padding). */
export const DISPATCH_COLUMN_WIDTH_TABLET: Record<DispatchColumn, number> = {
    freightBill: 86,
    status: 108,
    agent: 50,
    driver: 98,
    dispatch: 88,
    pickup: 106,
    delivery: 110,
    rpm: 76,
    pod: 48,
    rateCon: 68,
};

/** Seven-column preview subset (toolbar screenshots). */
export const LOADS_TABLE_PREVIEW_COLUMNS = ['freightBill', 'status', 'agent', 'driver', 'pickup', 'delivery', 'rpm'] as const;

export type LoadDocumentSummary = {
    id: string;
    docType: string;
    fileName: string;
    createdAt?: string | null;
};

export const LOAD_STATUS_BADGE: Record<LoadStatus, { bar: string; badge: string; text: string }> = {
    booked: { bar: 'bg-[#e2a03f]', badge: 'bg-[#fff9ed]', text: 'text-[#e2a03f]' },
    picked_up: { bar: 'bg-[#2196f3]', badge: 'bg-[#e7f6ff]', text: 'text-[#2196f3]' },
    in_route: { bar: 'bg-[#4361ee]', badge: 'bg-[#eaf1ff]', text: 'text-[#4361ee]' },
    delivered: { bar: 'bg-[#00ab55]', badge: 'bg-[#ddf5f0]', text: 'text-[#00ab55]' },
    settled: { bar: 'bg-[#009688]', badge: 'bg-[#e0f2f1]', text: 'text-[#009688]' },
};

/** Plain Dispatch column copy from the Loads table frame. */
export function dispatchBoardLabel(load: { status: string; dispatchStatus: string }): string {
    if (load.status === 'delivered') {
        return 'Delivered';
    }
    if (load.status === 'settled') {
        return 'Settled';
    }
    if (load.status === 'in_route' || load.dispatchStatus === 'confirmed') {
        return 'Dispatched';
    }
    return 'Pending';
}

export type DispatchLoad = LoadSearchExtras & {
    id: string;
    loadNumber: string | null;
    status: string;
    agentCode: string | null;
    driverName: string | null;
    dispatchStatus: string;
    originCity: string | null;
    originState: string | null;
    destinationCity: string | null;
    destinationState: string | null;
    pickupDate: string | null;
    deliveryDate: string | null;
    pickupAt: string | null;
    deliveryAt: string | null;
    /** Instant recorded when a driver marks pickup. Distinct from the appointment in pickupAt. */
    pickedUpAt?: string | null;
    /** Instant recorded when a driver marks delivery. Distinct from the appointment in deliveryAt. */
    deliveredAt?: string | null;
    loadedMiles: number | null;
    /** Empty miles from `deadhead_miles` or the saved payload. Missing values are treated as zero on Reports. */
    deadheadMiles?: number | null;
    hazmat?: boolean;
    linehaulCents: number | null;
    fscCents: number | null;
    accessorialsCents: number | null;
    bcoSharePercent: number | null;
    bcoGrossCents: number | null;
    rpm: number | null;
    brokerOrAgent: string | null;
    stopCount: number | null;
    stops: ParsedStop[];
    hasPod: boolean;
    rateConfirmationId: string | null;
    documents: LoadDocumentSummary[];
    createdAt: string | null;
    updatedAt: string | null;
    paymentDue?: string | null;
    amountReceivedCents?: number | null;
    invoiceAmountCents?: number | null;
};

export type DispatchKpis = {
    activeLoads: number;
    bcoGrossCents: number | null;
    fuelSurchargeCents: number | null;
    avgRpm: number | null;
    missingPods: number;
};

export type SortDirection = 'asc' | 'desc';

const STATUS_RANK: Record<string, number> = {
    booked: 0,
    picked_up: 1,
    in_route: 2,
    delivered: 3,
    settled: 4,
};

const DISPATCH_RANK: Record<string, number> = {
    not_sent: 0,
    confirmed: 1,
};

export function isLoadStatus(value: string): value is LoadStatus {
    return (LOAD_STATUSES as readonly string[]).includes(value);
}

export function isDispatchStatus(value: string): value is DispatchStatus {
    return (DISPATCH_STATUSES as readonly string[]).includes(value);
}

export function statusLabel(status: string): string {
    return isLoadStatus(status) ? LOAD_STATUS_LABELS[status] : status;
}

/** Vristo hover-table tone classes (plain text, not badge pills). */
export function loadStatusTextClass(status: string): string {
    if (!isLoadStatus(status)) {
        return 'text-white-dark';
    }
    switch (status) {
        case 'booked':
            return 'text-primary';
        case 'picked_up':
            return 'text-info';
        case 'in_route':
            return 'text-warning';
        case 'delivered':
            return 'text-success';
        case 'settled':
            return 'text-secondary';
        default: {
            const exhaustive: never = status;
            return exhaustive;
        }
    }
}

export function dispatchLabel(status: string): string {
    return isDispatchStatus(status) ? DISPATCH_STATUS_LABELS[status] : status;
}

export function cityState(city: string | null, state: string | null): string {
    const line = [city, state].filter(Boolean).join(', ');
    return line || '—';
}

export function dateOnly(value: string | null | undefined): string | null {
    if (!value) {
        return null;
    }
    const match = /^(\d{4}-\d{2}-\d{2})/.exec(value);
    return match?.[1] ?? null;
}

export function clockFromTimestamp(value: string | null | undefined): string | null {
    if (!value) {
        return null;
    }
    const match = /(?:T|\s)(\d{2}:\d{2})/.exec(value);
    return match?.[1] ?? null;
}

export function formatAppointment(date: string | null, timestamp: string | null): string {
    const day = dateOnly(timestamp) ?? dateOnly(date);
    if (!day) {
        return '—';
    }
    const [year, month, dayOfMonth] = day.split('-');
    const shown = `${month}/${dayOfMonth}/${year}`;
    const time = clockFromTimestamp(timestamp);
    return time ? `${shown} ${time}` : shown;
}

export function driverLabel(name: string | null): string {
    const trimmed = name?.trim() ?? '';
    return trimmed || 'Unassigned';
}

export function agentLabel(code: string | null): string {
    return code && /^[A-Z]{3}$/.test(code) ? code : '—';
}

/** Green when the displayed RPM meets the target, amber when it is short. */
export function rpmTone(rpm: number | null, target = DEFAULT_TARGET_RPM): 'meet' | 'short' | 'none' {
    if (rpm == null || !Number.isFinite(rpm)) {
        return 'none';
    }
    return roundRpm(rpm) + 1e-9 >= target ? 'meet' : 'short';
}

export type PodMark = 'present' | 'missing' | 'none';

export function podMark(load: Pick<DispatchLoad, 'status' | 'hasPod'>): PodMark {
    if (load.hasPod) {
        return 'present';
    }
    if (load.status === 'delivered') {
        return 'missing';
    }
    return 'none';
}

function isoDate(year: number, month: number, day: number): string {
    return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function startOfLocalDay(date: Date): Date {
    const copy = new Date(date);
    copy.setHours(0, 0, 0, 0);
    return copy;
}

function weekStartOnOrBefore(date: Date, weekStartDay: WeekDefinition['weekStartDay']): Date {
    const target = jsDayForWeekStart(weekStartDay);
    const cursor = startOfLocalDay(date);
    while (cursor.getDay() !== target) {
        cursor.setDate(cursor.getDate() - 1);
    }
    return cursor;
}

function weekEndInstant(weekStart: Date): Date {
    const end = new Date(weekStart);
    end.setDate(end.getDate() + 6);
    end.setHours(WEEK_CUTOFF_HOUR, WEEK_CUTOFF_MINUTE, 59, 999);
    return end;
}

function addDays(date: Date, days: number): Date {
    const copy = new Date(date);
    copy.setDate(copy.getDate() + days);
    return copy;
}

/** Week that contains `now`, honoring company week start day (ends 11:59 AM before the next start). */
export function containingWorkWeek(now: Date, weekDef: WeekDefinition = DEFAULT_WEEK_DEFINITION): { start: Date; end: Date } {
    let start = weekStartOnOrBefore(now, weekDef.weekStartDay);
    let end = weekEndInstant(start);
    const time = now.getTime();
    if (time > end.getTime()) {
        start = addDays(start, 7);
        end = weekEndInstant(start);
    }
    return { start, end };
}

function shiftedWorkWeek(now: Date, weekOffset: number, weekDef: WeekDefinition): { start: Date; end: Date } {
    const current = containingWorkWeek(now, weekDef);
    const start = addDays(current.start, weekOffset * 7);
    return { start, end: weekEndInstant(start) };
}

function calendarMonthRange(year: number, monthIndex: number): { start: string; end: string } {
    const last = new Date(year, monthIndex + 1, 0).getDate();
    return { start: isoDate(year, monthIndex + 1, 1), end: isoDate(year, monthIndex + 1, last) };
}

/**
 * Period bounds in the local calendar. Weeks follow company week start day (cutoff fixed at 11:59 AM).
 * Months remain calendar months. YTD is January 1 through today.
 */
export function periodRange(
    period: DispatchPeriod,
    now: Date,
    weekDef: WeekDefinition = DEFAULT_WEEK_DEFINITION,
): { start: string | null; end: string | null } {
    if (period === 'all') {
        return { start: null, end: null };
    }
    const year = now.getFullYear();
    const month = now.getMonth();
    const day = now.getDate();
    if (period === 'ytd') {
        return { start: isoDate(year, 1, 1), end: isoDate(year, month + 1, day) };
    }
    if (period === 'month') {
        return calendarMonthRange(year, month);
    }
    if (period === 'last_month') {
        const prev = new Date(year, month, 1);
        prev.setMonth(prev.getMonth() - 1);
        return calendarMonthRange(prev.getFullYear(), prev.getMonth());
    }
    const weekBounds = period === 'last_week' ? shiftedWorkWeek(now, -1, weekDef) : containingWorkWeek(now, weekDef);
    return {
        start: isoDate(weekBounds.start.getFullYear(), weekBounds.start.getMonth() + 1, weekBounds.start.getDate()),
        end: isoDate(weekBounds.end.getFullYear(), weekBounds.end.getMonth() + 1, weekBounds.end.getDate()),
    };
}

export function periodInstantRange(period: DispatchPeriod, now: Date, weekDef: WeekDefinition = DEFAULT_WEEK_DEFINITION): { start: Date; end: Date } | null {
    if (period === 'all') {
        return null;
    }
    const year = now.getFullYear();
    const month = now.getMonth();
    const day = now.getDate();
    if (period === 'ytd') {
        const start = new Date(year, 0, 1, 0, 0, 0, 0);
        const end = new Date(year, month, day, 23, 59, 59, 999);
        return { start, end };
    }
    if (period === 'month') {
        const range = calendarMonthRange(year, month);
        const [sy, sm, sd] = range.start.split('-').map(Number);
        const [ey, em, ed] = range.end.split('-').map(Number);
        return {
            start: new Date(sy, sm - 1, sd, 0, 0, 0, 0),
            end: new Date(ey, em - 1, ed, 23, 59, 59, 999),
        };
    }
    if (period === 'last_month') {
        const range = periodRange('last_month', now, weekDef);
        if (!range.start || !range.end) {
            return null;
        }
        const [sy, sm, sd] = range.start.split('-').map(Number);
        const [ey, em, ed] = range.end.split('-').map(Number);
        return {
            start: new Date(sy, sm - 1, sd, 0, 0, 0, 0),
            end: new Date(ey, em - 1, ed, 23, 59, 59, 999),
        };
    }
    if (period === 'week' || period === 'last_week') {
        return period === 'last_week' ? shiftedWorkWeek(now, -1, weekDef) : containingWorkWeek(now, weekDef);
    }
    return null;
}

export function anchorDate(load: Pick<DispatchLoad, 'deliveryAt' | 'deliveryDate' | 'pickupAt' | 'pickupDate'>): string | null {
    return dateOnly(load.deliveryAt) ?? dateOnly(load.deliveryDate) ?? dateOnly(load.pickupAt) ?? dateOnly(load.pickupDate);
}

function parseLocalDateTime(date: string, time: string | null): Date | null {
    const day = dateOnly(date);
    if (!day) {
        return null;
    }
    const [year, month, dayOfMonth] = day.split('-').map(Number);
    const clock = time ?? '12:00';
    const match = /^(\d{2}):(\d{2})/.exec(clock);
    if (!match) {
        return new Date(year, month - 1, dayOfMonth, 12, 0, 0, 0);
    }
    return new Date(year, month - 1, dayOfMonth, Number(match[1]), Number(match[2]), 0, 0);
}

export function loadAnchorInstant(load: Pick<DispatchLoad, 'deliveryAt' | 'deliveryDate' | 'pickupAt' | 'pickupDate'>): Date | null {
    if (load.deliveryAt) {
        const parsed = parseLocalDateTime(load.deliveryAt, clockFromTimestamp(load.deliveryAt));
        if (parsed) {
            return parsed;
        }
    }
    if (load.deliveryDate) {
        const parsed = parseLocalDateTime(load.deliveryDate, clockFromTimestamp(load.deliveryAt));
        if (parsed) {
            return parsed;
        }
    }
    if (load.pickupAt) {
        const parsed = parseLocalDateTime(load.pickupAt, clockFromTimestamp(load.pickupAt));
        if (parsed) {
            return parsed;
        }
    }
    if (load.pickupDate) {
        return parseLocalDateTime(load.pickupDate, null);
    }
    return null;
}

export function filterLoadsInInstantRange(loads: readonly DispatchLoad[], bounds: { start: Date; end: Date }): DispatchLoad[] {
    const startMs = bounds.start.getTime();
    const endMs = bounds.end.getTime();
    return loads.filter((load) => {
        const anchor = loadAnchorInstant(load);
        return anchor != null && anchor.getTime() >= startMs && anchor.getTime() <= endMs;
    });
}

function calendarMonthInstantRange(year: number, monthIndex: number): { start: Date; end: Date } {
    const range = calendarMonthRange(year, monthIndex);
    const [sy, sm, sd] = range.start.split('-').map(Number);
    const [ey, em, ed] = range.end.split('-').map(Number);
    return {
        start: new Date(sy, sm - 1, sd, 0, 0, 0, 0),
        end: new Date(ey, em - 1, ed, 23, 59, 59, 999),
    };
}

/** Instant range for the period immediately before the selected KPI window. */
export function priorKpiPeriodBounds(period: KpiPeriod, now: Date, weekDef: WeekDefinition = DEFAULT_WEEK_DEFINITION): { start: Date; end: Date } {
    switch (period) {
        case 'week':
            return shiftedWorkWeek(now, -1, weekDef);
        case 'last_week':
            return shiftedWorkWeek(now, -2, weekDef);
        case 'month': {
            const anchor = new Date(now.getFullYear(), now.getMonth() - 1, 1);
            return calendarMonthInstantRange(anchor.getFullYear(), anchor.getMonth());
        }
        case 'last_month': {
            const anchor = new Date(now.getFullYear(), now.getMonth() - 2, 1);
            return calendarMonthInstantRange(anchor.getFullYear(), anchor.getMonth());
        }
        default: {
            const exhaustive: never = period;
            return exhaustive;
        }
    }
}

export function loadsInPriorKpiPeriod(
    loads: readonly DispatchLoad[],
    period: KpiPeriod,
    now: Date,
    weekDef: WeekDefinition = DEFAULT_WEEK_DEFINITION,
): DispatchLoad[] {
    return filterLoadsInInstantRange(loads, priorKpiPeriodBounds(period, now, weekDef));
}

export function loadsInPeriod(
    loads: readonly DispatchLoad[],
    period: DispatchPeriod,
    now: Date,
    weekDef: WeekDefinition = DEFAULT_WEEK_DEFINITION,
): DispatchLoad[] {
    if (period === 'all') {
        return [...loads];
    }
    const bounds = periodInstantRange(period, now, weekDef);
    if (!bounds) {
        return [...loads];
    }
    return filterLoadsInInstantRange(loads, bounds);
}

export function loadStatusCounts(loads: readonly DispatchLoad[]): Record<LoadStatus, number> {
    const counts = Object.fromEntries(LOAD_STATUSES.map((status) => [status, 0])) as Record<LoadStatus, number>;
    for (const load of loads) {
        if (isLoadStatus(load.status)) {
            counts[load.status] += 1;
        }
    }
    return counts;
}

export type PeriodMetricComparison = {
    current: number;
    prior: number;
    changePercent: number | null;
    progressPercent: number;
    trend: 'up' | 'down' | 'flat' | 'new';
};

export function compareNumericPeriods(currentValue: number, priorValue: number): PeriodMetricComparison {
    const current = Math.max(0, currentValue);
    const prior = Math.max(0, priorValue);
    const peak = Math.max(current, prior, 1);
    const progressPercent = Math.round((current / peak) * 100);
    if (prior <= 0 && current > 0) {
        return { current, prior, changePercent: null, progressPercent: progressPercent || 100, trend: 'new' };
    }
    if (prior <= 0 && current <= 0) {
        return { current, prior, changePercent: null, progressPercent: 0, trend: 'flat' };
    }
    const changePercent = ((current - prior) / prior) * 100;
    const trend = changePercent > 0 ? 'up' : changePercent < 0 ? 'down' : 'flat';
    return { current, prior, changePercent, progressPercent, trend };
}

/** BCO Gross KPI on the Loads page: carrier share of linehaul only (fuel surcharge excluded). */
export function kpiBcoLinehaulShareCents(load: Pick<DispatchLoad, 'linehaulCents' | 'bcoSharePercent'>): number {
    return Math.round((load.linehaulCents ?? 0) * ((load.bcoSharePercent ?? 65) / 100));
}

export function sumKpiBcoLinehaulShareCents(loads: readonly DispatchLoad[]): number | null {
    if (loads.length === 0) {
        return null;
    }
    let total = 0;
    for (const load of loads) {
        total += kpiBcoLinehaulShareCents(load);
    }
    return total;
}

export function compareBcoGrossPeriod(
    loads: readonly DispatchLoad[],
    period: KpiPeriod,
    now: Date,
    weekDef: WeekDefinition = DEFAULT_WEEK_DEFINITION,
): PeriodMetricComparison {
    const currentLoads = loadsInPeriod(loads, period, now, weekDef);
    const priorLoads = loadsInPriorKpiPeriod(loads, period, now, weekDef);
    const current = sumKpiBcoLinehaulShareCents(currentLoads) ?? 0;
    const prior = sumKpiBcoLinehaulShareCents(priorLoads) ?? 0;
    return compareNumericPeriods(current, prior);
}

export function compareFuelSurchargePeriod(
    loads: readonly DispatchLoad[],
    period: KpiPeriod,
    now: Date,
    weekDef: WeekDefinition = DEFAULT_WEEK_DEFINITION,
): PeriodMetricComparison {
    const currentLoads = loadsInPeriod(loads, period, now, weekDef);
    const priorLoads = loadsInPriorKpiPeriod(loads, period, now, weekDef);
    const current = dispatchKpis(currentLoads).fuelSurchargeCents ?? 0;
    const prior = dispatchKpis(priorLoads).fuelSurchargeCents ?? 0;
    return compareNumericPeriods(current, prior);
}

/** Human label for the KPI window immediately before the selected period. */
export function priorKpiPeriodLabel(period: KpiPeriod): string {
    switch (period) {
        case 'week':
            return 'Last Week';
        case 'last_week':
            return 'Prior Week';
        case 'month':
            return 'Last Month';
        case 'last_month':
            return 'Prior Month';
        default: {
            const exhaustive: never = period;
            return exhaustive;
        }
    }
}

function loadSparklineRpm(load: Pick<DispatchLoad, 'bcoGrossCents' | 'loadedMiles' | 'rpm'>): number | null {
    if (load.bcoGrossCents != null && load.loadedMiles != null && load.loadedMiles > 0) {
        return roundRpm(load.bcoGrossCents / 100 / load.loadedMiles);
    }
    if (load.rpm != null && Number.isFinite(load.rpm)) {
        return roundRpm(load.rpm);
    }
    return null;
}

/** Chronological per-load RPM values for Apex sparklines (duplicates a lone point so the line renders flat). */
export function rpmSparklineSeries(loads: readonly DispatchLoad[]): number[] {
    const entries = loads
        .map((load) => ({
            load,
            rpm: loadSparklineRpm(load),
            anchor: loadAnchorInstant(load),
        }))
        .filter((entry): entry is { load: DispatchLoad; rpm: number; anchor: Date | null } => entry.rpm != null);

    entries.sort((left, right) => {
        const leftMs = left.anchor?.getTime() ?? Number.POSITIVE_INFINITY;
        const rightMs = right.anchor?.getTime() ?? Number.POSITIVE_INFINITY;
        if (leftMs !== rightMs) {
            return leftMs - rightMs;
        }
        return left.load.id.localeCompare(right.load.id);
    });

    const values = entries.map((entry) => entry.rpm);
    if (values.length === 0) {
        return [];
    }
    if (values.length === 1) {
        return [values[0], values[0]];
    }
    return values;
}

export function compareAvgRpmPeriod(
    loads: readonly DispatchLoad[],
    period: KpiPeriod,
    now: Date,
    weekDef: WeekDefinition = DEFAULT_WEEK_DEFINITION,
): PeriodMetricComparison & { currentRpm: number | null; priorRpm: number | null } {
    const currentLoads = loadsInPeriod(loads, period, now, weekDef);
    const priorLoads = loadsInPriorKpiPeriod(loads, period, now, weekDef);
    const currentRpm = dispatchKpis(currentLoads).avgRpm;
    const priorRpm = dispatchKpis(priorLoads).avgRpm;
    const currentCentsPerMile = currentRpm != null ? currentRpm * 100 : 0;
    const priorCentsPerMile = priorRpm != null ? priorRpm * 100 : 0;
    return {
        ...compareNumericPeriods(currentCentsPerMile, priorCentsPerMile),
        currentRpm,
        priorRpm,
    };
}

export type LoadsBoardKpis = {
    weekCount: number;
    weekCents: number | null;
    monthCount: number;
    monthCents: number | null;
    deliveredCount: number;
    awaitingSettlementCount: number;
    settledCount: number;
    settledCents: number | null;
};

function sumGrossCents(loads: readonly DispatchLoad[]): number | null {
    let total = 0;
    let any = false;
    for (const load of loads) {
        if (load.bcoGrossCents != null && Number.isFinite(load.bcoGrossCents)) {
            total += load.bcoGrossCents;
            any = true;
        }
    }
    return any ? total : null;
}

/** Four Loads-tab cards: This Week, This Month, Delivered, Settled. */
export function loadsBoardKpis(loads: readonly DispatchLoad[], now: Date, weekDef: WeekDefinition = DEFAULT_WEEK_DEFINITION): LoadsBoardKpis {
    const countable = loads.filter((load) => load.status !== 'draft');
    const week = loadsInPeriod(countable, 'week', now, weekDef);
    const month = loadsInPeriod(countable, 'month', now, weekDef);
    const delivered = countable.filter((load) => load.status === 'delivered');
    const settled = countable.filter((load) => load.status === 'settled');
    return {
        weekCount: week.length,
        weekCents: sumGrossCents(week),
        monthCount: month.length,
        monthCents: sumGrossCents(month),
        deliveredCount: delivered.length,
        awaitingSettlementCount: delivered.length,
        settledCount: settled.length,
        settledCents: sumGrossCents(settled),
    };
}

export function dispatchKpis(loads: readonly DispatchLoad[]): DispatchKpis {
    let grossCents = 0;
    let grossCount = 0;
    let fuelSurchargeCents = 0;
    let fuelSurchargeCount = 0;
    let weightedGross = 0;
    let weightedMiles = 0;
    let activeLoads = 0;
    let missingPods = 0;
    for (const load of loads) {
        if (load.status !== 'settled') {
            activeLoads += 1;
        }
        if (load.status === 'delivered' && !load.hasPod) {
            missingPods += 1;
        }
        if (load.bcoGrossCents != null) {
            grossCents += load.bcoGrossCents;
            grossCount += 1;
        }
        if (load.fscCents != null) {
            fuelSurchargeCents += load.fscCents;
            fuelSurchargeCount += 1;
        }
        if (load.bcoGrossCents != null && load.loadedMiles != null && load.loadedMiles > 0) {
            weightedGross += load.bcoGrossCents;
            weightedMiles += load.loadedMiles;
        }
    }
    return {
        activeLoads,
        bcoGrossCents: grossCount > 0 ? grossCents : null,
        fuelSurchargeCents: fuelSurchargeCount > 0 ? fuelSurchargeCents : null,
        avgRpm: weightedMiles > 0 ? weightedGross / 100 / weightedMiles : null,
        missingPods,
    };
}

function thisQuarterRange(now: Date): { start: string; end: string } {
    const year = now.getFullYear();
    const month = now.getMonth();
    const quarterStartMonth = Math.floor(month / 3) * 3;
    return {
        start: isoDate(year, quarterStartMonth + 1, 1),
        end: isoDate(year, month + 1, now.getDate()),
    };
}

export function loadsInDatePreset(
    loads: readonly DispatchLoad[],
    preset: LoadsDatePreset,
    now: Date,
    weekDef: WeekDefinition = DEFAULT_WEEK_DEFINITION,
    custom?: { from: string | null; to: string | null },
): DispatchLoad[] {
    if (preset === 'custom') {
        const from = custom?.from ?? null;
        const to = custom?.to ?? null;
        if (!from && !to) {
            return [...loads];
        }
        return loads.filter((load) => {
            const day = anchorDate(load);
            if (!day) {
                return false;
            }
            if (from && day < from) {
                return false;
            }
            if (to && day > to) {
                return false;
            }
            return true;
        });
    }
    if (preset === 'this_quarter') {
        const bounds = thisQuarterRange(now);
        return loads.filter((load) => {
            const day = anchorDate(load);
            return day != null && day >= bounds.start && day <= bounds.end;
        });
    }
    if (preset === 'week' || preset === 'last_week' || preset === 'month' || preset === 'last_month' || preset === 'ytd' || preset === 'all') {
        return loadsInPeriod(loads, preset, now, weekDef);
    }
    return [...loads];
}

export function filterDispatchTable(
    loads: readonly DispatchLoad[],
    input: { period: DispatchPeriod; now: Date; query: string; status: LoadStatus | 'all'; weekDef?: WeekDefinition },
): DispatchLoad[] {
    return filterDispatchTableWithFilters(loads as DispatchLoadSearchable[], {
        filters: {
            sortOrder: 'newest',
            datePreset: input.period,
            customFrom: null,
            customTo: null,
            status: input.status,
        },
        now: input.now,
        query: input.query,
        weekDef: input.weekDef,
    });
}

export function filterDispatchTableWithFilters(
    loads: readonly DispatchLoadSearchable[],
    input: { filters: LoadsAppliedFilters; now: Date; query: string; weekDef?: WeekDefinition },
): DispatchLoad[] {
    const { customFrom, customTo, status, datePreset } = input.filters;
    return loadsInDatePreset(loads, datePreset, input.now, input.weekDef, { from: customFrom, to: customTo }).filter((load) => {
        if (load.status === 'draft') {
            return false;
        }
        if (status !== 'all' && load.status !== status) {
            return false;
        }
        return loadMatchesExpandedSearch(load, input.query);
    });
}

function sortStamp(timestamp: string | null, date: string | null): string | null {
    const day = dateOnly(timestamp) ?? dateOnly(date);
    if (!day) {
        return null;
    }
    const time = clockFromTimestamp(timestamp) ?? '00:00';
    return `${day}T${time}`;
}

function compareText(left: string, right: string): number {
    return left.localeCompare(right, 'en', { numeric: true, sensitivity: 'base' });
}

function compareNullableNumber(left: number | null, right: number | null, direction: SortDirection): number {
    if (left == null && right == null) {
        return 0;
    }
    if (left == null) {
        return 1;
    }
    if (right == null) {
        return -1;
    }
    const diff = left < right ? -1 : left > right ? 1 : 0;
    return direction === 'asc' ? diff : -diff;
}

function compareNullableText(left: string | null, right: string | null, direction: SortDirection): number {
    if (left == null && right == null) {
        return 0;
    }
    if (left == null) {
        return 1;
    }
    if (right == null) {
        return -1;
    }
    const diff = compareText(left, right);
    return direction === 'asc' ? diff : -diff;
}

function columnValue(load: DispatchLoad, column: DispatchColumn): number | string | null {
    switch (column) {
        case 'freightBill':
            return load.loadNumber;
        case 'status':
            return STATUS_RANK[load.status] ?? 99;
        case 'agent':
            return load.agentCode;
        case 'driver':
            return load.driverName?.trim() ? load.driverName : null;
        case 'dispatch':
            return DISPATCH_RANK[load.dispatchStatus] ?? 99;
        case 'pickup':
            return sortStamp(load.pickupAt, load.pickupDate);
        case 'delivery':
            return sortStamp(load.deliveryAt, load.deliveryDate);
        case 'rpm':
            return load.rpm;
        case 'pod':
            return podMark(load) === 'present' ? 2 : podMark(load) === 'missing' ? 1 : 0;
        case 'rateCon':
            return load.rateConfirmationId ? 1 : 0;
        default: {
            const exhaustive: never = column;
            return exhaustive;
        }
    }
}

export function compareDispatchColumn(left: DispatchLoad, right: DispatchLoad, column: DispatchColumn, direction: SortDirection): number {
    const leftValue = columnValue(left, column);
    const rightValue = columnValue(right, column);
    const result =
        typeof leftValue === 'number' || typeof rightValue === 'number'
            ? compareNullableNumber(typeof leftValue === 'number' ? leftValue : null, typeof rightValue === 'number' ? rightValue : null, direction)
            : compareNullableText(typeof leftValue === 'string' ? leftValue : null, typeof rightValue === 'string' ? rightValue : null, direction);
    if (result !== 0) {
        return result;
    }
    return left.id.localeCompare(right.id);
}

export function sortDispatchLoads(loads: readonly DispatchLoad[], column: DispatchColumn, direction: SortDirection): DispatchLoad[] {
    return [...loads].sort((left, right) => compareDispatchColumn(left, right, column, direction));
}

export function nextSort(current: { column: DispatchColumn; direction: SortDirection }, column: DispatchColumn): { column: DispatchColumn; direction: SortDirection } {
    if (current.column === column) {
        return { column, direction: current.direction === 'asc' ? 'desc' : 'asc' };
    }
    const dates = column === 'delivery' || column === 'pickup';
    return { column, direction: dates ? 'desc' : 'asc' };
}

export function linehaulShareCents(linehaulCents: number | null, sharePercent: number | null): number | null {
    if (linehaulCents == null || sharePercent == null || !Number.isFinite(linehaulCents) || !Number.isFinite(sharePercent)) {
        return null;
    }
    return Math.round((linehaulCents * sharePercent) / 100);
}

export function stopsForLoad(
    load: Pick<DispatchLoad, 'stops' | 'originCity' | 'originState' | 'destinationCity' | 'destinationState' | 'pickupDate' | 'deliveryDate' | 'pickupAt' | 'deliveryAt'>,
): ParsedStop[] {
    if (load.stops.length > 0) {
        return load.stops;
    }
    return buildLaneStops({
        originCity: load.originCity,
        originState: load.originState,
        destinationCity: load.destinationCity,
        destinationState: load.destinationState,
        pickupDate: dateOnly(load.pickupDate),
        pickupTime: clockFromTimestamp(load.pickupAt),
        deliveryDate: dateOnly(load.deliveryDate),
        deliveryTime: clockFromTimestamp(load.deliveryAt),
    });
}
