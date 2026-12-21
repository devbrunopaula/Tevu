'use client';

import { createLoadDocumentUrl, deleteLoads, updateLoadWorkflow } from '@/app/(defaults)/loads/actions';
import Dropdown from '@/components/dropdown';
import IconCircleCheck from '@/components/icon/icon-circle-check';
import IconDownload from '@/components/icon/icon-download';
import IconHorizontalDots from '@/components/icon/icon-horizontal-dots';
import IconInfoTriangle from '@/components/icon/icon-info-triangle';
import IconPencil from '@/components/icon/icon-pencil';
import IconShare from '@/components/icon/icon-share';
import IconTrashLines from '@/components/icon/icon-trash-lines';
import DeleteLoadsConfirmModal, { type DeleteLoadsConfirmState } from '@/components/loads/delete-loads-confirm-modal';
import DispatchKpiCards from '@/components/loads/dispatch-kpi-cards';
import { LoadsToolbar } from '@/components/loads/loads-toolbar';
import { DEFAULT_LOADS_APPLIED_FILTERS, sortDirectionForLoadsOrder, type LoadsAppliedFilters } from '@/lib/loads/filters';
import { readImportDraftCount } from '@/lib/loads/import-drafts';
import { DispatchToggle, StatusHoverSelect } from '@/components/loads/load-workflow';
import { LoadRouteNowrap } from '@/components/loads/load-route-text';
import { LoadsPlaceLine } from '@/components/loads/loads-place-line';
import ViewPdfButton from '@/components/loads/view-pdf-button';
import {
    DISPATCH_COLUMN_ALIGN,
    DISPATCH_COLUMN_LABELS,
    DISPATCH_COLUMN_WIDTH,
    agentLabel,
    driverLabel,
    filterDispatchTableWithFilters,
    formatAppointment,
    nextSort,
    podMark,
    rpmTone,
    compareDispatchColumn,
    sortDispatchLoads,
    type DispatchColumn,
    type DispatchLoad,
    type DispatchPeriod,
    kpiPeriodFromTable,
    type LoadStatus,
    type SortDirection,
} from '@/lib/loads/dispatch';
import { DEFAULT_WEEK_DEFINITION, type WeekDefinition } from '@/lib/account/week-definition';
import { attachLoadsListRealtime } from '@/lib/loads/realtime';
import { formatRpm } from '@/lib/ratecon-parser';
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
}: {
    loads: DispatchLoad[];
    tenantId: string;
    userId: string;
    weekDefinition?: WeekDefinition;
    canDeleteLoads: boolean;
    role: AppRole;
}) => {
    const router = useRouter();
    const [rows, setRows] = useState(loads);
    const [query, setQuery] = useState('');
    const [filters, setFilters] = useState<LoadsAppliedFilters>(DEFAULT_LOADS_APPLIED_FILTERS);
    const [sort, setSort] = useState<{ column: DispatchColumn; direction: SortDirection }>({ column: 'delivery', direction: 'desc' });
    const [draftCount, setDraftCount] = useState(0);
    const [pendingId, setPendingId] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [selectedRecords, setSelectedRecords] = useState<DispatchLoad[]>([]);
    const [deletePrompt, setDeletePrompt] = useState<DeleteLoadsConfirmState | null>(null);
    const [deletePending, setDeletePending] = useState(false);
    const [shareFeedbackId, setShareFeedbackId] = useState<string | null>(null);
    const [mantineScheme, setMantineScheme] = useState<'light' | 'dark'>('light');
    const now = useMemo(() => new Date(), []);

    useEffect(() => {
        setRows(loads);
    }, [loads]);

    useEffect(() => {
        const syncDrafts = () => setDraftCount(readImportDraftCount(tenantId));
        syncDrafts();
        window.addEventListener('storage', syncDrafts);
        window.addEventListener('tevu:loads-draft', syncDrafts);
        return () => {
            window.removeEventListener('storage', syncDrafts);
            window.removeEventListener('tevu:loads-draft', syncDrafts);
        };
    }, [tenantId]);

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

    useEffect(() => {
        const root = document.documentElement;
        const sync = () => setMantineScheme(root.classList.contains('dark') ? 'dark' : 'light');
        sync();
        const observer = new MutationObserver(sync);
        observer.observe(root, { attributes: true, attributeFilter: ['class'] });
        return () => observer.disconnect();
    }, []);

    const tablePeriod = useMemo((): DispatchPeriod => {
        const preset = filters.datePreset;
        if (preset === 'custom' || preset === 'this_quarter') {
            return 'month';
        }
        return preset;
    }, [filters.datePreset]);

    const visible = useMemo(() => {
        const filtered = filterDispatchTableWithFilters(rows, { filters, now, query, weekDef: weekDefinition });
        const dateDirection = sortDirectionForLoadsOrder(filters.sortOrder);
        if (sort.column === 'delivery') {
            return sortDispatchLoads(filtered, 'delivery', dateDirection);
        }
        return sortDispatchLoads(filtered, sort.column, sort.direction);
    }, [rows, filters, now, query, sort, weekDefinition]);

    const openLoad = (id: string) => {
        router.push(`/loads/${id}`);
    };

    const patchRow = (id: string, patch: Partial<DispatchLoad>) => {
        setRows((current) => current.map((row) => (row.id === id ? { ...row, ...patch } : row)));
    };

    const removeRows = useCallback((ids: string[]) => {
        const idSet = new Set(ids);
        setRows((current) => current.filter((row) => !idSet.has(row.id)));
        setSelectedRecords((current) => current.filter((row) => !idSet.has(row.id)));
    }, []);

    const saveStatus = async (load: DispatchLoad, next: LoadStatus) => {
        if (next === load.status) {
            return;
        }
        const previous = load.status;
        setError(null);
        setPendingId(load.id);
        patchRow(load.id, { status: next });
        try {
            const result = await updateLoadWorkflow(load.id, { status: next });
            if (!result.ok) {
                patchRow(load.id, { status: previous });
                setError(result.error);
            }
        } catch {
            patchRow(load.id, { status: previous });
            setError('Could not save that status.');
        } finally {
            setPendingId(null);
        }
    };

    const saveDispatch = async (load: DispatchLoad, next: 'not_sent' | 'confirmed') => {
        if (next === load.dispatchStatus) {
            return;
        }
        const previous = load.dispatchStatus;
        setError(null);
        setPendingId(load.id);
        patchRow(load.id, { dispatchStatus: next });
        try {
            const result = await updateLoadWorkflow(load.id, { dispatchStatus: next });
            if (!result.ok) {
                patchRow(load.id, { dispatchStatus: previous });
                setError(result.error);
            }
        } catch {
            patchRow(load.id, { dispatchStatus: previous });
            setError('Could not save that dispatch status.');
        } finally {
            setPendingId(null);
        }
    };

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
                return;
            }
            removeRows(result.ids);
            if (result.deleted < ids.length) {
                setError('Some loads could not be deleted.');
            }
            setDeletePrompt(null);
            router.refresh();
        } catch {
            setError('Could not delete those loads.');
        } finally {
            setDeletePending(false);
        }
    };

    const downloadRateCon = async (load: DispatchLoad) => {
        if (!load.rateConfirmationId) {
            return;
        }
        const result = await createLoadDocumentUrl(load.rateConfirmationId);
        if (!result.ok) {
            setError(result.error);
            return;
        }
        window.open(result.url, '_blank', 'noopener,noreferrer');
    };

    const shareLoad = async (load: DispatchLoad) => {
        const url = `${window.location.origin}/loads/${load.id}`;
        try {
            await navigator.clipboard.writeText(url);
            setShareFeedbackId(load.id);
            window.setTimeout(() => setShareFeedbackId((current) => (current === load.id ? null : current)), 2000);
        } catch {
            setError('Could not copy that link.');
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
            (['freightBill', 'status', 'agent', 'driver', 'dispatch', 'pickup', 'delivery', 'rpm', 'pod', 'rateCon'] as const).filter((key) =>
                isColumnVisible(key),
            ),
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
                        <span className="font-mono font-bold text-black dark:text-white-light">{load.loadNumber || '—'}</span>
                        {load.stopCount != null && load.stopCount > 2 ? <span className="badge badge-outline-primary shrink-0">{load.stopCount} stops</span> : null}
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
                render: (load: DispatchLoad) => (
                    <div className="inline-flex justify-center" onClick={stopRowNav} onKeyDown={stopRowNav}>
                        <StatusHoverSelect
                            value={load.status}
                            disabled={pendingId === load.id}
                            label={`Status for ${load.loadNumber || 'load'}`}
                            onChange={(next) => void saveStatus(load, next)}
                        />
                    </div>
                ),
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
                    <div className="flex justify-center" onClick={stopRowNav} onKeyDown={stopRowNav}>
                        <DispatchToggle
                            value={load.dispatchStatus}
                            disabled={pendingId === load.id}
                            label={`Dispatch for ${load.loadNumber || 'load'}`}
                            onChange={(next) => void saveDispatch(load, next)}
                        />
                    </div>
                ),
            },
            {
                accessor: 'pickup' as const,
                title: col('pickup'),
                width: width('pickup'),
                sortable: true,
                sortFn: sortFn('pickup'),
                textAlign: align('pickup'),
                render: (load: DispatchLoad) => (
                    <LoadsPlaceLine city={load.originCity} state={load.originState} date={load.pickupDate} timestamp={load.pickupAt} />
                ),
            },
            {
                accessor: 'delivery' as const,
                title: col('delivery'),
                width: width('delivery'),
                sortable: true,
                sortFn: sortFn('delivery'),
                textAlign: align('delivery'),
                render: (load: DispatchLoad) => (
                    <LoadsPlaceLine city={load.destinationCity} state={load.destinationState} date={load.deliveryDate} timestamp={load.deliveryAt} />
                ),
            },
            {
                accessor: 'rpm' as const,
                title: col('rpm'),
                width: width('rpm'),
                sortable: true,
                sortFn: sortFn('rpm'),
                textAlign: align('rpm'),
                render: (load: DispatchLoad) => <RpmValue rpm={load.rpm} />,
            },
            {
                accessor: 'pod' as const,
                title: col('pod'),
                width: width('pod'),
                sortable: true,
                sortFn: sortFn('pod'),
                textAlign: align('pod'),
                titleClassName: '!text-center',
                cellsClassName: '!text-center',
                render: (load: DispatchLoad) => <PodMark load={load} />,
            },
            {
                accessor: 'rateCon' as const,
                title: col('rateCon'),
                width: width('rateCon'),
                sortable: true,
                sortFn: sortFn('rateCon'),
                textAlign: align('rateCon'),
                titleClassName: '!text-center',
                cellsClassName: '!text-center',
                render: (load: DispatchLoad) =>
                    load.rateConfirmationId ? <ViewPdfButton documentId={load.rateConfirmationId} compact /> : <span className="text-white-dark">—</span>,
            },
            {
                accessor: 'actions' as const,
                title: 'Action',
                sortable: false,
                textAlign: 'center' as const,
                render: (load: DispatchLoad) => (
                    <div className="flex items-center justify-center gap-1" onClick={stopRowNav} onKeyDown={stopRowNav}>
                        <div className="dropdown">
                            <Dropdown
                                offset={[0, 5]}
                                placement="bottom-end"
                                btnClassName="flex items-center p-1 hover:text-primary"
                                button={<IconHorizontalDots className="h-5 w-5 text-black/70 dark:text-white/70" />}
                                closeOnContentClick
                                ariaLabel={`Actions for ${load.loadNumber || 'load'}`}
                            >
                                <ul className="text-black dark:text-white-dark">
                                    <li>
                                        <button
                                            type="button"
                                            disabled={!load.rateConfirmationId}
                                            className="disabled:cursor-not-allowed disabled:opacity-50"
                                            onClick={() => void downloadRateCon(load)}
                                        >
                                            <IconDownload className="h-4.5 w-4.5 shrink-0 ltr:mr-2 rtl:ml-2" />
                                            Download
                                        </button>
                                    </li>
                                    <li>
                                        <button type="button" onClick={() => void shareLoad(load)}>
                                            <IconShare className="h-4.5 w-4.5 shrink-0 ltr:mr-2 rtl:ml-2" />
                                            {shareFeedbackId === load.id ? 'Link copied' : 'Share'}
                                        </button>
                                    </li>
                                    <li>
                                        <button type="button" onClick={() => openLoad(load.id)}>
                                            <IconPencil className="h-4.5 w-4.5 shrink-0 ltr:mr-2 rtl:ml-2" />
                                            Edit
                                        </button>
                                    </li>
                                    {canDeleteLoads ? (
                                        <li>
                                            <button type="button" className="hover:!text-danger" onClick={() => openSingleDelete(load)}>
                                                <IconTrashLines className="h-4.5 w-4.5 shrink-0 ltr:mr-2 rtl:ml-2" />
                                                Delete
                                            </button>
                                        </li>
                                    ) : null}
                                </ul>
                            </Dropdown>
                        </div>
                        {canDeleteLoads ? (
                            <button
                                type="button"
                                className="flex items-center p-1 hover:text-danger disabled:cursor-not-allowed disabled:opacity-40"
                                disabled={pendingId === load.id || deletePending}
                                aria-label="Delete load"
                                onClick={() => openSingleDelete(load)}
                            >
                                <IconTrashLines />
                            </button>
                        ) : null}
                    </div>
                ),
            },
        ];
        return defs.filter((column) => isColumnVisible(column.accessor as DispatchColumn));
    }, [
        activeResizeColumnId,
        beginResize,
        canDeleteLoads,
        dataTableColumnWidth,
        deletePending,
        isColumnVisible,
        onResizeDoubleClick,
        pendingId,
        resizableColumnIds,
        shareFeedbackId,
        sort.direction,
    ]);

    const selectedCount = selectedRecords.length;
    const bulkTrashDisabled = selectedCount === 0 || !canDeleteLoads || deletePending;
    const bulkTrashLabel = selectedCount > 0 ? `Delete selected loads (${selectedCount})` : 'Delete selected loads';

    return (
        <div>
            <DispatchKpiCards loads={rows} tablePeriod={kpiPeriodFromTable(tablePeriod)} weekDefinition={weekDefinition} now={now} />
            <div className="panel !p-3 sm:!p-5">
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
                />
                <div className="mb-4 flex justify-end">
                    <button
                        type="button"
                        data-loads-toolbar-action="delete-selected"
                        className="flex items-center p-1 hover:text-danger disabled:cursor-not-allowed disabled:opacity-40"
                        disabled={bulkTrashDisabled}
                        aria-label={bulkTrashLabel}
                        onClick={openBulkDelete}
                    >
                        <IconTrashLines className="shrink-0" />
                        {selectedCount > 0 ? (
                            <span className="badge badge-outline-danger ml-1.5 text-xs tabular-nums" aria-hidden>
                                {selectedCount}
                            </span>
                        ) : null}
                    </button>
                </div>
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
                                        pending={pendingId === load.id}
                                        showFinancials={canSeeLoadsFinancialColumns(role)}
                                        onStatus={(next) => void saveStatus(load, next)}
                                        onDispatch={(next) => void saveDispatch(load, next)}
                                    />
                                </article>
                            ))}
                        </div>
                        <div ref={tableContainerRef} className="loads-dispatch-datatable datatables hidden min-w-0 w-full overflow-x-auto md:block">
                            <MantineProvider theme={dispatchMantineTheme} forceColorScheme={mantineScheme}>
                                <DataTable
                                    highlightOnHover
                                    withTableBorder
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

