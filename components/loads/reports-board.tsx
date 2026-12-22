'use client';

import IconCalendar from '@/components/icon/icon-calendar';
import { LoadsFilterCalendar } from '@/components/loads/loads-filter-calendar';
import { LoadsLineTabs } from '@/components/loads/loads-line-tabs';
import { LOADS_PAGE_TITLE, LoadsTabHeader } from '@/components/loads/loads-tab-header';
import { ResizableColumnHeader } from '@/components/table/resizable-column-header';
import { useFillTableColumnWidths } from '@/hooks/use-fill-table-column-widths';
import { usePersistentColumnWidths } from '@/hooks/use-persistent-column-widths';
import type { CostProfileRecord } from '@/lib/cost-profile/types';
import { hydrateFuelPurchases, type SerializedFuelPurchase } from '@/lib/fuel/types';
import type { DispatchLoad } from '@/lib/loads/dispatch';
import {
    DEFAULT_REPORTS_DATE_PRESET,
    REPORTS_ANCHOR_COLUMN,
    REPORTS_COLUMNS,
    REPORTS_COLUMN_LABELS,
    REPORTS_DATE_PRESETS,
    REPORTS_DATE_PRESET_LABELS,
    REPORTS_TABLE_ID,
    REPORTS_TOGGLEABLE_COLUMNS,
    buildReportsSnapshot,
    formatReportDollars,
    formatReportMiles,
    formatReportNetPerMile,
    formatReportRate,
    formatReportsPickerDate,
    isReportableLoad,
    matchingReportsPreset,
    reportsPresetRange,
    reportsRangeForSelection,
    reportsRangeLabel,
    type ReportsColumnId,
    type ReportsDatePreset,
    type ReportsTruckRow,
} from '@/lib/loads/reports';
import type { ColumnWidthDef, LayoutWidthBucket } from '@/lib/table/column-width-persistence';
import { MantineProvider, createTheme } from '@mantine/core';
import '@mantine/core/styles.layer.css';
import { DataTable } from 'mantine-datatable';
import 'mantine-datatable/styles.layer.css';
import { useBodyDarkMantineScheme } from '@/hooks/use-body-dark-mantine-scheme';
import { useEffect, useMemo, useRef, useState } from 'react';

const DESKTOP_WIDTHS: Record<ReportsColumnId, number> = {
    truck: 120,
    loads: 80,
    miles: 96,
    revenue: 112,
    driver: 104,
    fuel: 96,
    truckCost: 112,
    netEarnings: 124,
    netPerMile: 104,
};

const TABLET_WIDTHS: Record<ReportsColumnId, number> = {
    truck: 88,
    loads: 62,
    miles: 66,
    revenue: 78,
    driver: 66,
    fuel: 58,
    truckCost: 92,
    netEarnings: 108,
    netPerMile: 90,
};

const MIN_MAX: Record<ReportsColumnId, { minWidth: number; maxWidth: number }> = {
    truck: { minWidth: 76, maxWidth: 200 },
    loads: { minWidth: 54, maxWidth: 120 },
    miles: { minWidth: 56, maxWidth: 140 },
    revenue: { minWidth: 68, maxWidth: 180 },
    driver: { minWidth: 58, maxWidth: 160 },
    fuel: { minWidth: 52, maxWidth: 160 },
    truckCost: { minWidth: 86, maxWidth: 180 },
    netEarnings: { minWidth: 102, maxWidth: 200 },
    netPerMile: { minWidth: 84, maxWidth: 160 },
};

function reportsColumnDefsForBucket(bucket: LayoutWidthBucket): ColumnWidthDef[] {
    const defaults = bucket === 'tablet' ? TABLET_WIDTHS : DESKTOP_WIDTHS;
    return REPORTS_COLUMNS.map((id) => ({ id, defaultWidth: defaults[id], ...MIN_MAX[id] }));
}

type ToggleableColumn = (typeof REPORTS_TOGGLEABLE_COLUMNS)[number];

function defaultVisibility(): Record<ToggleableColumn, boolean> {
    return Object.fromEntries(REPORTS_TOGGLEABLE_COLUMNS.map((id) => [id, true])) as Record<ToggleableColumn, boolean>;
}

