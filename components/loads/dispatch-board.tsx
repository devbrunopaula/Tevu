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
import { DispatchToggle, StatusHoverSelect } from '@/components/loads/load-workflow';
import ViewPdfButton from '@/components/loads/view-pdf-button';
import {
    DISPATCH_COLUMN_ALIGN,
    DISPATCH_COLUMN_LABELS,
    DISPATCH_PERIODS,
    DISPATCH_PERIOD_LABELS,
    LOAD_STATUSES,
    LOAD_STATUS_LABELS,
    agentLabel,
    cityState,
    dispatchKpis,
    driverLabel,
    filterDispatchTable,
    formatAppointment,
    loadsInPeriod,
    nextSort,
    podMark,
    rpmTone,
    compareDispatchColumn,
    sortDispatchLoads,
    type DispatchColumn,
    type DispatchLoad,
    type DispatchPeriod,
    type LoadStatus,
    type SortDirection,
} from '@/lib/loads/dispatch';
import { DEFAULT_WEEK_DEFINITION, type WeekDefinition } from '@/lib/account/week-definition';
import { attachLoadsListRealtime } from '@/lib/loads/realtime';
import { formatCents, formatRpm } from '@/lib/ratecon-parser';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';
import { MantineProvider, createTheme } from '@mantine/core';
import '@mantine/core/styles.layer.css';
import { DataTable, type DataTableSortStatus } from 'mantine-datatable';
import 'mantine-datatable/styles.layer.css';
import { useRouter } from 'next/navigation';
import Tippy from '@tippyjs/react';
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
}: {
    loads: DispatchLoad[];
    tenantId: string;
    userId: string;
    weekDefinition?: WeekDefinition;
    canDeleteLoads: boolean;
}) => {
    const router = useRouter();
    const [rows, setRows] = useState(loads);
    const [query, setQuery] = useState('');
    const [period, setPeriod] = useState<DispatchPeriod>('all');
    const [status, setStatus] = useState<LoadStatus | 'all'>('all');
    const [sort, setSort] = useState<{ column: DispatchColumn; direction: SortDirection }>({ column: 'delivery', direction: 'desc' });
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

    const periodLoads = useMemo(() => loadsInPeriod(rows, period, now, weekDefinition), [rows, period, now, weekDefinition]);
    const kpis = useMemo(() => dispatchKpis(periodLoads), [periodLoads]);
    const visible = useMemo(
        () => sortDispatchLoads(filterDispatchTable(rows, { period, now, query, status, weekDef: weekDefinition }), sort.column, sort.direction),
        [rows, period, now, query, status, sort, weekDefinition],
    );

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

    const columns = useMemo(() => {
        const col = (key: DispatchColumn) => DISPATCH_COLUMN_LABELS[key];
        const align = (key: DispatchColumn) => DISPATCH_COLUMN_ALIGN[key];
        const sortFn = (key: DispatchColumn) => (left: DispatchLoad, right: DispatchLoad) => compareDispatchColumn(left, right, key, sort.direction);
        return [
            {
                accessor: 'freightBill' as const,
                title: col('freightBill'),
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
                sortable: true,
                sortFn: sortFn('status'),
                textAlign: align('status'),
                render: (load: DispatchLoad) => (
                    <div className="flex justify-center" onClick={stopRowNav} onKeyDown={stopRowNav}>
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
                sortable: true,
                sortFn: sortFn('agent'),
                textAlign: align('agent'),
                render: (load: DispatchLoad) => <span className="font-semibold text-black dark:text-white-light">{agentLabel(load.agentCode)}</span>,
            },
            {
                accessor: 'driver' as const,
                title: col('driver'),
                sortable: true,
                sortFn: sortFn('driver'),
                textAlign: align('driver'),
                render: (load: DispatchLoad) => driverLabel(load.driverName),
            },
            {
                accessor: 'dispatch' as const,
                title: col('dispatch'),
                sortable: true,
                sortFn: sortFn('dispatch'),
                textAlign: align('dispatch'),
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
                sortable: true,
                sortFn: sortFn('pickup'),
                textAlign: align('pickup'),
                render: (load: DispatchLoad) => <PlaceLine city={load.originCity} state={load.originState} date={load.pickupDate} timestamp={load.pickupAt} />,
            },
            {
                accessor: 'delivery' as const,
                title: col('delivery'),
                sortable: true,
                sortFn: sortFn('delivery'),
                textAlign: align('delivery'),
                render: (load: DispatchLoad) => (
                    <PlaceLine city={load.destinationCity} state={load.destinationState} date={load.deliveryDate} timestamp={load.deliveryAt} />
                ),
            },
            {
                accessor: 'rpm' as const,
                title: col('rpm'),
                sortable: true,
                sortFn: sortFn('rpm'),
                textAlign: align('rpm'),
                render: (load: DispatchLoad) => <RpmValue rpm={load.rpm} />,
            },
            {
                accessor: 'pod' as const,
                title: col('pod'),
                sortable: true,
                sortFn: sortFn('pod'),
                textAlign: align('pod'),
                render: (load: DispatchLoad) => <PodMark load={load} />,
            },
            {
                accessor: 'rateCon' as const,
                title: col('rateCon'),
                sortable: true,
                sortFn: sortFn('rateCon'),
                textAlign: align('rateCon'),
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
                            <Tippy content="Delete load">
                                <button
                                    type="button"
                                    className="flex items-center p-1 hover:text-danger disabled:cursor-not-allowed disabled:opacity-40"
                                    disabled={pendingId === load.id || deletePending}
                                    aria-label="Delete load"
                                    onClick={() => openSingleDelete(load)}
                                >
                                    <IconTrashLines />
                                </button>
                            </Tippy>
                        ) : null}
                    </div>
                ),
            },
        ];
    }, [canDeleteLoads, deletePending, pendingId, shareFeedbackId, sort.direction]);

    const periodLabel = DISPATCH_PERIOD_LABELS[period];
    const selectedCount = selectedRecords.length;
    const bulkTrashDisabled = selectedCount === 0 || !canDeleteLoads || deletePending;
    const bulkTrashLabel = selectedCount > 0 ? `Delete selected loads (${selectedCount})` : 'Delete selected loads';

    return (
        <div>
            <div className="mb-6 grid auto-rows-fr grid-cols-1 items-stretch gap-6 sm:grid-cols-2 xl:grid-cols-4">
                <Kpi title="Active Loads" value={String(kpis.activeLoads)} />
                <Kpi title={`BCO Gross · ${periodLabel}`} value={formatCents(kpis.bcoGrossCents)} />
                <Kpi title={`Avg RPM · ${periodLabel}`} value={formatRpm(kpis.avgRpm)} />
                <Kpi title="Missing PODs" value={String(kpis.missingPods)} accent={kpis.missingPods > 0} />
            </div>
            <div className="panel">
                <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center">
                    <div className="relative w-56 shrink-0">
                        <input
                            type="text"
                            value={query}
                            onChange={(event) => setQuery(event.target.value)}
                            placeholder="Search Freight Bill #"
                            aria-label="Search Freight Bill #"
                            className="form-input w-56 pe-8"
                        />
                        {query ? (
                            <button type="button" className="absolute end-2 top-1/2 -translate-y-1/2 px-1 text-lg leading-none text-white-dark" aria-label="Clear search" onClick={() => setQuery('')}>
                                ×
                            </button>
                        ) : null}
                    </div>
                    <select className="form-select w-40 shrink-0" aria-label="Period" value={period} onChange={(event) => setPeriod(event.target.value as DispatchPeriod)}>
                        {DISPATCH_PERIODS.map((item) => (
                            <option key={item} value={item}>
                                {DISPATCH_PERIOD_LABELS[item]}
                            </option>
                        ))}
                    </select>
                    <select
                        className="form-select w-44 shrink-0"
                        aria-label="Status"
                        value={status}
                        onChange={(event) => setStatus(event.target.value === 'all' ? 'all' : (event.target.value as LoadStatus))}
                    >
                        <option value="all">All Statuses</option>
                        {LOAD_STATUSES.map((item) => (
                            <option key={item} value={item}>
                                {LOAD_STATUS_LABELS[item]}
                            </option>
                        ))}
                    </select>
                    <div className="flex shrink-0 items-center">
                        <Tippy content={bulkTrashLabel}>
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
                        </Tippy>
                    </div>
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
                                    <LoadSummary load={load} pending={pendingId === load.id} onStatus={(next) => void saveStatus(load, next)} onDispatch={(next) => void saveDispatch(load, next)} />
                                </article>
                            ))}
                        </div>
                        <div className="datatables hidden md:block">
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

