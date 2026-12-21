'use client';

import IconFilter from '@/components/icon/icon-filter';
import IconSearch from '@/components/icon/icon-search';
import { LoadsFilterModal } from '@/components/loads/loads-filter-modal';
import { activeLoadsFilterCount, LOADS_TOOLBAR_DATE_PRESETS, LOADS_FILTER_DATE_LABELS, toolbarDateLabel, type LoadsAppliedFilters } from '@/lib/loads/filters';
import { LOAD_STATUSES, LOAD_STATUS_LABELS, type LoadStatus } from '@/lib/loads/dispatch';
import { LOADS_SEARCH_PLACEHOLDER } from '@/lib/loads/search';
import Link from 'next/link';
import type { AppRole } from '@/lib/auth/access';
import type { LoadsColumnVisibility, LoadsToggleableColumnId } from '@/lib/loads/column-visibility';
import { useState } from 'react';
import type { LoadsDatePreset } from '@/lib/loads/filters';

const COMPACT_SELECT_CLASS = 'form-select min-h-[44px] min-w-0 shrink-0';

export function LoadsToolbar({
    query,
    onQueryChange,
    filters,
    onFiltersChange,
    draftCount,
    role,
    columnVisibility,
    onColumnVisibilityChange,
    onResetTableColumns,
}: {
    query: string;
    onQueryChange: (value: string) => void;
    filters: LoadsAppliedFilters;
    onFiltersChange: (next: LoadsAppliedFilters) => void;
    draftCount: number;
    role?: AppRole | null;
    columnVisibility?: LoadsColumnVisibility;
    onColumnVisibilityChange?: (columnId: LoadsToggleableColumnId, visible: boolean) => void;
    onResetTableColumns?: () => void;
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
            <div className="loads-toolbar mb-4 min-w-0 max-w-full">
                <div className="loads-toolbar-inner">
                    <div className="loads-toolbar-search relative min-w-0">
                        <span className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-white-dark">
                            <IconSearch className="h-4.5 w-4.5" />
                        </span>
                        <input
                            type="search"
                            value={query}
                            onChange={(event) => onQueryChange(event.target.value)}
                            placeholder={LOADS_SEARCH_PLACEHOLDER}
                            aria-label="Search loads"
                            className="form-input w-full min-w-0 ps-10 pe-8"
                        />
                        {query ? (
                            <button type="button" className="absolute end-2 top-1/2 -translate-y-1/2 px-1 text-lg leading-none text-white-dark" aria-label="Clear search" onClick={() => onQueryChange('')}>
                                ×
                            </button>
                        ) : null}
                    </div>
                    <div className="loads-toolbar-secondary min-w-0">
                        <div className="loads-toolbar-selects min-w-0">
                            <label className="sr-only" htmlFor="loads-toolbar-date">
                                Date
                            </label>
                            <select
                                id="loads-toolbar-date"
                                className={`loads-toolbar-date ${COMPACT_SELECT_CLASS}`}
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
                            <select id="loads-toolbar-status" className={`loads-toolbar-status ${COMPACT_SELECT_CLASS}`} value={filters.status} onChange={(event) => setStatus(event.target.value === 'all' ? 'all' : (event.target.value as LoadStatus))}>
                                <option value="all">All Statuses</option>
                                {LOAD_STATUSES.map((item) => (
                                    <option key={item} value={item}>
                                        {LOAD_STATUS_LABELS[item]}
                                    </option>
                                ))}
                            </select>
                        </div>
                        <div className="loads-toolbar-actions min-w-0">
                            {draftCount > 0 ? (
                                <Link
                                    href="/loads/import"
                                    className="loads-toolbar-drafts inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full border border-[#e2a03f]/40 bg-[#fff8eb] px-3 text-sm font-semibold text-[#b45309] shadow-none hover:bg-[#fff1d6] dark:border-warning/35 dark:bg-warning/10 dark:text-warning max-[499px]:flex-1 sm:px-4"
                                >
                                    Drafts
                                    <span className="flex h-5 min-w-[1.25rem] items-center justify-center rounded-full bg-[#e2a03f] px-1 text-xs font-bold text-white">{draftCount}</span>
                                </Link>
                            ) : null}
                            <button type="button" className="loads-toolbar-filter btn btn-outline-primary relative min-h-[44px] shrink-0 whitespace-nowrap max-[499px]:flex-1" onClick={() => setFilterOpen(true)}>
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
            </div>
            <LoadsFilterModal
                open={filterOpen}
                applied={filters}
                onClose={() => setFilterOpen(false)}
                onApply={onFiltersChange}
                role={role ?? null}
                columnVisibility={columnVisibility}
                onColumnVisibilityChange={onColumnVisibilityChange}
                onResetTableColumns={onResetTableColumns}
            />
        </>
    );
}