function RpmValue({ rpm }: { rpm: number | null }) {
    const tone = rpmTone(rpm);
    return (
        <span className="inline-flex w-full items-center justify-end gap-1.5 whitespace-nowrap">
            {tone === 'none' ? null : <span className={`inline-block h-2 w-2 rounded-full ${tone === 'meet' ? 'bg-success' : 'bg-warning'}`} aria-hidden />}
            <span>{formatRpm(rpm)}</span>
        </span>
    );
}

function PodMark({ load }: { load: DispatchLoad }) {
    const mark = podMark(load);
    if (mark === 'present') {
        return (
            <span className="inline-flex justify-center" role="img" aria-label="POD on file">
                <IconCircleCheck className="h-5 w-5 text-success" />
            </span>
        );
    }
    if (mark === 'missing') {
        return (
            <span className="inline-flex justify-center" role="img" aria-label="Delivered, POD missing">
                <IconInfoTriangle className="h-5 w-5 text-warning" />
            </span>
        );
    }
    return <span className="text-white-dark">—</span>;
}

function LoadSummary({
    load,
    pending,
    showFinancials,
    onStatus,
    onDispatch,
}: {
    load: DispatchLoad;
    pending: boolean;
    showFinancials: boolean;
    onStatus: (status: LoadStatus) => void;
    onDispatch: (status: 'not_sent' | 'confirmed') => void;
}) {
    return (
        <div>
            <div className="flex items-start justify-between gap-3">
                <div>
                    <p className="font-mono text-lg font-bold text-black dark:text-white-light">{load.loadNumber || '—'}</p>
                    <p className="mt-1 text-sm text-white-dark">
                        <LoadRouteNowrap
                            originCity={load.originCity}
                            originState={load.originState}
                            destinationCity={load.destinationCity}
                            destinationState={load.destinationState}
                        />
                    </p>
                </div>
                <StatusHoverSelect value={load.status} disabled={pending} label={`Status for ${load.loadNumber || 'load'}`} onChange={onStatus} />
            </div>
            <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
                <div>
                    <dt className="text-white-dark">Agent</dt>
                    <dd className="font-semibold text-black dark:text-white-light">{agentLabel(load.agentCode)}</dd>
                </div>
                <div>
                    <dt className="text-white-dark">Driver</dt>
                    <dd className="font-semibold text-black dark:text-white-light">{driverLabel(load.driverName)}</dd>
                </div>
                <div>
                    <dt className="text-white-dark">Pickup</dt>
                    <dd className="font-semibold text-black dark:text-white-light">{formatAppointment(load.pickupDate, load.pickupAt)}</dd>
                </div>
                <div>
                    <dt className="text-white-dark">Delivery</dt>
                    <dd className="font-semibold text-black dark:text-white-light">{formatAppointment(load.deliveryDate, load.deliveryAt)}</dd>
                </div>
                {showFinancials ? (
                    <div>
                        <dt className="text-white-dark">RPM</dt>
                        <dd>
                            <RpmValue rpm={load.rpm} />
                        </dd>
                    </div>
                ) : null}
                <div>
                    <dt className="text-white-dark">POD</dt>
                    <dd>
                        <PodMark load={load} />
                    </dd>
                </div>
            </dl>
            <div className="mt-4 flex items-center justify-between gap-3">
                <DispatchToggle value={load.dispatchStatus} disabled={pending} label={`Dispatch for ${load.loadNumber || 'load'}`} onChange={onDispatch} />
                {load.rateConfirmationId ? <ViewPdfButton documentId={load.rateConfirmationId} compact /> : <span className="text-sm text-white-dark">No rate con</span>}
            </div>
        </div>
    );
}

export default DispatchBoard;