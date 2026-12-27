import {
    DEFAULT_LOADS_APPLIED_FILTERS,
    LOADS_FILTER_DATE_LABELS,
    LOADS_FILTER_DATE_PRESETS,
    LOADS_FILTER_MODAL_DATE_PRESETS,
    LOADS_TOOLBAR_DATE_PRESETS,
    type LoadsAppliedFilters,
    type LoadsDatePreset,
    type LoadsSortOrder,
} from '@/lib/loads/filter-types';
import { loadsInDatePreset } from '@/lib/loads/dispatch';
import type { SortDirection } from '@/lib/loads/dispatch';

export type { LoadsAppliedFilters, LoadsDatePreset, LoadsSortOrder } from '@/lib/loads/filter-types';
export {
    DEFAULT_LOADS_APPLIED_FILTERS,
    LOADS_FILTER_DATE_LABELS,
    LOADS_FILTER_DATE_PRESETS,
    LOADS_FILTER_MODAL_DATE_PRESETS,
    LOADS_TOOLBAR_DATE_PRESETS,
    loadsInDatePreset,
};

export function sortDirectionForLoadsOrder(order: LoadsSortOrder): SortDirection {
    return order === 'newest' ? 'desc' : 'asc';
}

export function validateCustomDateRange(from: string | null, to: string | null): string | null {
    if (from && !/^\d{4}-\d{2}-\d{2}$/.test(from)) {
        return 'Choose a valid From date.';
    }
    if (to && !/^\d{4}-\d{2}-\d{2}$/.test(to)) {
        return 'Choose a valid To date.';
    }
    if (from && to && from > to) {
        return 'From date cannot be after To date.';
    }
    return null;
}

export function activeLoadsFilterCount(current: LoadsAppliedFilters): number {
    let count = 0;
    if (current.sortOrder !== DEFAULT_LOADS_APPLIED_FILTERS.sortOrder) {
        count += 1;
    }
    if (current.datePreset !== DEFAULT_LOADS_APPLIED_FILTERS.datePreset) {
        count += 1;
    }
    if (current.status !== DEFAULT_LOADS_APPLIED_FILTERS.status) {
        count += 1;
    }
    return count;
}

export function toolbarDateLabel(preset: LoadsDatePreset): string {
    return LOADS_FILTER_DATE_LABELS[preset];
}