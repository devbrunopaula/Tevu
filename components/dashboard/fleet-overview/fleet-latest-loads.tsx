'use client';

import IconBox from '@/components/icon/icon-box';
import IconCaretDown from '@/components/icon/icon-caret-down';
import { ResizableColumnHeader } from '@/components/table/resizable-column-header';
import { useFillTableColumnWidths } from '@/hooks/use-fill-table-column-widths';
import { usePersistentColumnWidths } from '@/hooks/use-persistent-column-widths';
import { fetchDashboardLatestLoadsColumns, saveDashboardLatestLoadsColumns } from '@/lib/account/client-loads-column-widths';
import {
    allocateLatestLoadsColumnWidths,
    LATEST_LOADS_OPTIONAL_COLUMN_IDS,
    latestLoadsDeliveryLabel,
    latestLoadsResponsiveColumnIds,
} from '@/lib/fleet-overview/latest-loads-layout';
import type { FleetLatestLoadRow, FleetOverviewMetrics } from '@/lib/fleet-overview/metrics';
import type { LoadStatus } from '@/lib/loads/dispatch';
import type { ColumnWidthDef } from '@/lib/table/column-width-persistence';
import { filledTableLayoutMode, tableColumnWidthStyle } from '@/lib/table/fill-table-column-layout';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState, type KeyboardEvent } from 'react';
import { FleetDotsMenu, LoadStatusBadge, loadStatusBarClass } from './fleet-shared';

type LatestLoadSortKey = 'loadNumber' | 'route' | 'status' | 'agent' | 'deliveryLabel' | 'loadedMiles' | 'grossCents' | 'rpm' | 'truckLabel' | 'driverName';
type SortDirection = 'asc' | 'desc';

const LATEST_LOADS_COLUMN_DEFS: readonly ColumnWidthDef[] = [
    { id: 'loadNumber', defaultWidth: 116, minWidth: 96, maxWidth: 180 },
    { id: 'route', defaultWidth: 230, minWidth: 120, maxWidth: 420 },
    { id: 'status', defaultWidth: 112, minWidth: 96, maxWidth: 180 },
    { id: 'agent', defaultWidth: 80, minWidth: 68, maxWidth: 140 },
    { id: 'deliveryLabel', defaultWidth: 156, minWidth: 118, maxWidth: 220 },
    { id: 'loadedMiles', defaultWidth: 78, minWidth: 62, maxWidth: 140 },
    { id: 'grossCents', defaultWidth: 86, minWidth: 68, maxWidth: 150 },
    { id: 'rpm', defaultWidth: 80, minWidth: 64, maxWidth: 140 },
    { id: 'truckLabel', defaultWidth: 84, minWidth: 64, maxWidth: 180 },
    { id: 'driverName', defaultWidth: 84, minWidth: 64, maxWidth: 180 },
];

const COLUMN_META: Array<{
    id: LatestLoadSortKey;
    label: string;
    thClass?: string;
}> = [
    { id: 'loadNumber', label: 'Load #', thClass: '!pl-3' },
    { id: 'route', label: 'Route', thClass: 'fleet-loads-route' },
    { id: 'status', label: 'Status' },
    { id: 'agent', label: 'Agent' },
    { id: 'deliveryLabel', label: 'Delivery' },
    { id: 'loadedMiles', label: 'Miles', thClass: 'fleet-loads-optional' },
    { id: 'grossCents', label: 'Rate', thClass: 'fleet-loads-optional' },
    { id: 'rpm', label: 'RPM', thClass: 'fleet-loads-optional' },
    { id: 'truckLabel', label: 'Truck', thClass: 'fleet-loads-optional' },
    { id: 'driverName', label: 'Driver', thClass: 'fleet-loads-optional !pr-3' },
];

const OPTIONAL_COLUMN_IDS = new Set<LatestLoadSortKey>(LATEST_LOADS_OPTIONAL_COLUMN_IDS);

function openLoad(router: ReturnType<typeof useRouter>, id: string) {
    router.push(`/loads/${id}`);
}

function loadKeyDown(event: KeyboardEvent<HTMLElement>, router: ReturnType<typeof useRouter>, id: string) {
    if (event.key !== 'Enter' && event.key !== ' ') {
        return;
    }
    event.preventDefault();
    openLoad(router, id);
}

