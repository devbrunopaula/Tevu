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
import { useRef, useState, type ReactNode } from 'react';
import type { LoadsDatePreset } from '@/lib/loads/filters';

const COMPACT_SELECT_CLASS = 'form-select min-h-[38px] min-w-0 shrink-0';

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
    deleteAction,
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
    deleteAction?: ReactNode;
}) {
    const [filterOpen, setFilterOpen] = useState(false);
    const filterButtonRef = useRef<HTMLButtonElement>(null);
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
                        <input
                            type="search"
                            value={query}
                            onChange={(event) => onQueryChange(event.target.value)}
                            placeholder={LOADS_SEARCH_PLACEHOLDER}
                            aria-label="Search loads"
                            className="form-input h-[38px] w-full min-w-0 pe-10"
                        />
                        <span className="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 text-[#888ea8]">
                            <IconSearch className="h-4 w-4" />
                        </span>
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
                            {deleteAction}
                            {draftCount > 0 ? (
                                <Link
                                    href="/loads/create"
                                    className="loads-toolbar-drafts inline-flex h-[38px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-[6px] border border-[#e2a03f] bg-[#fff9ed] px-3 text-sm font-semibold text-[#e2a03f] shadow-none hover:bg-[#fff4dc]"
                                >
                                    Drafts
                                    <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-[#e2a03f] px-1 text-[11px] font-bold text-white">{draftCount}</span>
                                </Link>
                            ) : null}
                            <button
                                ref={filterButtonRef}
                                type="button"
                                className={`loads-toolbar-filter btn btn-outline-primary relative h-[38px] shrink-0 whitespace-nowrap ${
                                    filterOpen ? '!border-[#4361ee] !bg-[#eaf1ff] dark:!border-[#7c93ff]/50 dark:!bg-primary/20 dark:!text-[#7c93ff]' : ''
                                }`}
                                onClick={() => setFilterOpen((open) => !open)}
                                aria-expanded={filterOpen}
                            >
                                <IconFilter className="h-4 w-4 ltr:mr-2 rtl:ml-2" />
                                Filter
                                {filterCount > 0 ? (
                                    <span className="absolute -end-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1 text-xs font-bold text-white">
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
                anchorRef={filterButtonRef}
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
