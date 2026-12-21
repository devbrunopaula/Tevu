'use client';

import IconFilter from '@/components/icon/icon-filter';
import IconSearch from '@/components/icon/icon-search';
import { LoadsFilterModal } from '@/components/loads/loads-filter-modal';
import { activeLoadsFilterCount, LOADS_TOOLBAR_DATE_PRESETS, LOADS_FILTER_DATE_LABELS, toolbarDateLabel, type LoadsAppliedFilters } from '@/lib/loads/filters';
import { LOAD_STATUSES, LOAD_STATUS_LABELS, type LoadStatus } from '@/lib/loads/dispatch';
import { LOADS_SEARCH_PLACEHOLDER } from '@/lib/loads/search';
import Link from 'next/link';
import { useState } from 'react';
import type { LoadsDatePreset } from '@/lib/loads/filters';

export function LoadsToolbar({
    query,
    onQueryChange,
    filters,
    onFiltersChange,
    draftCount,
}: {
    query: string;
    onQueryChange: (value: string) => void;
    filters: LoadsAppliedFilters;
    onFiltersChange: (next: LoadsAppliedFilters) => void;
    draftCount: number;
}) {
    const [filterOpen, setFilterOpen] = useState(false);
    const filterCount = activeLoadsFilterCount(filters);

    const setToolbarDate = (preset: LoadsDatePreset) => {
        onFiltersChange({ ...filters, datePreset: preset, customFrom: null, customTo: null });
    };

    const setStatus = (status: LoadStatus | 'all') => {
        onFiltersChange({ ...filters, status });
    };

    return (
        <>
            <div className="mb-4 flex flex-col gap-3">
                <div className="relative w-full">
                    <span className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-white-dark">
                        <IconSearch className="h-4.5 w-4.5" />
                    </span>
                    <input
                        type="search"
                        value={query}
                        onChange={(event) => onQueryChange(event.target.value)}
                        placeholder={LOADS_SEARCH_PLACEHOLDER}
                        aria-label="Search loads"
                        className="form-input w-full ps-10 pe-8"
                    />
                    {query ? (
                        <button type="button" className="absolute end-2 top-1/2 -translate-y-1/2 px-1 text-lg leading-none text-white-dark" aria-label="Clear search" onClick={() => onQueryChange('')}>
                            ×
                        </button>
                    ) : null}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <label className="sr-only" htmlFor="loads-toolbar-date">
                        Date
                    </label>
                    <select
                        id="loads-toolbar-date"
                        className="form-select min-h-[44px] w-full min-w-0 flex-1 sm:w-auto sm:min-w-[9rem] sm:flex-none"
                        value={filters.datePreset}
                        onChange={(event) => setToolbarDate(event.target.value as LoadsDatePreset)}
                    >
                        {LOADS_TOOLBAR_DATE_PRESETS.map((preset) => (
                            <option key={preset} value={preset}>
                                {LOADS_FILTER_DATE_LABELS[preset]}
                            </option>
                        ))}
                        {filters.datePreset === 'this_quarter' || filters.datePreset === 'custom' ? (
                            <option value={filters.datePreset}>{toolbarDateLabel(filters.datePreset)}</option>
                        ) : null}
                    </select>
                    <label className="sr-only" htmlFor="loads-toolbar-status">
                        Status
                    </label>
                    <select
                        id="loads-toolbar-status"
                        className="form-select min-h-[44px] w-full min-w-0 flex-1 sm:w-auto sm:min-w-[9.5rem] sm:flex-none"
                        value={filters.status}
                        onChange={(event) => setStatus(event.target.value === 'all' ? 'all' : (event.target.value as LoadStatus))}
                    >
                        <option value="all">All Statuses</option>
                        {LOAD_STATUSES.map((item) => (
                            <option key={item} value={item}>
                                {LOAD_STATUS_LABELS[item]}
                            </option>
                        ))}
                    </select>
                    <div className="flex w-full items-center gap-2 sm:ml-auto sm:w-auto">
                        {draftCount > 0 ? (
                            <Link
                                href="/loads/import"
                                className="btn min-h-[44px] flex-1 border-0 bg-warning/15 px-4 font-semibold text-[#b45309] hover:bg-warning/25 dark:bg-warning/20 dark:text-warning sm:flex-none"
                            >
                                Drafts
                                <span className="badge bg-primary ml-2 text-white">{draftCount}</span>
                            </Link>
                        ) : null}
                        <button type="button" className="btn btn-outline-primary relative min-h-[44px] flex-1 sm:flex-none" onClick={() => setFilterOpen(true)}>
                            <IconFilter className="ltr:mr-2 rtl:ml-2" />
                            Filter
                            {filterCount > 0 ? (
                                <span className="absolute -end-1.5 -top-1.5 flex h-5 min-w-[1.25rem] items-center justify-center rounded-full bg-primary px-1 text-xs font-bold text-white">
                                    {filterCount}
                                </span>
                            ) : null}
                        </button>
                    </div>
                </div>
            </div>
            <LoadsFilterModal open={filterOpen} applied={filters} onClose={() => setFilterOpen(false)} onApply={onFiltersChange} />
        </>
    );
}