function Kpi({ title, value, accent = false }: { title: string; value: string; accent?: boolean }) {
    return (
        <div className="panel flex h-full min-h-[116px] flex-col justify-between">
            <h2 className="text-sm font-semibold text-white-dark">{title}</h2>
            <p className={`mt-3 text-3xl font-semibold tabular-nums ${accent ? 'text-warning' : 'text-black dark:text-white-light'}`}>{value}</p>
        </div>
    );
}

function PlaceLine({ city, state, date, timestamp }: { city: string | null; state: string | null; date: string | null; timestamp: string | null }) {
    return (
        <div>
            <div className="font-semibold text-black dark:text-white-light">{cityState(city, state)}</div>
            <div className="whitespace-nowrap text-xs text-white-dark">{formatAppointment(date, timestamp)}</div>
        </div>
    );
}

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
    onStatus,
    onDispatch,
}: {
    load: DispatchLoad;
    pending: boolean;
    onStatus: (status: LoadStatus) => void;
    onDispatch: (status: 'not_sent' | 'confirmed') => void;
}) {
    return (
        <div>
            <div className="flex items-start justify-between gap-3">
                <div>
                    <p className="font-mono text-lg font-bold text-black dark:text-white-light">{load.loadNumber || '—'}</p>
                    <p className="mt-1 text-sm text-white-dark">
                        {cityState(load.originCity, load.originState)} → {cityState(load.destinationCity, load.destinationState)}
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
                <div>
                    <dt className="text-white-dark">RPM</dt>
                    <dd>
                        <RpmValue rpm={load.rpm} />
                    </dd>
                </div>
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