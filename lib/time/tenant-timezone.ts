export const DEFAULT_TENANT_TIMEZONE = 'America/New_York';

export type ZonedYmd = { year: number; month: number; day: number };

export function normalizeTenantTimezone(value: string | null | undefined): string {
    const trimmed = value?.trim();
    if (!trimmed) {
        return DEFAULT_TENANT_TIMEZONE;
    }
    try {
        Intl.DateTimeFormat(undefined, { timeZone: trimmed });
        return trimmed;
    } catch {
        return DEFAULT_TENANT_TIMEZONE;
    }
}

export function zonedYmd(instant: Date, timeZone: string): ZonedYmd {
    const parts = new Intl.DateTimeFormat('en-US', {
        timeZone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).formatToParts(instant);
    const lookup = Object.fromEntries(parts.map((part) => [part.type, part.value]));
    return {
        year: Number(lookup.year),
        month: Number(lookup.month),
        day: Number(lookup.day),
    };
}

function compareYmd(left: ZonedYmd, right: ZonedYmd): number {
    if (left.year !== right.year) {
        return left.year - right.year;
    }
    if (left.month !== right.month) {
        return left.month - right.month;
    }
    return left.day - right.day;
}

/** First UTC instant whose calendar date in `timeZone` is the given Y-M-D at 00:00 local. */
export function zonedDayStartUtc(year: number, month: number, day: number, timeZone: string): Date {
    let low = Date.UTC(year, month - 1, day - 2, 0, 0, 0, 0);
    let high = Date.UTC(year, month - 1, day + 2, 0, 0, 0, 0);
    const target: ZonedYmd = { year, month, day };
    while (low < high) {
        const mid = Math.floor((low + high) / 2);
        const ymd = zonedYmd(new Date(mid), timeZone);
        if (compareYmd(ymd, target) < 0) {
            low = mid + 1;
        } else {
            high = mid;
        }
    }
    return new Date(low);
}

function addCalendarDays(ymd: ZonedYmd, days: number): ZonedYmd {
    const probe = new Date(Date.UTC(ymd.year, ymd.month - 1, ymd.day + days, 12, 0, 0, 0));
    return { year: probe.getUTCFullYear(), month: probe.getUTCMonth() + 1, day: probe.getUTCDate() };
}

export function endOfZonedDayUtc(instant: Date, timeZone: string): Date {
    const today = zonedYmd(instant, timeZone);
    const tomorrow = addCalendarDays(today, 1);
    return new Date(zonedDayStartUtc(tomorrow.year, tomorrow.month, tomorrow.day, timeZone).getTime() - 1);
}

export type FleetDashboardPeriod = 'month' | 'ytd' | 'last_year' | 'last_12_months';

export const FLEET_DASHBOARD_PERIODS = ['month', 'ytd', 'last_year', 'last_12_months'] as const;

export const FLEET_DASHBOARD_PERIOD_LABELS: Record<FleetDashboardPeriod, string> = {
    month: 'This month',
    ytd: 'Year to date',
    last_year: 'Last year',
    last_12_months: 'Last 12 months',
};

export const FLEET_DASHBOARD_DEFAULT_PERIOD: FleetDashboardPeriod = 'ytd';

export const FLEET_DASHBOARD_PERIOD_STORAGE_KEY = 'tevu.fleet-dashboard-period';

export function fleetDashboardPeriodBounds(period: FleetDashboardPeriod, now: Date, timeZone: string): { start: Date; end: Date } {
    const tz = normalizeTenantTimezone(timeZone);
    const today = zonedYmd(now, timeZone);
    const end = endOfZonedDayUtc(now, tz);

    if (period === 'month') {
        const start = zonedDayStartUtc(today.year, today.month, 1, tz);
        return { start, end };
    }

    if (period === 'ytd') {
        const start = zonedDayStartUtc(today.year, 1, 1, tz);
        return { start, end };
    }

    if (period === 'last_year') {
        const year = today.year - 1;
        const start = zonedDayStartUtc(year, 1, 1, tz);
        const lastDayEnd = endOfZonedDayUtc(zonedDayStartUtc(year, 12, 31, tz), tz);
        return { start, end: lastDayEnd };
    }

  // last_12_months: inclusive rolling window ending today in tenant TZ
    const startYmd = addCalendarDays(today, -364);
    const start = zonedDayStartUtc(startYmd.year, startYmd.month, startYmd.day, tz);
    return { start, end };
}

export function priorFleetDashboardPeriodBounds(
    period: FleetDashboardPeriod,
    now: Date,
    timeZone: string,
): { start: Date; end: Date; labelYear?: number } {
    const current = fleetDashboardPeriodBounds(period, now, timeZone);
    const spanMs = current.end.getTime() - current.start.getTime() + 1;

    if (period === 'last_year') {
        const priorYear = zonedYmd(current.start, timeZone).year - 1;
        const start = zonedDayStartUtc(priorYear, 1, 1, timeZone);
        const end = endOfZonedDayUtc(zonedDayStartUtc(priorYear, 12, 31, timeZone), timeZone);
        return { start, end, labelYear: priorYear };
    }

    if (period === 'ytd') {
        const currentYmd = zonedYmd(now, timeZone);
        const priorYear = currentYmd.year - 1;
        const start = zonedDayStartUtc(priorYear, 1, 1, timeZone);
        const priorEndYmd = { year: priorYear, month: currentYmd.month, day: currentYmd.day };
        const end = endOfZonedDayUtc(zonedDayStartUtc(priorEndYmd.year, priorEndYmd.month, priorEndYmd.day, timeZone), timeZone);
        return { start, end, labelYear: priorYear };
    }

    if (period === 'month') {
        const ymd = zonedYmd(current.start, timeZone);
        const prevMonth = ymd.month === 1 ? { year: ymd.year - 1, month: 12 } : { year: ymd.year, month: ymd.month - 1 };
        const start = zonedDayStartUtc(prevMonth.year, prevMonth.month, 1, timeZone);
        const lastDay = new Date(Date.UTC(prevMonth.year, prevMonth.month, 0)).getUTCDate();
        const end = endOfZonedDayUtc(zonedDayStartUtc(prevMonth.year, prevMonth.month, lastDay, timeZone), timeZone);
        return { start, end, labelYear: prevMonth.year };
    }

    return {
        start: new Date(current.start.getTime() - spanMs),
        end: new Date(current.start.getTime() - 1),
    };
}

export function instantInBounds(instant: Date, bounds: { start: Date; end: Date }): boolean {
    const ms = instant.getTime();
    return ms >= bounds.start.getTime() && ms <= bounds.end.getTime();
}