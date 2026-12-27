/** Loads table filter model (no dispatch imports — avoids circular modules). */

export const LOAD_FILTER_STATUSES = ['booked', 'picked_up', 'in_route', 'delivered', 'settled'] as const;
export type LoadFilterStatus = (typeof LOAD_FILTER_STATUSES)[number];

export type LoadsDatePreset =
    | 'all'
    | 'week'
    | 'last_week'
    | 'month'
    | 'last_month'
    | 'this_quarter'
    | 'ytd'
    | 'custom';

export type LoadsSortOrder = 'newest' | 'oldest';

export type LoadsAppliedFilters = {
    sortOrder: LoadsSortOrder;
    datePreset: LoadsDatePreset;
    customFrom: string | null;
    customTo: string | null;
    status: LoadFilterStatus | 'all';
};

export const DEFAULT_LOADS_APPLIED_FILTERS: LoadsAppliedFilters = {
    sortOrder: 'newest',
    datePreset: 'month',
    customFrom: null,
    customTo: null,
    status: 'all',
};

export const LOADS_FILTER_DATE_PRESETS: LoadsDatePreset[] = [
    'all',
    'week',
    'last_week',
    'month',
    'last_month',
    'this_quarter',
    'ytd',
    'custom',
];

/** Filter modal pills per Figma 4480:21748 (no This Quarter). */
export const LOADS_FILTER_MODAL_DATE_PRESETS: LoadsDatePreset[] = [
    'all',
    'week',
    'last_week',
    'month',
    'last_month',
    'ytd',
    'custom',
];

export const LOADS_FILTER_DATE_LABELS: Record<LoadsDatePreset, string> = {
    all: 'All',
    week: 'This Week',
    last_week: 'Last Week',
    month: 'This Month',
    last_month: 'Last Month',
    this_quarter: 'This Quarter',
    ytd: 'Year to Date',
    custom: 'Custom',
};

export const LOADS_TOOLBAR_DATE_PRESETS: LoadsDatePreset[] = ['week', 'last_week', 'month', 'last_month', 'ytd', 'all'];