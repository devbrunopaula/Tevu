'use client';

import { deleteLoads } from '@/app/(defaults)/loads/actions';
import IconTrashLines from '@/components/icon/icon-trash-lines';
import DeleteLoadsConfirmModal, { type DeleteLoadsConfirmState } from '@/components/loads/delete-loads-confirm-modal';
import DispatchKpiCards from '@/components/loads/dispatch-kpi-cards';
import { LoadStatusBadge, LoadStatusBar } from '@/components/loads/load-workflow';
import { LoadsToolbar } from '@/components/loads/loads-toolbar';
import { DEFAULT_LOADS_APPLIED_FILTERS, sortDirectionForLoadsOrder, type LoadsAppliedFilters } from '@/lib/loads/filters';
import { readImportDraftCount } from '@/lib/loads/import-drafts';
import { toast } from '@/lib/ui/toast';
import { CityStateNowrap, LoadRouteNowrap } from '@/components/loads/load-route-text';
import {
    DISPATCH_COLUMN_ALIGN,
    DISPATCH_COLUMN_LABELS,
    agentLabel,
    dispatchBoardLabel,
    driverLabel,
    filterDispatchTableWithFilters,
    nextSort,
    compareDispatchColumn,
    sortDispatchLoads,
    type DispatchColumn,
    type DispatchLoad,
    type SortDirection,
} from '@/lib/loads/dispatch';
import { DEFAULT_WEEK_DEFINITION, type WeekDefinition } from '@/lib/account/week-definition';
import { attachLoadsListRealtime } from '@/lib/loads/realtime';
import { roundRpm } from '@/lib/ratecon-parser';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';
import { MantineProvider, createTheme } from '@mantine/core';
import '@mantine/core/styles.layer.css';
import { DataTable, type DataTableSortStatus } from 'mantine-datatable';
import 'mantine-datatable/styles.layer.css';
import { ResizableColumnHeader } from '@/components/table/resizable-column-header';
import { useFillTableColumnWidths } from '@/hooks/use-fill-table-column-widths';
import { useLoadsDispatchTablePreferences } from '@/hooks/use-loads-dispatch-table-preferences';
import { dispatchColumnWidthForBucket } from '@/lib/loads/resizable-table-columns';
import { filledTableLayoutMode, tableColumnWidthStyle } from '@/lib/table/fill-table-column-layout';
import type { AppRole } from '@/lib/auth/access';
import { canSeeLoadsFinancialColumns } from '@/lib/loads/navigation';
import { useRouter } from 'next/navigation';
import { useBodyDarkMantineScheme } from '@/hooks/use-body-dark-mantine-scheme';
import { useCallback, useEffect, useMemo, useState } from 'react';

const stopRowNav = (event: React.MouseEvent | React.KeyboardEvent) => {
    event.stopPropagation();
};

/** Mantine theme aligned with Vristo primary (#4361ee) for DataTable checkboxes and borders. */
const dispatchMantineTheme = createTheme({
    primaryColor: 'vristo',
    colors: {
        vristo: ['#eaf1ff', '#d4e2ff', '#a8c4ff', '#7ca5ff', '#5087ff', '#4361ee', '#3b56d6', '#3149b8', '#283c9a', '#1f2f7c'],
    },
});

