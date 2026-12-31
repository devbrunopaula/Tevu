import type { DateRange, ReportFilters } from '@/lib/reports/types';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function isoDate(date: Date): string {
    const year = date.getUTCFullYear();
    const month = String(date.getUTCMonth() + 1).padStart(2, '0');
    const day = String(date.getUTCDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

export function parseIsoDate(value: string): Date {
    const [year, month, day] = value.split('-').map((part) => Number(part));
    return new Date(Date.UTC(year ?? 1970, (month ?? 1) - 1, day ?? 1));
}

export function addUtcDays(date: Date, days: number): Date {
    const copy = new Date(date.getTime());
    copy.setUTCDate(copy.getUTCDate() + days);
    return copy;
}

export function startOfUtcWeek(date: Date): Date {
    const copy = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
    const day = copy.getUTCDay();
    const offset = day === 0 ? 6 : day - 1;
    return addUtcDays(copy, -offset);
}

export function formatShortDate(iso: string): string {
    const date = parseIsoDate(iso);
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
}

export function formatLongDate(iso: string): string {
    const date = parseIsoDate(iso);
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
}

export function monthLabel(monthIndex: number): string {
    return MONTHS[monthIndex] ?? '';
}

function clampYearDate(year: number, month: number, day: number): Date {
    return new Date(Date.UTC(year, month, day));
}

export function rangeForFilters(filters: ReportFilters, now = new Date()): DateRange {
    const year = filters.year;
    const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    const inSelectedYear = today.getUTCFullYear() === year;
    const anchor = inSelectedYear ? today : clampYearDate(year, 11, 31);

    if (filters.period === 'custom' && filters.from && filters.to) {
        const startIso = filters.from <= filters.to ? filters.from : filters.to;
        const endIso = filters.from <= filters.to ? filters.to : filters.from;
        return { startIso, endIso, label: `${formatLongDate(startIso)} – ${formatLongDate(endIso)}` };
    }

    if (filters.period === 'week') {
        const start = startOfUtcWeek(anchor);
        const end = addUtcDays(start, 6);
        return {
            startIso: isoDate(start),
            endIso: isoDate(end),
            label: `Week of ${formatLongDate(isoDate(start))}`,
        };
    }

    if (filters.period === 'month') {
        const month = anchor.getUTCMonth();
        const start = clampYearDate(year, month, 1);
        const end = clampYearDate(year, month + 1, 0);
        return {
            startIso: isoDate(start),
            endIso: isoDate(end),
            label: `${start.toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })}`,
        };
    }

    if (filters.period === 'quarter') {
        const quarter = Math.floor(anchor.getUTCMonth() / 3);
        const start = clampYearDate(year, quarter * 3, 1);
        const end = clampYearDate(year, quarter * 3 + 3, 0);
        return {
            startIso: isoDate(start),
            endIso: isoDate(end),
            label: `Q${quarter + 1} ${year}`,
        };
    }

    return {
        startIso: `${year}-01-01`,
        endIso: `${year}-12-31`,
        label: String(year),
    };
}

export function previousYearRange(range: DateRange): DateRange {
    const start = parseIsoDate(range.startIso);
    const end = parseIsoDate(range.endIso);
    start.setUTCFullYear(start.getUTCFullYear() - 1);
    end.setUTCFullYear(end.getUTCFullYear() - 1);
    return {
        startIso: isoDate(start),
        endIso: isoDate(end),
        label: range.label,
    };
}

export function inRange(iso: string | null | undefined, range: DateRange): boolean {
    if (!iso) {
        return false;
    }
    const day = iso.slice(0, 10);
    return day >= range.startIso && day <= range.endIso;
}

export function weekBounds(weekStartIso: string): { startIso: string; endIso: string } {
    const start = startOfUtcWeek(parseIsoDate(weekStartIso));
    return { startIso: isoDate(start), endIso: isoDate(addUtcDays(start, 6)) };
}

export function defaultWeekStart(range: DateRange, week: string | null, latestLoadIso?: string | null): string {
    if (week) {
        return weekBounds(week).startIso;
    }
    const anchor = latestLoadIso && latestLoadIso >= range.startIso && latestLoadIso <= range.endIso ? latestLoadIso : range.endIso;
    return weekBounds(anchor).startIso;
}
