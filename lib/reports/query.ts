import {
    DEFAULT_SHEET_FOR_TAB,
    REPORT_PERIODS,
    REPORT_SHEETS,
    REPORT_TABS,
    TOP_LIMITS,
    TOP_METRICS,
    type ReportFilters,
    type ReportPeriod,
    type ReportSheet,
    type ReportTab,
    type TopLimit,
    type TopMetric,
} from '@/lib/reports/types';

function asTab(value: string | null): ReportTab {
    return (REPORT_TABS as readonly string[]).includes(value ?? '') ? (value as ReportTab) : 'overview';
}

function asSheet(value: string | null, tab: ReportTab): ReportSheet {
    if ((REPORT_SHEETS as readonly string[]).includes(value ?? '')) {
        return value as ReportSheet;
    }
    return DEFAULT_SHEET_FOR_TAB[tab];
}

function asPeriod(value: string | null): ReportPeriod {
    return (REPORT_PERIODS as readonly string[]).includes(value ?? '') ? (value as ReportPeriod) : 'year';
}

function asMetric(value: string | null): TopMetric {
    return (TOP_METRICS as readonly string[]).includes(value ?? '') ? (value as TopMetric) : 'revenue';
}

function asTop(value: string | null): TopLimit {
    if (value === 'all') {
        return 'all';
    }
    if (value === '10') {
        return 10;
    }
    return 5;
}

function asYear(value: string | null, fallback: number): number {
    const parsed = Number(value);
    if (Number.isInteger(parsed) && parsed >= 2000 && parsed <= 2100) {
        return parsed;
    }
    return fallback;
}

function asIsoDate(value: string | null): string | null {
    if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        return null;
    }
    return value;
}

export function parseReportFilters(search: URLSearchParams | Record<string, string | string[] | undefined>, now = new Date()): ReportFilters {
    const read = (key: string): string | null => {
        if (search instanceof URLSearchParams) {
            return search.get(key);
        }
        const raw = search[key];
        if (Array.isArray(raw)) {
            return raw[0] ?? null;
        }
        return raw ?? null;
    };
    const tab = asTab(read('tab'));
    return {
        tab,
        sheet: asSheet(read('sheet'), tab),
        period: asPeriod(read('period')),
        year: asYear(read('year'), now.getFullYear()),
        truck: read('truck')?.trim() || 'all',
        driver: read('driver')?.trim() || 'all',
        from: asIsoDate(read('from')),
        to: asIsoDate(read('to')),
        week: asIsoDate(read('week')),
        metric: asMetric(read('metric')),
        top: asTop(read('top')),
        customer: read('customer')?.trim() || 'all',
        lane: read('lane')?.trim() || 'all',
    };
}

export function reportFiltersToSearch(filters: ReportFilters): string {
    const params = new URLSearchParams();
    params.set('tab', filters.tab);
    params.set('sheet', filters.sheet);
    params.set('period', filters.period);
    params.set('year', String(filters.year));
    if (filters.truck !== 'all') {
        params.set('truck', filters.truck);
    }
    if (filters.driver !== 'all') {
        params.set('driver', filters.driver);
    }
    if (filters.period === 'custom' && filters.from) {
        params.set('from', filters.from);
    }
    if (filters.period === 'custom' && filters.to) {
        params.set('to', filters.to);
    }
    if (filters.week) {
        params.set('week', filters.week);
    }
    if (filters.metric !== 'revenue') {
        params.set('metric', filters.metric);
    }
    if (filters.top !== 5) {
        params.set('top', String(filters.top));
    }
    if (filters.customer !== 'all') {
        params.set('customer', filters.customer);
    }
    if (filters.lane !== 'all') {
        params.set('lane', filters.lane);
    }
    return params.toString();
}

export function reportsHref(filters: ReportFilters, patch: Partial<ReportFilters> = {}): string {
    const next = { ...filters, ...patch };
    if (patch.tab && patch.sheet == null) {
        next.sheet = DEFAULT_SHEET_FOR_TAB[patch.tab];
    }
    return `/reports?${reportFiltersToSearch(next)}`;
}
