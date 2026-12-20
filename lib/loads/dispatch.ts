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

export const DISPATCH_PERIODS = ['week', 'month', 'ytd', 'all'] as const;
export type DispatchPeriod = (typeof DISPATCH_PERIODS)[number];

export const DISPATCH_PERIOD_LABELS: Record<DispatchPeriod, string> = {
    week: 'This Week',
    month: 'This Month',
    ytd: 'YTD',
    all: 'All',
};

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

export type LoadDocumentSummary = {
    id: string;
    docType: string;
    fileName: string;
};

export type DispatchLoad = {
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
    loadedMiles: number | null;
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
};

export type DispatchKpis = {
    activeLoads: number;
    bcoGrossCents: number | null;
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

/**
 * This Week is Sunday–Saturday in the viewer's local calendar.
 * This Month is the calendar month. YTD is January 1 through today.
 */
export function periodRange(period: DispatchPeriod, now: Date): { start: string | null; end: string | null } {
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
        const last = new Date(year, month + 1, 0).getDate();
        return { start: isoDate(year, month + 1, 1), end: isoDate(year, month + 1, last) };
    }
    const weekday = now.getDay();
    const start = new Date(year, month, day - weekday);
    const end = new Date(year, month, day - weekday + 6);
    return {
        start: isoDate(start.getFullYear(), start.getMonth() + 1, start.getDate()),
        end: isoDate(end.getFullYear(), end.getMonth() + 1, end.getDate()),
    };
}

export function anchorDate(load: Pick<DispatchLoad, 'deliveryAt' | 'deliveryDate' | 'pickupAt' | 'pickupDate'>): string | null {
    return dateOnly(load.deliveryAt) ?? dateOnly(load.deliveryDate) ?? dateOnly(load.pickupAt) ?? dateOnly(load.pickupDate);
}

export function loadsInPeriod(loads: readonly DispatchLoad[], period: DispatchPeriod, now: Date): DispatchLoad[] {
    if (period === 'all') {
        return [...loads];
    }
    const range = periodRange(period, now);
    if (!range.start || !range.end) {
        return [...loads];
    }
    return loads.filter((load) => {
        const anchor = anchorDate(load);
        return anchor != null && anchor >= range.start! && anchor <= range.end!;
    });
}

export function dispatchKpis(loads: readonly DispatchLoad[]): DispatchKpis {
    let grossCents = 0;
    let grossCount = 0;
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
        if (load.bcoGrossCents != null && load.loadedMiles != null && load.loadedMiles > 0) {
            weightedGross += load.bcoGrossCents;
            weightedMiles += load.loadedMiles;
        }
    }
    return {
        activeLoads,
        bcoGrossCents: grossCount > 0 ? grossCents : null,
        avgRpm: weightedMiles > 0 ? weightedGross / 100 / weightedMiles : null,
        missingPods,
    };
}

export function filterDispatchTable(loads: readonly DispatchLoad[], input: { period: DispatchPeriod; now: Date; query: string; status: LoadStatus | 'all' }): DispatchLoad[] {
    const needle = input.query.trim().toLowerCase();
    return loadsInPeriod(loads, input.period, input.now).filter((load) => {
        if (input.status !== 'all' && load.status !== input.status) {
            return false;
        }
        if (!needle) {
            return true;
        }
        return (load.loadNumber ?? '').toLowerCase().includes(needle);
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