const VISIBLE_COLUMNS_STORAGE_KEY = 'tevu:dashboard-latest-loads:visible-columns:v1';
const DEFAULT_VISIBLE_COLUMNS: LatestLoadSortKey[] = COLUMN_META.map((c) => c.id);

function loadStoredColumns(): LatestLoadSortKey[] {
    if (typeof window === 'undefined') return DEFAULT_VISIBLE_COLUMNS;
    try {
        const raw = window.localStorage.getItem(VISIBLE_COLUMNS_STORAGE_KEY);
        if (!raw) return DEFAULT_VISIBLE_COLUMNS;
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed)) return DEFAULT_VISIBLE_COLUMNS;
        const valid = new Set(DEFAULT_VISIBLE_COLUMNS);
        const filtered = parsed.filter((id): id is LatestLoadSortKey => typeof id === 'string' && valid.has(id as LatestLoadSortKey));
        if (!filtered.includes('loadNumber')) filtered.unshift('loadNumber');
        return filtered.length > 0 ? filtered : DEFAULT_VISIBLE_COLUMNS;
    } catch {
        return DEFAULT_VISIBLE_COLUMNS;
    }
}

function ColumnsModal({
    open,
    visibleColumns,
    onToggle,
    onReset,
    onClose,
}: {
    open: boolean;
    visibleColumns: LatestLoadSortKey[];
    onToggle: (id: LatestLoadSortKey) => void;
    onReset: () => void;
    onClose: () => void;
}) {
    useEffect(() => {
        if (!open) return;
        const onKey = (e: globalThis.KeyboardEvent) => {
            if (e.key === 'Escape') onClose();
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [open, onClose]);

    if (!open) return null;

    return (
        <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[1px]"
            role="dialog"
            aria-modal="true"
            aria-labelledby="latest-loads-columns-title"
            onClick={onClose}
        >
            <div
                className="w-full max-w-sm rounded-lg border border-[#e0e6ed] bg-white p-5 shadow-xl dark:border-[#1b2e4b] dark:bg-[#0e1726]"
                onClick={(e) => e.stopPropagation()}
            >
                <div className="mb-4 flex items-center justify-between">
                    <h6 id="latest-loads-columns-title" className="text-base font-bold text-[#0e1726] dark:text-white-light">
                        Customize Columns
                    </h6>
                    <button
                        type="button"
                        onClick={onClose}
                        aria-label="Close"
                        className="rounded-md p-1 text-[#888ea8] hover:bg-[#f1f5f9] hover:text-[#0e1726] dark:hover:bg-[#191e3a] dark:hover:text-white-light"
                    >
                        <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                        </svg>
                    </button>
                </div>
                <p className="mb-3 text-xs text-[#64748b] dark:text-[#888ea8]">
                    Choose which columns appear in Latest Loads.
                </p>
                <div className="grid grid-cols-2 gap-2">
                    {COLUMN_META.map((col) => {
                        const checked = visibleColumns.includes(col.id);
                        const locked = col.id === 'loadNumber';
                        return (
                            <label
                                key={col.id}
                                className={`flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-xs font-semibold transition-colors ${
                                    checked
                                        ? 'border-primary/40 bg-primary/5 text-[#0e1726] dark:border-primary/50 dark:bg-primary/10 dark:text-white-light'
                                        : 'border-[#e0e6ed] bg-white text-[#64748b] hover:border-primary/30 dark:border-[#1b2e4b] dark:bg-[#0e1726] dark:text-[#888ea8]'
                                } ${locked ? 'cursor-not-allowed opacity-70' : ''}`}
                            >
                                <input
                                    type="checkbox"
                                    className="form-checkbox h-3.5 w-3.5 text-primary"
                                    checked={checked}
                                    disabled={locked}
                                    onChange={() => onToggle(col.id)}
                                />
                                <span className="truncate">{col.label}</span>
                            </label>
                        );
                    })}
                </div>
                <div className="mt-5 flex items-center justify-between border-t border-[#e0e6ed] pt-3.5 dark:border-[#1b2e4b]">
                    <button
                        type="button"
                        onClick={onReset}
                        className="text-xs font-semibold text-[#64748b] hover:text-primary dark:text-[#888ea8]"
                    >
                        Reset Defaults
                    </button>
                    <button type="button" onClick={onClose} className="btn btn-primary btn-sm">
                        Done
                    </button>
                </div>
            </div>
        </div>
    );
}

export default function FleetLatestLoads({ metrics }: { metrics: FleetOverviewMetrics }) {
    const [columnsModalOpen, setColumnsModalOpen] = useState(false);
    const [visibleColumns, setVisibleColumns] = useState<LatestLoadSortKey[]>(DEFAULT_VISIBLE_COLUMNS);

    useEffect(() => {
        setVisibleColumns(loadStoredColumns());
        let active = true;
        void fetchDashboardLatestLoadsColumns().then((remote) => {
            if (!active || !remote || remote.length === 0) return;
            const valid = new Set(DEFAULT_VISIBLE_COLUMNS);
            const filtered = remote.filter((id): id is LatestLoadSortKey => valid.has(id as LatestLoadSortKey));
            if (!filtered.includes('loadNumber')) filtered.unshift('loadNumber');
            if (filtered.length > 0) {
                setVisibleColumns(filtered);
                try {
                    window.localStorage.setItem(VISIBLE_COLUMNS_STORAGE_KEY, JSON.stringify(filtered));
                } catch {
                    // ignore storage errors
                }
            }
        });
        return () => {
            active = false;
        };
    }, []);

    const persistColumns = (next: LatestLoadSortKey[]) => {
        setVisibleColumns(next);
        try {
            window.localStorage.setItem(VISIBLE_COLUMNS_STORAGE_KEY, JSON.stringify(next));
        } catch {
            // ignore storage errors
        }
        void saveDashboardLatestLoadsColumns(next);
    };

    const toggleColumn = (id: LatestLoadSortKey) => {
        if (id === 'loadNumber') return;
        const next = visibleColumns.includes(id)
            ? visibleColumns.filter((c) => c !== id)
            : DEFAULT_VISIBLE_COLUMNS.filter((c) => c === id || visibleColumns.includes(c));
        persistColumns(next);
    };

    const resetColumns = () => {
        persistColumns(DEFAULT_VISIBLE_COLUMNS);
    };

    return (
        <div className="fleet-loads panel min-w-0 max-w-full overflow-hidden border border-[#e0e6ed] !p-0 shadow-[0_2px_6px_rgba(0,0,0,0.04)] dark:border-[#1b2e4b]">
            <div className="flex items-center justify-between px-5 py-4">
                <div className="flex items-center gap-2">
                    <IconBox className="h-5 w-5 text-primary" />
                    <h5 className="text-[17px] font-bold text-black dark:text-white-light">Latest Loads</h5>
                </div>
                <div className="flex items-center gap-2">
                    <button
                        type="button"
                        onClick={() => setColumnsModalOpen(true)}
                        className="btn btn-outline-dark btn-sm inline-flex items-center gap-1.5 border-[#e0e6ed] text-[#3b3f5c] hover:border-primary hover:bg-primary/5 hover:text-primary dark:border-[#1b2e4b] dark:text-[#cbd5e1]"
                        aria-label="Show or hide columns"
                    >
                        <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <rect x="3" y="4" width="18" height="16" rx="2" />
                            <path d="M9 4v16M15 4v16" />
                        </svg>
                        Columns
                    </button>
                    <Link href="/loads" className="btn btn-outline-primary btn-sm">
                        View All
                    </Link>
                    <FleetDotsMenu items={['Sort by delivery', 'Sort by status']} />
                </div>
            </div>

            {metrics.latestLoads.length === 0 ? (
                <LatestLoadsEmpty />
            ) : (
                <>
                    <div className="fleet-loads-table min-w-0 max-w-full px-4 pb-4">
                        <LatestLoadsDesktopTable rows={metrics.latestLoads} visibleColumns={visibleColumns} />
                    </div>
                    <div className="fleet-loads-cards px-3 pb-3">
                        <LatestLoadsMobileList rows={metrics.latestLoads} />
                    </div>
                </>
            )}

            <ColumnsModal
                open={columnsModalOpen}
                visibleColumns={visibleColumns}
                onToggle={toggleColumn}
                onReset={resetColumns}
                onClose={() => setColumnsModalOpen(false)}
            />
        </div>
    );
}

function LatestLoadsEmpty() {
    return (
        <div className="px-5 py-10 text-center">
            <p className="text-sm font-semibold text-black dark:text-white-light">No loads yet</p>
            <p className="mt-1 text-xs text-white-dark">Import a rate confirmation or add a load to see activity here.</p>
            <Link href="/loads/create" className="btn btn-primary btn-sm mt-4">
                + New Load
            </Link>
        </div>
    );
}

function sortValue(row: FleetLatestLoadRow, key: LatestLoadSortKey): string {
    switch (key) {
        case 'loadNumber':
            return row.loadNumber ?? '';
        case 'route':
            return row.route ?? '';
        case 'status':
            return row.status ?? '';
        case 'agent':
            return row.agent ?? '';
        case 'deliveryLabel':
            return row.deliveryLabel ?? '';
        case 'loadedMiles':
            return String(row.loadedMiles ?? -1);
        case 'grossCents':
            return String(row.grossCents ?? -1);
        case 'rpm':
            return String(row.rpm != null ? Math.round(row.rpm * 100) : -1);
        case 'truckLabel':
            return row.truckLabel ?? '';
        case 'driverName':
            return row.driverName ?? '';
    }
}

function SortableHeaderButton({
    label,
    active,
    direction,
    onClick,
}: {
    label: string;
    active: boolean;
    direction: SortDirection;
    onClick: () => void;
}) {
    return (
        <button
            type="button"
            onClick={onClick}
            className="inline-flex max-w-full items-center gap-1 pr-3 text-left text-[13px] font-bold text-black transition-colors hover:text-primary dark:text-white-light dark:hover:text-primary"
            aria-label={`Sort by ${label}`}
        >
            {active ? (
                <IconCaretDown
                    className={`h-2.5 w-2.5 shrink-0 text-primary transition-transform ${
                        direction === 'asc' ? 'rotate-180' : ''
                    }`}
                />
            ) : null}
            <span className="whitespace-nowrap">{label}</span>
        </button>
    );
}

function LatestLoadsDesktopTable({ rows, visibleColumns }: { rows: FleetLatestLoadRow[]; visibleColumns: LatestLoadSortKey[] }) {
    const visibleSet = useMemo(() => new Set(visibleColumns), [visibleColumns]);
    const usingDefaultColumns = visibleColumns.length === DEFAULT_VISIBLE_COLUMNS.length && DEFAULT_VISIBLE_COLUMNS.every((id) => visibleSet.has(id));
    const router = useRouter();
    const [sortKey, setSortKey] = useState<LatestLoadSortKey | null>(null);
    const [sortDir, setSortDir] = useState<SortDirection>('asc');
    const [containerWidth, setContainerWidth] = useState(0);

    const { getWidth, beginResize, onResizeDoubleClick, activeResizeColumnId, isCustom } = usePersistentColumnWidths({
        tableId: 'dashboard-latest-loads',
        userId: 'current',
        tenantId: 'default',
        columns: LATEST_LOADS_COLUMN_DEFS,
        syncToProfile: false,
    });

    const toggleSort = (key: LatestLoadSortKey) => {
        if (sortKey === key) {
            setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
        } else {
            setSortKey(key);
            setSortDir('asc');
        }
    };

    const sortedRows = useMemo(() => {
        if (!sortKey) {
            return rows;
        }
        return [...rows].sort((a, b) => {
            const cmp = sortValue(a, sortKey).localeCompare(sortValue(b, sortKey), undefined, { numeric: true, sensitivity: 'base' });
            return sortDir === 'asc' ? cmp : -cmp;
        });
    }, [rows, sortKey, sortDir]);

    const activeColumns = useMemo(() => {
        const selected = COLUMN_META.filter((c) => visibleSet.has(c.id));
        const layoutIds = new Set(latestLoadsResponsiveColumnIds(selected.map((c) => c.id), containerWidth, usingDefaultColumns));
        return selected.filter((c) => layoutIds.has(c.id));
    }, [containerWidth, usingDefaultColumns, visibleSet]);
    const layoutSet = useMemo(() => new Set(activeColumns.map((c) => c.id)), [activeColumns]);
    const layoutColumnIds = useMemo(() => activeColumns.map((col) => col.id), [activeColumns]);
    const baseWidths = useMemo(() => {
        const out: Record<string, number> = {};
        for (const id of layoutColumnIds) {
            out[id] = getWidth(id);
        }
        return out;
    }, [getWidth, layoutColumnIds]);
    const { containerRef, filledWidths, fillToContainer } = useFillTableColumnWidths(
        baseWidths,
        layoutColumnIds,
        !isCustom,
        undefined,
        !isCustom,
    );

    useEffect(() => {
        const element = containerRef.current;
        if (!element) {
            return;
        }
        const apply = () => setContainerWidth(element.clientWidth);
        apply();
        const observer = new ResizeObserver(apply);
        observer.observe(element);
        window.addEventListener('orientationchange', apply);
        return () => {
            observer.disconnect();
            window.removeEventListener('orientationchange', apply);
        };
    }, [containerRef]);

    const fittedWidths = useMemo(() => {
        if (isCustom) {
            return filledWidths;
        }
        return allocateLatestLoadsColumnWidths(containerWidth, layoutColumnIds, baseWidths);
    }, [baseWidths, containerWidth, filledWidths, isCustom, layoutColumnIds]);
    const widthFor = (id: LatestLoadSortKey) => fittedWidths[id] ?? filledWidths[id] ?? getWidth(id);
    const widthSum = layoutColumnIds.reduce((total, id) => total + widthFor(id), 0);
    const widthLayout = filledTableLayoutMode(fillToContainer || !isCustom);
    const colWidth = (id: LatestLoadSortKey) => tableColumnWidthStyle(widthFor(id), widthSum, widthLayout);
    const tableClass =
        widthLayout === 'percent'
            ? 'table-hover w-full table-fixed text-[13px] [&_td]:!px-2 [&_td]:!py-3 [&_th]:!px-2 [&_th]:!py-3 [&_th]:whitespace-nowrap'
            : 'table-hover w-full text-[13px] [&_td]:!px-2 [&_td]:!py-3 [&_th]:!px-2 [&_th]:!py-3 [&_th]:whitespace-nowrap';

    return (
        <div ref={containerRef} className={`min-w-0 max-w-full ${activeResizeColumnId ? 'overflow-x-hidden select-none' : isCustom ? 'overflow-x-auto' : 'overflow-x-hidden'}`}>
            <table className={tableClass}>
                <colgroup>
                    {activeColumns.map((col) => (
                        <col key={col.id} className={OPTIONAL_COLUMN_IDS.has(col.id) ? 'fleet-loads-optional' : undefined} style={colWidth(col.id)} />
                    ))}
                </colgroup>
                <thead>
                    <tr>
                        {activeColumns.map((col) => (
                            <th
                                key={col.id}
                                className={`${col.thClass ?? ''} !bg-[#f6f8fa] dark:!bg-[#1a2941]`}
                                style={colWidth(col.id)}
                                aria-sort={sortKey === col.id ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'}
                            >
                                <ResizableColumnHeader
                                    label={
                                        <SortableHeaderButton
                                            label={col.label}
                                            active={sortKey === col.id}
                                            direction={sortDir}
                                            onClick={() => toggleSort(col.id)}
                                        />
                                    }
                                    resizable
                                    active={activeResizeColumnId === col.id}
                                    onResizePointerDown={(event) => beginResize(col.id, event)}
                                    onResizeDoubleClick={onResizeDoubleClick}
                                />
                            </th>
                        ))}
                    </tr>
                </thead>
                <tbody>
                    {sortedRows.map((row) => (
                        <tr
                            key={row.id}
                            className="cursor-pointer text-black dark:text-white-dark"
                            tabIndex={0}
                            role="link"
                            onClick={() => openLoad(router, row.id)}
                            onKeyDown={(event) => loadKeyDown(event, router, row.id)}
                        >
                            {layoutSet.has('loadNumber') && (
                                <td className="relative truncate whitespace-nowrap !pl-3">
                                    <StatusTick status={row.status} />
                                    <Link
                                        href={`/loads/${row.id}`}
                                        className="font-semibold text-black hover:text-primary hover:underline dark:text-white-light"
                                        onClick={(event) => event.stopPropagation()}
                                    >
                                        {row.loadNumber}
                                    </Link>
                                </td>
                            )}
                            {layoutSet.has('route') && (
                                <td className="fleet-loads-route max-w-[240px] truncate whitespace-nowrap font-semibold text-[#3b3f5c] dark:text-white-dark" title={row.route}>
                                    {row.route}
                                </td>
                            )}
                            {layoutSet.has('status') && (
                                <td className="overflow-hidden whitespace-nowrap">
                                    <LoadStatusBadge status={row.status} />
                                </td>
                            )}
                            {layoutSet.has('agent') && (
                                <td className="truncate whitespace-nowrap font-semibold text-[#3b3f5c] dark:text-white-dark" title={row.agent}>
                                    {row.agent}
                                </td>
                            )}
                            {layoutSet.has('deliveryLabel') && (
                                <td className="truncate whitespace-nowrap font-normal text-[#888ea8]" title={row.deliveryLabel}>
                                    {latestLoadsDeliveryLabel(row.deliveryLabel, containerWidth)}
                                </td>
                            )}
                            {layoutSet.has('loadedMiles') && (
                                <td className="fleet-loads-optional truncate whitespace-nowrap font-semibold tabular-nums text-[#3b3f5c] dark:text-white-dark">
                                    {row.loadedMiles != null ? `${Math.round(row.loadedMiles).toLocaleString()} mi` : '—'}
                                </td>
                            )}
                            {layoutSet.has('grossCents') && (
                                <td className="fleet-loads-optional truncate whitespace-nowrap font-bold tabular-nums text-[#0e1726] dark:text-white-light">
                                    {row.grossCents != null ? `$${Math.round(row.grossCents / 100).toLocaleString()}` : '—'}
                                </td>
                            )}
                            {layoutSet.has('rpm') && (
                                <td className="fleet-loads-optional truncate whitespace-nowrap font-semibold tabular-nums text-success">
                                    {row.rpm != null ? `$${row.rpm.toFixed(2)}/mi` : '—'}
                                </td>
                            )}
                            {layoutSet.has('truckLabel') && (
                                <td className="fleet-loads-optional truncate whitespace-nowrap" title={row.truckLabel}>
                                    <span className="font-semibold text-primary">{row.truckLabel}</span>
                                </td>
                            )}
                            {layoutSet.has('driverName') && (
                                <td className="fleet-loads-optional !pr-3">
                                    <DriverAvatar row={row} />
                                </td>
                            )}
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}

function LatestLoadsMobileList({ rows }: { rows: FleetLatestLoadRow[] }) {
    const router = useRouter();
    return (
        <ul className="space-y-2.5">
            {rows.map((row) => (
                <li
                    key={row.id}
                    className="relative cursor-pointer overflow-hidden rounded-md bg-[#fbfcff] py-3 pl-4 pr-3 dark:bg-[#0e1726]/40"
                    tabIndex={0}
                    role="link"
                    onClick={() => openLoad(router, row.id)}
                    onKeyDown={(event) => loadKeyDown(event, router, row.id)}
                >
                    <span className={`absolute inset-y-0 left-0 w-1 ${loadStatusBarClass(row.status)}`} />
                    <div className="flex items-center gap-2">
                        <Link
                            href={`/loads/${row.id}`}
                            className="text-[15px] font-bold text-black dark:text-white-light"
                            onClick={(event) => event.stopPropagation()}
                        >
                            {row.loadNumber}
                        </Link>
                        <LoadStatusBadge status={row.status} />
                        <span className="ml-auto">
                            <DriverAvatar row={row} />
                        </span>
                    </div>
                    <p className="mt-1.5 whitespace-nowrap text-[13px] font-semibold text-[#3b3f5c] dark:text-white-dark">{row.route}</p>
                    <p className="mt-1 text-xs text-[#888ea8]">
                        Agent {row.agent} · {row.deliveryLabel} · {row.truckLabel}
                    </p>
                </li>
            ))}
        </ul>
    );
}

function StatusTick({ status }: { status: LoadStatus }) {
    return <span className={`absolute left-0 top-1/2 h-6 w-[3px] -translate-y-1/2 rounded-sm ${loadStatusBarClass(status)}`} />;
}

function DriverAvatar({ row }: { row: FleetLatestLoadRow }) {
    const initials = row.driverName
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((part) => part[0]?.toUpperCase() ?? '')
        .join('');
    if (row.driverAvatarUrl) {
        // eslint-disable-next-line @next/next/no-img-element
        return <img src={row.driverAvatarUrl} alt="" className="h-7 w-7 rounded-full object-cover" />;
    }
    return <span className="grid h-7 w-7 place-content-center rounded-full bg-[#e0e6ed] text-[10px] font-bold text-[#3b3f5c] dark:bg-dark dark:text-white-dark">{initials || '—'}</span>;
}
