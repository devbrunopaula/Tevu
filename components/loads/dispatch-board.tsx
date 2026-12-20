'use client';

import { updateLoadWorkflow } from '@/app/(defaults)/loads/actions';
import IconCircleCheck from '@/components/icon/icon-circle-check';
import IconInfoTriangle from '@/components/icon/icon-info-triangle';
import { DispatchToggle, StatusSelect } from '@/components/loads/load-workflow';
import ViewPdfButton from '@/components/loads/view-pdf-button';
import {
    DISPATCH_COLUMNS,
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
    sortDispatchLoads,
    type DispatchColumn,
    type DispatchLoad,
    type DispatchPeriod,
    type LoadStatus,
    type SortDirection,
} from '@/lib/loads/dispatch';
import { DEFAULT_WEEK_DEFINITION, type WeekDefinition } from '@/lib/account/week-definition';
import { formatCents, formatRpm } from '@/lib/ratecon-parser';
import { attachLoadsListRealtime } from '@/lib/loads/realtime';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';

const ALIGN_CLASS = {
    left: 'text-left',
    center: 'text-center',
    right: 'text-right',
} as const;

const JUSTIFY_CLASS = {
    left: 'justify-start',
    center: 'justify-center',
    right: 'justify-end',
} as const;

const DispatchBoard = ({ loads, tenantId, userId, weekDefinition = DEFAULT_WEEK_DEFINITION }: { loads: DispatchLoad[]; tenantId: string; userId: string; weekDefinition?: WeekDefinition }) => {
    const router = useRouter();
    const [rows, setRows] = useState(loads);
    const [query, setQuery] = useState('');
    const [period, setPeriod] = useState<DispatchPeriod>('all');
    const [status, setStatus] = useState<LoadStatus | 'all'>('all');
    const [sort, setSort] = useState<{ column: DispatchColumn; direction: SortDirection }>({ column: 'delivery', direction: 'desc' });
    const [pendingId, setPendingId] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const now = useMemo(() => new Date(), []);

    useEffect(() => {
        setRows(loads);
    }, [loads]);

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

    const periodLabel = DISPATCH_PERIOD_LABELS[period];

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
                        <div className="hidden max-w-full overflow-x-auto md:block">
                            <table className="table-hover [&_td]:px-3 [&_th]:px-3">
                                <thead>
                                    <tr>
                                        {DISPATCH_COLUMNS.map((column) => {
                                            const align = DISPATCH_COLUMN_ALIGN[column];
                                            const active = sort.column === column;
                                            return (
                                                <th key={column} className={ALIGN_CLASS[align]} aria-sort={active ? (sort.direction === 'asc' ? 'ascending' : 'descending') : 'none'}>
                                                    <button
                                                        type="button"
                                                        className={`inline-flex w-full items-center gap-1 whitespace-nowrap ${JUSTIFY_CLASS[align]} ${ALIGN_CLASS[align]}`}
                                                        onClick={() => setSort((current) => nextSort(current, column))}
                                                    >
                                                        <span>{DISPATCH_COLUMN_LABELS[column]}</span>
                                                        <span className={active ? 'text-primary' : 'text-white-dark'} aria-hidden>
                                                            {active ? (sort.direction === 'asc' ? '↑' : '↓') : '↕'}
                                                        </span>
                                                    </button>
                                                </th>
                                            );
                                        })}
                                    </tr>
                                </thead>
                                <tbody>
                                    {visible.map((load) => (
                                        <tr
                                            key={load.id}
                                            className="cursor-pointer"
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
                                            <td className="text-left">
                                                <div className="flex items-center gap-2 whitespace-nowrap">
                                                    <span className="font-mono font-bold text-black dark:text-white-light">{load.loadNumber || '—'}</span>
                                                    {load.stopCount != null && load.stopCount > 2 ? <span className="badge badge-outline-primary shrink-0">{load.stopCount} stops</span> : null}
                                                </div>
                                            </td>
                                            <td className="text-center">
                                                <div className="flex justify-center" onClick={(event) => event.stopPropagation()}>
                                                    <StatusSelect
                                                        value={load.status}
                                                        disabled={pendingId === load.id}
                                                        label={`Status for ${load.loadNumber || 'load'}`}
                                                        onChange={(next) => void saveStatus(load, next)}
                                                    />
                                                </div>
                                            </td>
                                            <td className="text-center font-semibold text-black dark:text-white-light">{agentLabel(load.agentCode)}</td>
                                            <td className="text-left">{driverLabel(load.driverName)}</td>
                                            <td className="text-center">
                                                <div className="flex justify-center">
                                                    <DispatchToggle
                                                        value={load.dispatchStatus}
                                                        disabled={pendingId === load.id}
                                                        label={`Dispatch for ${load.loadNumber || 'load'}`}
                                                        onChange={(next) => void saveDispatch(load, next)}
                                                    />
                                                </div>
                                            </td>
                                            <td className="text-left">
                                                <PlaceLine city={load.originCity} state={load.originState} date={load.pickupDate} timestamp={load.pickupAt} />
                                            </td>
                                            <td className="text-left">
                                                <PlaceLine city={load.destinationCity} state={load.destinationState} date={load.deliveryDate} timestamp={load.deliveryAt} />
                                            </td>
                                            <td className="text-right tabular-nums">
                                                <RpmValue rpm={load.rpm} />
                                            </td>
                                            <td className="text-center">
                                                <PodMark load={load} />
                                            </td>
                                            <td className="text-center">
                                                {load.rateConfirmationId ? <ViewPdfButton documentId={load.rateConfirmationId} compact /> : <span className="text-white-dark">—</span>}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </>
                )}
            </div>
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
                <StatusSelect value={load.status} disabled={pending} label={`Status for ${load.loadNumber || 'load'}`} onChange={onStatus} />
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