function visibilityKey(userId: string, tenantId: string) {
    return `tevu:reports-columns:v1:${userId}:${tenantId}`;
}

const mantineTheme = createTheme({
    primaryColor: 'vristo',
    colors: {
        vristo: ['#eaf1ff', '#d4e2ff', '#a8c4ff', '#7ca5ff', '#5087ff', '#4361ee', '#3b56d6', '#3149b8', '#283c9a', '#1f2f7c'],
    },
});

function moneyTone(cents: number): string {
    if (cents > 0) {
        return 'text-[#00ab55]';
    }
    if (cents < 0) {
        return 'text-[#e7515a]';
    }
    return 'text-[#0e1726] dark:text-white-light';
}

export function ReportsBoard({
    loads,
    purchases,
    costProfile,
    fallbackTruckUnit,
    error,
    hasCarrier,
    tenantId,
    userId,
    ssrLayoutBucket,
    ssrTableContainerWidth,
    visualInlineChrome = false,
}: {
    loads: DispatchLoad[];
    purchases: SerializedFuelPurchase[];
    costProfile: CostProfileRecord;
    fallbackTruckUnit: string | null;
    error: string | null;
    hasCarrier: boolean;
    tenantId: string;
    userId: string;
    ssrLayoutBucket?: LayoutWidthBucket;
    ssrTableContainerWidth?: number;
    visualInlineChrome?: boolean;
}) {
    const mantineScheme = useBodyDarkMantineScheme();
    const now = useMemo(() => new Date(), []);
    const defaultRange = useMemo(() => reportsPresetRange(DEFAULT_REPORTS_DATE_PRESET, now), [now]);
    const [preset, setPreset] = useState<ReportsDatePreset>(DEFAULT_REPORTS_DATE_PRESET);
    const [fromIso, setFromIso] = useState(defaultRange.startIso);
    const [toIso, setToIso] = useState(defaultRange.endIso);
    const [picker, setPicker] = useState<'from' | 'to' | null>(null);
    const [calendarMonth, setCalendarMonth] = useState(() => new Date(now.getFullYear(), now.getMonth(), 1));
    const [columnsOpen, setColumnsOpen] = useState(false);
    const [visibility, setVisibility] = useState(defaultVisibility);
    const columnsPanelRef = useRef<HTMLDivElement>(null);
    const pickerRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (!userId || !tenantId) {
            return;
        }
        try {
            const raw = window.localStorage.getItem(visibilityKey(userId, tenantId));
            if (!raw) {
                return;
            }
            const parsed = JSON.parse(raw) as Partial<Record<ToggleableColumn, boolean>>;
            setVisibility({ ...defaultVisibility(), ...parsed });
        } catch {
            setVisibility(defaultVisibility());
        }
    }, [tenantId, userId]);

    const persistVisibility = (next: Record<ToggleableColumn, boolean>) => {
        setVisibility(next);
        if (userId && tenantId) {
            window.localStorage.setItem(visibilityKey(userId, tenantId), JSON.stringify(next));
        }
    };

    const widths = usePersistentColumnWidths({
        tableId: REPORTS_TABLE_ID,
        userId,
        tenantId,
        columns: reportsColumnDefsForBucket,
        syncToProfile: false,
        ssrLayoutBucket,
    });

    const visibleColumnIds = useMemo(
        () => REPORTS_COLUMNS.filter((id) => id === REPORTS_ANCHOR_COLUMN || visibility[id as ToggleableColumn]),
        [visibility],
    );

    const baseWidths = useMemo(() => {
        const out: Record<string, number> = {};
        for (const id of visibleColumnIds) {
            out[id] = widths.getWidth(id);
        }
        return out;
    }, [visibleColumnIds, widths]);

    const { containerRef, filledWidths } = useFillTableColumnWidths(
        baseWidths,
        visibleColumnIds,
        widths.bucket === 'desktop' && !widths.isCustom,
        ssrTableContainerWidth,
        widths.bucket === 'tablet' && !widths.isCustom,
    );
    const clampedWidths = useMemo(() => {
        const next: Record<string, number> = {};
        for (const id of visibleColumnIds) {
            const min = MIN_MAX[id]?.minWidth ?? 0;
            next[id] = Math.max(min, filledWidths[id] ?? widths.getWidth(id));
        }
        return next;
    }, [filledWidths, visibleColumnIds, widths]);
    const sum = visibleColumnIds.reduce((total, id) => total + (clampedWidths[id] ?? 0), 0);
    const columnWidth = (id: string) => {
        const px = clampedWidths[id] ?? widths.getWidth(id);
        return sum > 0 ? `${(px / sum) * 100}%` : px;
    };

    const range = useMemo(() => reportsRangeForSelection(preset, fromIso, toIso, now), [fromIso, now, preset, toIso]);
    const fuelRows = useMemo(() => hydrateFuelPurchases(purchases), [purchases]);
    const snapshot = useMemo(
        () =>
            buildReportsSnapshot({
                loads,
                purchases: fuelRows,
                costProfile,
                fallbackTruckUnit,
                range,
                rangeLabel: reportsRangeLabel(preset === 'custom' ? matchingReportsPreset(range.startIso, range.endIso, now) : preset),
            }),
        [costProfile, fallbackTruckUnit, fuelRows, loads, now, preset, range],
    );

    const applyRange = (nextFrom: string, nextTo: string) => {
        const start = nextFrom <= nextTo ? nextFrom : nextTo;
        const end = nextFrom <= nextTo ? nextTo : nextFrom;
        setFromIso(start);
        setToIso(end);
        setPreset(matchingReportsPreset(start, end, now));
    };

    const selectPreset = (next: Exclude<ReportsDatePreset, 'custom'>) => {
        const nextRange = reportsPresetRange(next, now);
        setPreset(next);
        setFromIso(nextRange.startIso);
        setToIso(nextRange.endIso);
        setPicker(null);
        setCalendarMonth(new Date(nextRange.end.getFullYear(), nextRange.end.getMonth(), 1));
    };

    useEffect(() => {
        if (!picker && !columnsOpen) {
            return;
        }
        const onPointer = (event: PointerEvent) => {
            const target = event.target as Node | null;
            if (picker && pickerRef.current && target && !pickerRef.current.contains(target)) {
                setPicker(null);
            }
            if (columnsOpen && columnsPanelRef.current && target && !columnsPanelRef.current.contains(target)) {
                setColumnsOpen(false);
            }
        };
        window.addEventListener('pointerdown', onPointer);
        return () => window.removeEventListener('pointerdown', onPointer);
    }, [columnsOpen, picker]);

    const exportCsv = async () => {
        const { exportLoadsReportsCsv } = await import('@/app/(defaults)/loads/reports-actions');
        const result = await exportLoadsReportsCsv({ fromIso, toIso, columns: visibleColumnIds });
        if (!result.ok) {
            return;
        }
        const blob = new Blob([result.csv], { type: 'text/csv;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = result.filename;
        document.body.appendChild(link);
        link.click();
        link.remove();
        URL.revokeObjectURL(url);
    };

    const header = (id: ReportsColumnId) => (
        <ResizableColumnHeader
            label={REPORTS_COLUMN_LABELS[id]}
            resizable
            noTruncate
            active={widths.activeResizeColumnId === id}
            onResizePointerDown={(event) => widths.beginResize(id, event)}
            onResizeDoubleClick={widths.onResizeDoubleClick}
        />
    );

    const columns = visibleColumnIds.map((id) => {
        const footerValue = (() => {
            switch (id) {
                case 'truck':
                    return 'Total';
                case 'loads':
                    return String(snapshot.totals.loadCount);
                case 'miles':
                    return formatReportMiles(snapshot.totals.miles);
                case 'revenue':
                    return formatReportDollars(snapshot.totals.revenueCents);
                case 'driver':
                    return formatReportDollars(snapshot.totals.driverCents);
                case 'fuel':
                    return formatReportDollars(snapshot.totals.fuelCents);
                case 'truckCost':
                    return formatReportDollars(snapshot.totals.truckCostCents);
                case 'netEarnings':
                    return formatReportDollars(snapshot.totals.netEarningsCents);
                case 'netPerMile':
                    return formatReportNetPerMile(snapshot.totals.netPerMile);
                default: {
                    const exhaustive: never = id;
                    return exhaustive;
                }
            }
        })();
        return {
            accessor: id,
            title: header(id),
            width: columnWidth(id),
            footer: (
                <span className={`whitespace-nowrap font-bold tabular-nums ${id === 'netEarnings' ? moneyTone(snapshot.totals.netEarningsCents) : id === 'netPerMile' ? 'text-primary' : ''}`}>
                    {footerValue}
                </span>
            ),
            render: (row: ReportsTruckRow) => {
                if (id === 'truck') {
                    return (
                        <span className="inline-flex items-center gap-2 whitespace-nowrap font-bold text-[#0e1726] dark:text-white-light">
                            <span aria-hidden className="inline-block h-6 w-[3px] rounded-[2px] bg-[#4361ee]" />
                            {row.truckLabel}
                        </span>
                    );
                }
                if (id === 'loads') {
                    return <span className="whitespace-nowrap tabular-nums">{row.loadCount}</span>;
                }
                if (id === 'miles') {
                    return <span className="whitespace-nowrap tabular-nums">{formatReportMiles(row.miles)}</span>;
                }
                if (id === 'revenue') {
                    return <span className="whitespace-nowrap tabular-nums">{formatReportDollars(row.revenueCents)}</span>;
                }
                if (id === 'driver') {
                    return <span className="whitespace-nowrap tabular-nums">{formatReportDollars(row.driverCents)}</span>;
                }
                if (id === 'fuel') {
                    return <span className="whitespace-nowrap tabular-nums">{formatReportDollars(row.fuelCents)}</span>;
                }
                if (id === 'truckCost') {
                    return <span className="whitespace-nowrap tabular-nums">{formatReportDollars(row.truckCostCents)}</span>;
                }
                if (id === 'netEarnings') {
                    return <span className={`whitespace-nowrap font-semibold tabular-nums ${moneyTone(row.netEarningsCents)}`}>{formatReportDollars(row.netEarningsCents)}</span>;
                }
                return <span className="whitespace-nowrap font-semibold tabular-nums text-primary">{formatReportNetPerMile(row.netPerMile)}</span>;
            },
        };
    });

    const actions = () => (
        <div className="flex min-w-0 justify-end">
            <button type="button" className="btn btn-outline-primary h-[38px] min-h-[38px] whitespace-nowrap px-4 text-sm" onClick={exportCsv} disabled={snapshot.rows.length === 0}>
                Export CSV
            </button>
        </div>
    );

    const { kpis } = snapshot;
    const milesFootnote =
        kpis.totalMiles > 0
            ? `Miles = loaded + deadhead (${formatReportMiles(kpis.loadedMiles)} + ${formatReportMiles(kpis.deadheadMiles)})`
            : 'Miles = loaded + deadhead';

    const chromeTitle = <h1 className={LOADS_PAGE_TITLE}>Reports</h1>;

    return (
        <div data-reports-board className="pb-24 lg:pb-0">
            {visualInlineChrome ? (
                <div className="mb-6 flex min-w-0 flex-col gap-4 lg:mb-8">
                    <div className="flex min-w-0 flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                        {chromeTitle}
                        <div className="hidden min-w-0 justify-end lg:flex">{actions()}</div>
                    </div>
                    <LoadsLineTabs role="tenant_owner" />
                    <div className="flex min-w-0 justify-end lg:hidden">{actions()}</div>
                </div>
            ) : (
                <LoadsTabHeader title={chromeTitle} actions={actions} />
            )}
            {!hasCarrier ? (
                <div className="panel">
                    <h2 className="text-lg font-semibold text-black dark:text-white-light">No active carrier</h2>
                    <p className="mt-2 text-sm text-white-dark">Reports are stored on a carrier account. This profile does not have an active membership.</p>
                </div>
            ) : error ? (
                <div className="panel">
                    <p className="text-sm text-white-dark">{error}</p>
                </div>
            ) : (
                <>
                    <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4 md:gap-4">
                        <ReportKpi label="Gross" value={formatReportDollars(kpis.grossCents)} detail={`${kpis.loadCount} load${kpis.loadCount === 1 ? '' : 's'} · ${kpis.rangeLabel}`} />
                        <ReportKpi label="Loaded Miles" value={formatReportMiles(kpis.loadedMiles, true)} detail={`${kpis.loadedPercent}% loaded`} />
                        <ReportKpi label="Deadhead Miles" value={formatReportMiles(kpis.deadheadMiles, true)} detail={`${kpis.deadheadPercent}% deadhead`} />
                        <ReportKpi label="Rate per Mile" value={formatReportRate(kpis.ratePerMile)} detail="Gross ÷ loaded miles" />
                    </div>
                    <div className="panel relative !p-3 md:!p-4 xl:!p-5">
                        <div className="mb-4 flex min-w-0 flex-col gap-3 xl:flex-row xl:items-start xl:justify-between">
                            <div className="flex min-w-0 flex-wrap gap-2">
                                {REPORTS_DATE_PRESETS.map((item) => {
                                    const active = preset === item;
                                    return (
                                        <button
                                            key={item}
                                            type="button"
                                            className={`inline-flex h-9 items-center rounded-full border px-3 text-[13px] font-semibold ${
                                                active ? 'border-[#4361ee] bg-[#4361ee] text-white' : 'border-[#e0e6ed] bg-white text-[#3b3f5c] dark:border-[#17263c] dark:bg-black dark:text-white-light'
                                            }`}
                                            onClick={() => selectPreset(item)}
                                        >
                                            {REPORTS_DATE_PRESET_LABELS[item]}
                                        </button>
                                    );
                                })}
                            </div>
                            <div ref={pickerRef} className="relative flex min-w-0 flex-col gap-2 sm:flex-row sm:items-end sm:justify-end">
                                <div className="flex min-w-0 items-end justify-end gap-2">
                                    <button
                                        type="button"
                                        className="h-9 shrink-0 text-[13px] font-semibold text-primary"
                                        onClick={() => {
                                            setColumnsOpen((open) => !open);
                                            setPicker(null);
                                        }}
                                        aria-expanded={columnsOpen}
                                    >
                                        Columns
                                    </button>
                                    <DatePickerField
                                        label="From"
                                        value={fromIso}
                                        active={picker === 'from'}
                                        onOpen={() => {
                                            setPicker((current) => (current === 'from' ? null : 'from'));
                                            setColumnsOpen(false);
                                            setCalendarMonth(new Date(Number(fromIso.slice(0, 4)), Number(fromIso.slice(5, 7)) - 1, 1));
                                        }}
                                    />
                                    <DatePickerField
                                        label="To"
                                        value={toIso}
                                        active={picker === 'to'}
                                        onOpen={() => {
                                            setPicker((current) => (current === 'to' ? null : 'to'));
                                            setColumnsOpen(false);
                                            setCalendarMonth(new Date(Number(toIso.slice(0, 4)), Number(toIso.slice(5, 7)) - 1, 1));
                                        }}
                                    />
                                </div>
                                {picker ? (
                                    <div className="absolute end-0 top-[calc(100%+8px)] z-30 w-[min(320px,calc(100vw-2rem))]">
                                        <LoadsFilterCalendar
                                            month={calendarMonth}
                                            onMonthChange={setCalendarMonth}
                                            rangeFrom={fromIso}
                                            rangeTo={toIso}
                                            onSelectDay={(iso) => {
                                                if (picker === 'from') {
                                                    applyRange(iso, toIso);
                                                } else {
                                                    applyRange(fromIso, iso);
                                                }
                                                setPicker(null);
                                            }}
                                        />
                                    </div>
                                ) : null}
                                {columnsOpen ? (
                                    <div
                                        ref={columnsPanelRef}
                                        className="absolute end-0 top-[calc(100%+8px)] z-30 w-[min(360px,calc(100vw-2rem))] rounded-[8px] border border-[#e0e6ed] bg-white p-4 shadow-[0px_10px_12px_rgba(14,23,38,0.16)] dark:border-[#17263c] dark:bg-[#0e1726]"
                                    >
                                        <div className="mb-2 flex items-center justify-between">
                                            <p className="text-[13px] font-semibold">Columns</p>
                                            <button
                                                type="button"
                                                className="text-xs font-semibold text-primary"
                                                onClick={() => {
                                                    persistVisibility(defaultVisibility());
                                                    widths.resetWidths();
                                                }}
                                            >
                                                Reset Defaults
                                            </button>
                                        </div>
                                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                                            <label className="flex items-center gap-2 text-sm font-semibold text-[#888ea8]">
                                                <input type="checkbox" className="form-checkbox" checked disabled />
                                                {REPORTS_COLUMN_LABELS.truck}
                                                <span className="text-[11px] font-semibold">Always on</span>
                                            </label>
                                            {REPORTS_TOGGLEABLE_COLUMNS.map((id) => (
                                                <label key={id} className="flex items-center gap-2 text-sm font-semibold">
                                                    <input
                                                        type="checkbox"
                                                        className="form-checkbox"
                                                        checked={visibility[id]}
                                                        onChange={(event) => persistVisibility({ ...visibility, [id]: event.target.checked })}
                                                    />
                                                    {REPORTS_COLUMN_LABELS[id]}
                                                </label>
                                            ))}
                                        </div>
                                    </div>
                                ) : null}
                            </div>
                        </div>
                        <p className="mb-3 text-[12px] text-[#888ea8]">Changing the date range updates the 4 cards above and this table.</p>
                        {snapshot.rows.length === 0 ? (
                            <p className="text-sm text-white-dark">
                                {loads.filter(isReportableLoad).length === 0 ? 'No loads to report yet.' : 'No loads in this date range.'}
                            </p>
                        ) : (
                            <>
                                <div className="reports-profit-cards space-y-3">
                                    {snapshot.rows.map((row) => (
                                        <article key={row.id} className="relative rounded-md border border-[#e0e6ed] p-3 dark:border-[#17263c]">
                                            <span aria-hidden className="absolute left-0 top-4 h-6 w-[3px] rounded-[2px] bg-[#4361ee]" />
                                            <div className="flex items-start justify-between gap-2 ps-2">
                                                <p className="font-bold text-[#0e1726] dark:text-white-light">{row.truckLabel}</p>
                                                <p className="text-[13px] font-semibold tabular-nums text-primary">{formatReportNetPerMile(row.netPerMile)}</p>
                                            </div>
                                            <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1.5 ps-2 text-sm">
                                                <MobileStat label="Loads" value={String(row.loadCount)} />
                                                <MobileStat label="Miles" value={formatReportMiles(row.miles)} />
                                                <MobileStat label="Revenue" value={formatReportDollars(row.revenueCents)} />
                                                <MobileStat label="Driver" value={formatReportDollars(row.driverCents)} />
                                                <MobileStat label="Fuel" value={formatReportDollars(row.fuelCents)} />
                                                <MobileStat label="Truck Cost" value={formatReportDollars(row.truckCostCents)} />
                                                <MobileStat label="Net Earnings" value={formatReportDollars(row.netEarningsCents)} valueClass={moneyTone(row.netEarningsCents)} />
                                                <MobileStat label="Net / Mile" value={formatReportNetPerMile(row.netPerMile)} valueClass="text-primary" />
                                            </dl>
                                        </article>
                                    ))}
                                    <article className="rounded-md border border-[#e0e6ed] bg-[#f6f8fa] p-3 dark:border-[#17263c] dark:bg-[#1a2941]">
                                        <p className="font-bold">
                                            Total · {snapshot.totals.truckCount} truck{snapshot.totals.truckCount === 1 ? '' : 's'}
                                        </p>
                                        <p className="mt-2 text-sm">
                                            Loads {snapshot.totals.loadCount} · Miles {formatReportMiles(snapshot.totals.miles)}
                                        </p>
                                        <p className="text-sm">Revenue {formatReportDollars(snapshot.totals.revenueCents)}</p>
                                        <p className="text-sm">
                                            Driver {formatReportDollars(snapshot.totals.driverCents)} · Fuel {formatReportDollars(snapshot.totals.fuelCents)}
                                        </p>
                                        <p className="text-sm">Truck Cost {formatReportDollars(snapshot.totals.truckCostCents)}</p>
                                        <div className="mt-2 flex items-center justify-between gap-2 text-sm font-semibold">
                                            <span className={moneyTone(snapshot.totals.netEarningsCents)}>Net {formatReportDollars(snapshot.totals.netEarningsCents)}</span>
                                            <span className="text-primary">{formatReportNetPerMile(snapshot.totals.netPerMile)}</span>
                                        </div>
                                    </article>
                                </div>
                                <div ref={containerRef} className="reports-profit-table loads-dispatch-datatable datatables min-w-0 w-full overflow-x-auto">
                                    <MantineProvider theme={mantineTheme} forceColorScheme={mantineScheme}>
                                        <DataTable
                                            highlightOnHover
                                            withTableBorder={false}
                                            minHeight={160}
                                            idAccessor="id"
                                            records={snapshot.rows}
                                            columns={columns}
                                            withColumnBorders={false}
                                            noRecordsText="No loads in this date range."
                                            classNames={{ header: '!bg-[#f6f8fa] dark:!bg-[#1a2941]', footer: '!bg-[#f6f8fa] font-bold dark:!bg-[#1a2941]' }}
                                        />
                                    </MantineProvider>
                                </div>
                            </>
                        )}
                        <div className="mt-4 flex flex-col gap-1 pr-24 text-left text-[12px] text-[#888ea8] sm:flex-row sm:items-start sm:justify-between sm:pr-28 lg:pr-0">
                            <p>Each row is one truck for the selected range. {milesFootnote}.</p>
                            <p className="text-left sm:text-right">Net Earnings = Revenue − Driver − Fuel − Truck Cost</p>
                        </div>
                    </div>
                </>
            )}
        </div>
    );
}

function ReportKpi({ label, value, detail }: { label: string; value: string; detail: string }) {
    return (
        <article className="rounded-[6px] bg-white px-4 py-3 shadow-[0px_2px_6px_0px_rgba(0,0,0,0.04)] dark:bg-[#0e1726] md:min-h-[104px] md:px-5 md:py-4">
            <p className="text-[13px] font-semibold text-[#888ea8]">{label}</p>
            <p className="mt-1 text-2xl font-bold leading-none text-[#0e1726] tabular-nums dark:text-white-light md:text-[24px]">{value}</p>
            <p className="mt-2 text-xs text-[#888ea8]">{detail}</p>
        </article>
    );
}

function DatePickerField({ label, value, active, onOpen }: { label: string; value: string; active: boolean; onOpen: () => void }) {
    return (
        <div className="min-w-0">
            <p className="mb-1 text-[12px] font-semibold text-[#888ea8]">{label}</p>
            <button
                type="button"
                className={`flex h-9 min-w-[148px] items-center justify-between gap-2 rounded-[6px] border bg-white px-3 text-left text-[13px] font-semibold dark:bg-black ${
                    active ? 'border-[#4361ee] text-[#4361ee]' : 'border-[#e0e6ed] text-[#3b3f5c] dark:border-[#17263c] dark:text-white-light'
                }`}
                onClick={onOpen}
            >
                <span className="truncate">{formatReportsPickerDate(value)}</span>
                <IconCalendar className={`h-4 w-4 shrink-0 ${active ? 'text-[#4361ee]' : 'text-[#888ea8]'}`} />
            </button>
        </div>
    );
}

function MobileStat({ label, value, valueClass = '' }: { label: string; value: string; valueClass?: string }) {
    return (
        <div className="flex items-baseline justify-between gap-2">
            <dt className="text-[#888ea8]">{label}</dt>
            <dd className={`font-semibold tabular-nums text-[#0e1726] dark:text-white-light ${valueClass}`.trim()}>{value}</dd>
        </div>
    );
}