const DispatchBoard = ({
    loads,
    tenantId,
    userId,
    weekDefinition = DEFAULT_WEEK_DEFINITION,
    canDeleteLoads,
    role,
    savedDraftCount = 0,
    initialStateFilter = null,
    initialStateMode = 'pickup',
}: {
    loads: DispatchLoad[];
    tenantId: string;
    userId: string;
    weekDefinition?: WeekDefinition;
    canDeleteLoads: boolean;
    role: AppRole;
    savedDraftCount?: number;
    initialStateFilter?: string | null;
    initialStateMode?: 'pickup' | 'delivery';
}) => {
    const router = useRouter();
    const [rows, setRows] = useState(loads);
    const [query, setQuery] = useState('');
    const [filters, setFilters] = useState<LoadsAppliedFilters>(DEFAULT_LOADS_APPLIED_FILTERS);
    const [sort, setSort] = useState<{ column: DispatchColumn; direction: SortDirection }>({ column: 'delivery', direction: 'desc' });
    const [draftCount, setDraftCount] = useState(savedDraftCount);
    const [error, setError] = useState<string | null>(null);
    const [selectedRecords, setSelectedRecords] = useState<DispatchLoad[]>([]);
    const [deletePrompt, setDeletePrompt] = useState<DeleteLoadsConfirmState | null>(null);
    const [deletePending, setDeletePending] = useState(false);
    const mantineScheme = useBodyDarkMantineScheme();
    const now = useMemo(() => new Date(), []);

    useEffect(() => {
        setRows(loads);
    }, [loads]);

    useEffect(() => {
        const syncDrafts = () => setDraftCount(savedDraftCount + readImportDraftCount(tenantId));
        syncDrafts();
        window.addEventListener('storage', syncDrafts);
        window.addEventListener('tevu:loads-draft', syncDrafts);
        return () => {
            window.removeEventListener('storage', syncDrafts);
            window.removeEventListener('tevu:loads-draft', syncDrafts);
        };
    }, [tenantId, savedDraftCount]);

    useEffect(() => {
        setSelectedRecords((current) => current.filter((row) => rows.some((item) => item.id === row.id)));
    }, [rows]);

    useEffect(() => {
        if (!tenantId || !userId) {
            return;
        }
        return attachLoadsListRealtime({
            supabase: createBrowserSupabaseClient(),
            userId,
            tenantId,
            onRefresh: () => {
                router.refresh();
            },
        });
    }, [router, tenantId, userId]);

    const visible = useMemo(() => {
        const filtered = filterDispatchTableWithFilters(rows, { filters, now, query, weekDef: weekDefinition }).filter((load) => {
            const state = initialStateFilter?.trim().toUpperCase();
            if (!state) {
                return true;
            }
            const value = initialStateMode === 'delivery' ? load.destinationState : load.originState;
            return (value ?? '').trim().toUpperCase() === state;
        });
        const dateDirection = sortDirectionForLoadsOrder(filters.sortOrder);
        if (sort.column === 'delivery') {
            return sortDispatchLoads(filtered, 'delivery', dateDirection);
        }
        return sortDispatchLoads(filtered, sort.column, sort.direction);
    }, [rows, filters, now, query, sort, weekDefinition, initialStateFilter, initialStateMode]);

    const openLoad = (id: string) => {
        router.push(`/loads/${id}`);
    };

    const removeRows = useCallback((ids: string[]) => {
        const idSet = new Set(ids);
        setRows((current) => current.filter((row) => !idSet.has(row.id)));
        setSelectedRecords((current) => current.filter((row) => !idSet.has(row.id)));
    }, []);

    const openSingleDelete = (load: DispatchLoad) => {
        if (!canDeleteLoads) {
            return;
        }
        setDeletePrompt({ kind: 'single', id: load.id, freightBill: load.loadNumber });
    };

    const openBulkDelete = () => {
        if (!canDeleteLoads || selectedRecords.length === 0) {
            return;
        }
        setDeletePrompt({ kind: 'bulk', ids: selectedRecords.map((row) => row.id) });
    };

    const confirmDelete = async () => {
        if (!deletePrompt || deletePending) {
            return;
        }
        const ids = deletePrompt.kind === 'bulk' ? deletePrompt.ids : [deletePrompt.id];
        setDeletePending(true);
        setError(null);
        try {
            const result = await deleteLoads(ids);
            if (!result.ok) {
                setError(result.error);
                toast.error(result.error);
                return;
            }
            removeRows(result.ids);
            if (result.deleted < ids.length) {
                const message = 'Some loads could not be deleted.';
                setError(message);
                toast.error(message);
            } else {
                toast.success(result.deleted === 1 ? 'Load deleted' : 'Loads deleted');
            }
            setDeletePrompt(null);
            router.refresh();
        } catch {
            const message = 'Could not delete those loads.';
            setError(message);
            toast.error(message);
        } finally {
            setDeletePending(false);
        }
    };

    const sortStatus: DataTableSortStatus<DispatchLoad> = {
        columnAccessor: sort.column,
        direction: sort.direction,
    };

    const {
        getWidth,
        beginResize,
        onResizeDoubleClick,
        activeResizeColumnId,
        resizableColumnIds,
        visibility: columnVisibility,
        setColumnVisible,
        isColumnVisible,
        resetTableColumns,
        bucket: widthBucket,
        isCustom: widthsCustom,
    } = useLoadsDispatchTablePreferences({ userId, tenantId, role });

    const sizedDispatchColumns = useMemo(
        () =>
            (['freightBill', 'status', 'agent', 'driver', 'dispatch', 'pickup', 'delivery', 'rpm'] as const).filter((key) => isColumnVisible(key)),
        [isColumnVisible],
    );

    const baseTableWidths = useMemo(() => {
        const out: Record<string, number> = {};
        for (const key of sizedDispatchColumns) {
            out[key] = resizableColumnIds.has(key) ? getWidth(key) : dispatchColumnWidthForBucket(key, widthBucket);
        }
        return out;
    }, [getWidth, resizableColumnIds, sizedDispatchColumns, widthBucket]);

    const { containerRef: tableContainerRef, filledWidths: filledTableWidths, fillToContainer } = useFillTableColumnWidths(
        baseTableWidths,
        sizedDispatchColumns,
        widthBucket === 'desktop' && !widthsCustom,
        undefined,
        widthBucket === 'tablet' && !widthsCustom,
    );

    const columnPixelWidth = (key: DispatchColumn) => filledTableWidths[key] ?? (resizableColumnIds.has(key) ? getWidth(key) : dispatchColumnWidthForBucket(key, widthBucket));
    const filledColumnSum = useMemo(
        () => sizedDispatchColumns.reduce((total, key) => total + columnPixelWidth(key), 0),
        [columnPixelWidth, sizedDispatchColumns],
    );
    const columnWidthLayout = filledTableLayoutMode(fillToContainer);
    const dataTableColumnWidth = (key: DispatchColumn) => {
        const px = columnPixelWidth(key);
        if (columnWidthLayout === 'percent') {
            return `${(px / filledColumnSum) * 100}%`;
        }
        return px;
    };

    const columns = useMemo(() => {
        const col = (key: DispatchColumn) => {
            if (resizableColumnIds.has(key)) {
                return (
                    <ResizableColumnHeader
                        label={DISPATCH_COLUMN_LABELS[key]}
                        resizable
                        active={activeResizeColumnId === key}
                        onResizePointerDown={(event) => beginResize(key, event)}
                        onResizeDoubleClick={onResizeDoubleClick}
                    />
                );
            }
            return DISPATCH_COLUMN_LABELS[key];
        };
        const align = (key: DispatchColumn) => DISPATCH_COLUMN_ALIGN[key];
        const width = (key: DispatchColumn) => dataTableColumnWidth(key);
        const sortFn = (key: DispatchColumn) => (left: DispatchLoad, right: DispatchLoad) => compareDispatchColumn(left, right, key, sort.direction);
        const defs = [
            {
                accessor: 'freightBill' as const,
                title: col('freightBill'),
                width: width('freightBill'),
                sortable: true,
                sortFn: sortFn('freightBill'),
                textAlign: align('freightBill'),
                render: (load: DispatchLoad) => (
                    <div className="flex items-center gap-2 whitespace-nowrap">
                        <LoadStatusBar status={load.status} />
                        <span className="font-bold text-[#0e1726] dark:text-white-light">{load.loadNumber || '—'}</span>
                    </div>
                ),
            },
            {
                accessor: 'status' as const,
                title: col('status'),
                width: width('status'),
                sortable: true,
                sortFn: sortFn('status'),
                textAlign: align('status'),
                titleClassName: '!text-center',
                cellsClassName: '!text-center',
                render: (load: DispatchLoad) => <LoadStatusBadge status={load.status} />,
            },
            {
                accessor: 'agent' as const,
                title: col('agent'),
                width: width('agent'),
                sortable: true,
                sortFn: sortFn('agent'),
                textAlign: align('agent'),
                titleClassName: '!text-center',
                cellsClassName: '!text-center',
                render: (load: DispatchLoad) => (
                    <span className="whitespace-nowrap font-semibold text-black dark:text-white-light">{agentLabel(load.agentCode)}</span>
                ),
            },
            {
                accessor: 'driver' as const,
                title: col('driver'),
                width: width('driver'),
                sortable: true,
                sortFn: sortFn('driver'),
                textAlign: align('driver'),
                cellsClassName: 'whitespace-nowrap',
                render: (load: DispatchLoad) => (
                    <span className="whitespace-nowrap font-semibold text-black dark:text-white-light">{driverLabel(load.driverName)}</span>
                ),
            },
            {
                accessor: 'dispatch' as const,
                title: col('dispatch'),
                width: width('dispatch'),
                sortable: true,
                sortFn: sortFn('dispatch'),
                textAlign: align('dispatch'),
                titleClassName: '!text-center',
                cellsClassName: '!text-center',
                render: (load: DispatchLoad) => (
                    <span className="whitespace-nowrap text-[13px] font-semibold text-[#0e1726] dark:text-white-light">{dispatchBoardLabel(load)}</span>
                ),
            },
            {
                accessor: 'pickup' as const,
                title: col('pickup'),
                width: width('pickup'),
                sortable: true,
                sortFn: sortFn('pickup'),
                textAlign: align('pickup'),
                render: (load: DispatchLoad) => <CityStateNowrap city={load.originCity} state={load.originState} className="font-semibold text-[#0e1726] dark:text-white-light" />,
            },
            {
                accessor: 'delivery' as const,
                title: col('delivery'),
                width: width('delivery'),
                sortable: true,
                sortFn: sortFn('delivery'),
                textAlign: align('delivery'),
                render: (load: DispatchLoad) => (
                    <CityStateNowrap city={load.destinationCity} state={load.destinationState} className="font-semibold text-[#0e1726] dark:text-white-light" />
                ),
            },
            {
                accessor: 'rpm' as const,
                title: col('rpm'),
                width: width('rpm'),
                sortable: true,
                sortFn: sortFn('rpm'),
                textAlign: align('rpm'),
                render: (load: DispatchLoad) => <span className="text-[13px] font-semibold text-[#0e1726] dark:text-white-light">{formatRpmPlain(load.rpm)}</span>,
            },
            {
                accessor: 'actions' as const,
                title: 'Actions',
                width: 72,
                sortable: false,
                textAlign: 'center' as const,
                render: (load: DispatchLoad) =>
                    canDeleteLoads ? (
                        <button
                            type="button"
                            className="inline-flex items-center p-1 text-[#e7515a] hover:text-danger disabled:cursor-not-allowed disabled:opacity-40"
                            disabled={deletePending}
                            aria-label="Delete load"
                            onClick={(event) => {
                                stopRowNav(event);
                                openSingleDelete(load);
                            }}
                        >
                            <IconTrashLines className="h-4 w-4" />
                        </button>
                    ) : (
                        <span className="text-white-dark">—</span>
                    ),
            },
        ];
        return defs.filter((column) => column.accessor === 'actions' || column.accessor === 'dispatch' || isColumnVisible(column.accessor as DispatchColumn));
    }, [
        activeResizeColumnId,
        beginResize,
        canDeleteLoads,
        dataTableColumnWidth,
        deletePending,
        isColumnVisible,
        onResizeDoubleClick,
        openSingleDelete,
        resizableColumnIds,
        sort.direction,
    ]);

    const selectedCount = selectedRecords.length;
    const bulkTrashDisabled = selectedCount === 0 || !canDeleteLoads || deletePending;
    const bulkTrashLabel = selectedCount > 0 ? `Delete selected loads (${selectedCount})` : 'Delete selected loads';

    return (
        <div>
            <DispatchKpiCards loads={rows} weekDefinition={weekDefinition} now={now} />
            <div className="panel !p-3 md:!p-4 xl:!p-5">
                <LoadsToolbar
                    query={query}
                    onQueryChange={setQuery}
                    filters={filters}
                    onFiltersChange={setFilters}
                    draftCount={draftCount}
                    role={role}
                    columnVisibility={columnVisibility}
                    onColumnVisibilityChange={setColumnVisible}
                    onResetTableColumns={resetTableColumns}
                    deleteAction={
                        <button
                            type="button"
                            data-loads-toolbar-action="delete-selected"
                            className="loads-toolbar-delete inline-flex h-10 w-10 items-center justify-center text-[#e7515a] hover:text-danger disabled:cursor-not-allowed disabled:opacity-40 md:h-8 md:w-8"
                            disabled={bulkTrashDisabled}
                            aria-label={bulkTrashLabel}
                            onClick={openBulkDelete}
                        >
                            <IconTrashLines className="h-4 w-4 shrink-0" />
                            {selectedCount > 0 ? (
                                <span className="sr-only">{selectedCount}</span>
                            ) : null}
                        </button>
                    }
                />
                {error ? (
                    <p className="mb-3 text-sm font-semibold text-danger" role="alert">
                        {error}
                    </p>
                ) : null}
                {visible.length === 0 ? (
                    <p className="text-sm text-white-dark">{rows.length === 0 ? 'No loads yet. Use + New Load to import a rate confirmation.' : 'No loads match these filters.'}</p>
                ) : (
                    <>
                        <div className="space-y-4 md:hidden">
                            {visible.map((load) => (
                                <article
                                    key={load.id}
                                    className="cursor-pointer rounded-md border border-white-light p-4 dark:border-[#17263c]"
                                    onClick={() => openLoad(load.id)}
                                    onKeyDown={(event) => {
                                        if (event.target !== event.currentTarget) {
                                            return;
                                        }
                                        if (event.key === 'Enter') {
                                            openLoad(load.id);
                                        }
                                    }}
                                    tabIndex={0}
                                >
                                    <LoadSummary
                                        load={load}
                                        selected={selectedRecords.some((row) => row.id === load.id)}
                                        showFinancials={canSeeLoadsFinancialColumns(role)}
                                        canDelete={canDeleteLoads}
                                        deletePending={deletePending}
                                        onToggle={() => {
                                            setSelectedRecords((current) =>
                                                current.some((row) => row.id === load.id) ? current.filter((row) => row.id !== load.id) : [...current, load],
                                            );
                                        }}
                                        onDelete={() => openSingleDelete(load)}
                                    />
                                </article>
                            ))}
                        </div>
                        <div ref={tableContainerRef} className="loads-dispatch-datatable datatables hidden min-w-0 w-full overflow-x-auto md:block">
                            <MantineProvider theme={dispatchMantineTheme} forceColorScheme={mantineScheme}>
                                <DataTable
                                    highlightOnHover
                                    withTableBorder={false}
                                    borderRadius="md"
                                    minHeight={200}
                                    idAccessor="id"
                                    records={visible}
                                    columns={columns}
                                    sortStatus={sortStatus}
                                    onSortStatusChange={(next) => {
                                        if (next.columnAccessor === 'actions') {
                                            return;
                                        }
                                        setSort((current) => nextSort(current, next.columnAccessor as DispatchColumn));
                                    }}
                                    selectedRecords={selectedRecords}
                                    onSelectedRecordsChange={setSelectedRecords}
                                    selectionCheckboxProps={{ size: 'xs' }}
                                    allRecordsSelectionCheckboxProps={{ 'aria-label': 'Select all loads' }}
                                    getRecordSelectionCheckboxProps={(load) => ({ 'aria-label': `Select ${load.loadNumber || 'load'}` })}
                                    onRowClick={({ record }) => openLoad(record.id)}
                                    rowClassName="cursor-pointer"
                                    fetching={false}
                                    noRecordsText="No loads match these filters."
                                    classNames={{
                                        header: '!bg-[#f6f8fa] dark:!bg-[#1a2941]',
                                    }}
                                />
                            </MantineProvider>
                        </div>
                    </>
                )}
            </div>
            <DeleteLoadsConfirmModal
                state={deletePrompt}
                pending={deletePending}
                onClose={() => {
                    if (!deletePending) {
                        setDeletePrompt(null);
                    }
                }}
                onConfirm={() => void confirmDelete()}
            />
        </div>
    );
};

function formatRpmPlain(rpm: number | null): string {
    if (rpm == null || !Number.isFinite(rpm)) {
        return '—';
    }
    return `$${roundRpm(rpm).toFixed(2)}`;
}

function LoadSummary({
    load,
    selected,
    showFinancials,
    canDelete,
    deletePending,
    onToggle,
    onDelete,
}: {
    load: DispatchLoad;
    selected: boolean;
    showFinancials: boolean;
    canDelete: boolean;
    deletePending: boolean;
    onToggle: () => void;
    onDelete: () => void;
}) {
    return (
        <div className="relative ps-3">
            <span className="absolute left-0 top-1">
                <LoadStatusBar status={load.status} />
            </span>
            <div className="flex items-start gap-2">
                <input
                    type="checkbox"
                    className="form-checkbox mt-0.5 h-4 w-4 shrink-0"
                    checked={selected}
                    aria-label={`Select ${load.loadNumber || 'load'}`}
                    onClick={stopRowNav}
                    onChange={onToggle}
                />
                <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                        <p className="font-bold text-[#0e1726] dark:text-white-light">{load.loadNumber || '—'}</p>
                        <LoadStatusBadge status={load.status} />
                    </div>
                    <p className="mt-2 text-sm font-semibold text-[#0e1726] dark:text-white-light">
                        <LoadRouteNowrap
                            originCity={load.originCity}
                            originState={load.originState}
                            destinationCity={load.destinationCity}
                            destinationState={load.destinationState}
                        />
                    </p>
                    <p className="mt-1 text-xs text-[#888ea8]">
                        Agent {agentLabel(load.agentCode)} · {driverLabel(load.driverName)}
                    </p>
                    <div className="mt-1 flex items-center justify-between gap-2">
                        {showFinancials ? <span className="text-xs font-semibold text-primary">RPM {formatRpmPlain(load.rpm)}</span> : <span />}
                        {canDelete ? (
                            <button
                                type="button"
                                className="text-[#e7515a] disabled:opacity-40"
                                aria-label="Delete load"
                                disabled={deletePending}
                                onClick={(event) => {
                                    stopRowNav(event);
                                    onDelete();
                                }}
                            >
                                <IconTrashLines className="h-4 w-4" />
                            </button>
                        ) : null}
                    </div>
                </div>
            </div>
        </div>
    );
}

export default DispatchBoard;