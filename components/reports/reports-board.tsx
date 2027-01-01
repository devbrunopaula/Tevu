'use client';

import IconCalendar from '@/components/icon/icon-calendar';
import IconCaretDown from '@/components/icon/icon-caret-down';
import IconDownload from '@/components/icon/icon-download';
import IconFilter from '@/components/icon/icon-filter';
import IconLayout from '@/components/icon/icon-layout';
import IconPrinter from '@/components/icon/icon-printer';
import IconShare from '@/components/icon/icon-share';
import { ExpenseDonutChart, HorizontalTopChart, RevenueYearChart, SettledMonthChart, WaterfallChart } from '@/components/reports/reports-charts';
import { ReportsColumnsMenu, ReportsDataTable, defaultVisibility, readVisibility } from '@/components/reports/reports-table';
import { formatDelta, formatMiles, formatReportDay, formatReportDayYear, formatRpm, formatUsd, formatUsdExact } from '@/lib/reports/format';
import { reportsHref } from '@/lib/reports/query';
import {
    ANNUAL_BILL_COLUMN_LABELS,
    ANNUAL_BILL_COLUMNS,
    ANNUAL_BILL_WIDTHS,
    ANNUAL_WEEK_COLUMN_LABELS,
    ANNUAL_WEEK_COLUMNS,
    ANNUAL_WEEK_WIDTHS,
    DEDUCTION_COLUMN_LABELS,
    DEDUCTION_COLUMNS,
    DEDUCTION_WIDTHS,
    EXPENSE_COLUMN_LABELS,
    EXPENSE_COLUMNS,
    EXPENSE_WIDTHS,
    LOADS_DETAIL_COLUMN_LABELS,
    LOADS_DETAIL_COLUMNS,
    LOADS_DETAIL_WIDTHS,
    PROFIT_COLUMN_LABELS,
    PROFIT_COLUMNS,
    PROFIT_WIDTHS,
    REPORTS_ANNUAL_BILLS_TABLE_ID,
    REPORTS_ANNUAL_WEEKS_TABLE_ID,
    REPORTS_EXPENSES_TABLE_ID,
    REPORTS_LOADS_TABLE_ID,
    REPORTS_PROFIT_TABLE_ID,
    REPORTS_WEEKLY_DEDUCTIONS_TABLE_ID,
    REPORTS_WEEKLY_TABLE_ID,
    WEEKLY_COLUMN_LABELS,
    WEEKLY_COLUMNS,
    WEEKLY_WIDTHS,
    type AnnualBillColumnId,
    type AnnualWeekColumnId,
    type DeductionColumnId,
    type ExpenseColumnId,
    type LoadsDetailColumnId,
    type ProfitColumnId,
    type WeeklyColumnId,
} from '@/lib/reports/table-columns';
import {
    REPORT_PERIODS,
    REPORT_PERIOD_LABELS,
    REPORT_SHEET_LABELS,
    REPORT_SHEETS,
    REPORT_TAB_LABELS,
    REPORT_TABS,
    type AnnualBillRow,
    type AnnualWeekRow,
    type DeductionRow,
    type ExpenseRow,
    type KpiDelta,
    type LoadsDetailRow,
    type ProfitabilityRow,
    type ReportFilters,
    type ReportSnapshot,
    type TopLimit,
    type TopMetric,
    type WeeklyFreightRow,
} from '@/lib/reports/types';
import { toast } from '@/lib/ui/toast';
import type { LayoutWidthBucket } from '@/lib/table/column-width-persistence';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

function deltaClass(delta: KpiDelta): string {
    if (delta.direction === 'up') {
        return 'bg-[#ddf5f0] text-[#00ab55]';
    }
    if (delta.direction === 'down') {
        return 'bg-[#fff5f5] text-[#e7515a]';
    }
    return 'bg-[#eef1f6] text-white-dark';
}

function KpiCard({ label, value, hint, delta }: { label: string; value: string; hint: string; delta?: KpiDelta }) {
    return (
        <article className="rounded-lg border border-[#e0e6ed] bg-white p-[15px] shadow-none dark:border-[#1b2e4b] dark:bg-black">
            <p className="text-xs font-semibold text-white-dark">{label}</p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
                <p className="whitespace-nowrap text-[22px] font-bold leading-none text-[#001C56] dark:text-white-light">{value}</p>
                {delta ? <span className={`shrink-0 rounded px-1.5 py-0.5 text-[11px] font-bold ${deltaClass(delta)}`}>{formatDelta(delta.deltaPercent)}</span> : null}
            </div>
            <p className="mt-2 text-[11px] text-white-dark">{hint}</p>
        </article>
    );
}

function downloadBlob(blob: Blob, filename: string) {
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    anchor.click();
    URL.revokeObjectURL(url);
}

function statusClass(status: string): string {
    const key = status.toLowerCase();
    if (key === 'settled') {
        return 'text-[#00ab55]';
    }
    if (key === 'delivered') {
        return 'text-primary';
    }
    return 'text-[#515365]';
}

function visibilityStorageKey(tableId: string, userId: string, tenantId: string) {
    return `tevu:${tableId}-columns:v1:${userId}:${tenantId}`;
}

export function ReportsBoard({
    snapshot,
    userId,
    tenantId,
    ssrLayoutBucket,
}: {
    snapshot: ReportSnapshot;
    userId: string;
    tenantId: string;
    ssrLayoutBucket?: LayoutWidthBucket;
}) {
    const router = useRouter();
    const filters = snapshot.filters;
    const [exportOpen, setExportOpen] = useState(false);
    const [include, setInclude] = useState<'view' | 'all'>('view');
    const [filterSheet, setFilterSheet] = useState(false);
    const [shareOpen, setShareOpen] = useState(false);
    const [chartIndex, setChartIndex] = useState(0);
    const [fullscreen, setFullscreen] = useState(false);
    const exportRef = useRef<HTMLDivElement>(null);
    const years = useMemo(() => {
        const current = new Date().getFullYear();
        return [current, current - 1, current - 2, current - 3];
    }, []);

    useEffect(() => {
        if (!exportOpen) {
            return;
        }
        const onPointer = (event: MouseEvent) => {
            if (exportRef.current && !exportRef.current.contains(event.target as Node)) {
                setExportOpen(false);
            }
        };
        window.addEventListener('mousedown', onPointer);
        return () => window.removeEventListener('mousedown', onPointer);
    }, [exportOpen]);

    const go = (patch: Partial<ReportFilters>) => {
        router.replace(reportsHref(filters, patch));
    };

    const exportFile = async (format: 'csv' | 'xlsx' | 'pdf') => {
        try {
            const params = new URLSearchParams(reportsHref(filters).split('?')[1] ?? '');
            params.set('format', format);
            params.set('include', include);
            const response = await fetch(`/api/reports/export?${params.toString()}`);
            if (!response.ok) {
                const body = (await response.json().catch(() => null)) as { error?: string } | null;
                throw new Error(body?.error || 'Export failed.');
            }
            const blob = await response.blob();
            const filename = response.headers.get('content-disposition')?.match(/filename="([^"]+)"/)?.[1] ?? `tevu-reports.${format === 'xlsx' ? 'xlsx' : format}`;
            downloadBlob(blob, filename);
            toast.success(format === 'pdf' ? 'PDF report downloaded.' : format === 'xlsx' ? 'Excel workbook downloaded.' : 'CSV downloaded.');
            setExportOpen(false);
            setShareOpen(false);
        } catch (error) {
            toast.error(error instanceof Error ? error.message : 'Export failed.');
        }
    };

    const openPrint = () => {
        toast.success('Print preview ready.');
        router.push(`/reports/print?${reportsHref(filters).split('?')[1] ?? ''}`);
    };

    const toggleFullscreen = async () => {
        try {
            if (!document.fullscreenElement) {
                await document.documentElement.requestFullscreen();
                setFullscreen(true);
            } else {
                await document.exitFullscreen();
                setFullscreen(false);
            }
        } catch {
            toast.error('Fullscreen is not available.');
        }
    };

    const overviewCharts = [
        { title: 'Revenue vs previous year', node: <RevenueYearChart points={snapshot.revenueByMonth} year={filters.year} /> },
        {
            title: 'Where the money goes',
            node: (
                <>
                    <ExpenseDonutChart slices={snapshot.expenses} totalCents={snapshot.expenseTotalCents} />
                    <ExpenseLegend snapshot={snapshot} />
                </>
            ),
        },
        { title: 'Settled amount by month', node: <SettledMonthChart points={snapshot.settledByMonth} year={filters.year} /> },
    ];

    return (
        <div className={`reports-page min-w-0 ${fullscreen ? 'bg-white dark:bg-black' : ''}`} data-reports-page data-user={userId} data-tenant={tenantId}>
            <div className="flex items-start justify-between gap-3">
                <h1 className="text-[22px] font-bold leading-none text-[#001C56] dark:text-white-light">Reports</h1>
                <button type="button" className="btn btn-primary h-10 gap-2 md:hidden" onClick={() => setShareOpen(true)}>
                    <IconShare className="h-4 w-4" />
                    Share
                </button>
            </div>

            <div className="mt-[10px] hidden items-center justify-between gap-3 md:flex">
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <div className="flex h-10 items-center gap-0.5 rounded-lg bg-[#eef1f6] p-[3px] dark:bg-[#1b2e4b]">
                        {REPORT_PERIODS.map((period) => (
                            <button
                                key={period}
                                type="button"
                                className={`h-[34px] rounded-md px-3 text-xs font-semibold ${filters.period === period ? 'bg-white font-bold text-primary shadow-sm dark:bg-black' : 'text-[#515365]'}`}
                                onClick={() => go({ period })}
                            >
                                {period === 'custom' ? 'Custom' : REPORT_PERIOD_LABELS[period]}
                            </button>
                        ))}
                    </div>
                    <select className="form-select h-10 w-[92px] rounded-lg" value={filters.year} onChange={(event) => go({ year: Number(event.target.value) })}>
                        {years.map((year) => (
                            <option key={year} value={year}>
                                {year}
                            </option>
                        ))}
                    </select>
                    <select className="form-select h-10 w-[124px] rounded-lg" value={filters.truck} onChange={(event) => go({ truck: event.target.value })}>
                        <option value="all">All trucks</option>
                        {snapshot.trucks.map((truck) => (
                            <option key={truck} value={truck}>
                                {truck}
                            </option>
                        ))}
                    </select>
                    <select className="form-select h-10 w-[128px] rounded-lg" value={filters.driver} onChange={(event) => go({ driver: event.target.value })}>
                        <option value="all">All drivers</option>
                        {snapshot.drivers.map((driver) => (
                            <option key={driver} value={driver}>
                                {driver}
                            </option>
                        ))}
                    </select>
                    {filters.period === 'custom' ? (
                        <>
                            <input className="form-input h-10 w-[140px] rounded-lg" type="date" value={filters.from ?? ''} onChange={(event) => go({ from: event.target.value, period: 'custom' })} />
                            <input className="form-input h-10 w-[140px] rounded-lg" type="date" value={filters.to ?? ''} onChange={(event) => go({ to: event.target.value, period: 'custom' })} />
                        </>
                    ) : null}
                </div>
                <div className="relative flex items-center gap-2" ref={exportRef}>
                    <button type="button" className="btn btn-outline-primary h-10 gap-1.5" onClick={() => void toggleFullscreen()}>
                        <IconLayout className="h-4 w-4" />
                        Fullscreen
                    </button>
                    <button type="button" className="btn btn-outline-primary h-10 gap-1.5" onClick={() => setExportOpen((open) => !open)} aria-expanded={exportOpen} data-export-toggle>
                        <IconDownload className="h-4 w-4" />
                        Export
                        <IconCaretDown className="h-3.5 w-3.5" />
                    </button>
                    <button type="button" className="btn btn-primary h-10 gap-1.5" onClick={openPrint}>
                        <IconPrinter className="h-4 w-4" />
                        Print
                    </button>
                    {exportOpen ? (
                        <div className="absolute right-0 top-12 z-20 w-[280px] rounded-lg border border-[#e0e6ed] bg-white p-3 shadow-lg dark:border-[#1b2e4b] dark:bg-black" data-export-menu>
                            <p className="text-sm font-bold text-[#001C56] dark:text-white-light">Export report</p>
                            <p className="text-xs text-white-dark">
                                {filters.year} · {filters.truck === 'all' ? 'All trucks' : filters.truck}
                            </p>
                            <button type="button" className="mt-3 block w-full rounded-md px-2 py-2 text-left hover:bg-[#f5f6fa]" onClick={() => void exportFile('csv')}>
                                <span className="block text-sm font-semibold">CSV (.csv)</span>
                                <span className="text-xs text-white-dark">Raw rows of the active sheet</span>
                            </button>
                            <button type="button" className="block w-full rounded-md px-2 py-2 text-left hover:bg-[#f5f6fa]" onClick={() => void exportFile('xlsx')}>
                                <span className="block text-sm font-semibold">Excel (.xlsx)</span>
                                <span className="text-xs text-white-dark">One tab per sheet, charts as images</span>
                            </button>
                            <button type="button" className="block w-full rounded-md bg-[#eaf3ff] px-2 py-2 text-left" onClick={() => void exportFile('pdf')}>
                                <span className="block text-sm font-semibold">PDF report</span>
                                <span className="text-xs text-white-dark">Branded report with KPIs, charts, tables</span>
                            </button>
                            <p className="mt-2 text-xs font-semibold text-white-dark">Include</p>
                            <label className="mt-1 flex items-center gap-2 text-sm">
                                <input type="radio" checked={include === 'view'} onChange={() => setInclude('view')} />
                                Current view ({REPORT_TAB_LABELS[filters.tab]} + {REPORT_SHEET_LABELS[filters.sheet]})
                            </label>
                            <label className="mt-1 flex items-center gap-2 text-sm">
                                <input type="radio" checked={include === 'all'} onChange={() => setInclude('all')} />
                                All tabs and sheets
                            </label>
                        </div>
                    ) : null}
                </div>
            </div>

            <div className="mt-[10px] flex flex-col gap-2 md:hidden">
                <div className="flex gap-1 overflow-x-auto pb-0.5">
                    {REPORT_PERIODS.filter((period) => period !== 'custom').map((period) => (
                        <button
                            key={period}
                            type="button"
                            className={`h-8 shrink-0 rounded-md px-2.5 text-xs font-semibold ${filters.period === period ? 'bg-white font-bold text-primary shadow-sm' : 'bg-[#eef1f6] text-[#515365]'}`}
                            onClick={() => go({ period })}
                        >
                            {REPORT_PERIOD_LABELS[period]}
                        </button>
                    ))}
                </div>
                <div className="flex items-center gap-2">
                    <select
                        className="form-select !h-8 !w-[112px] shrink-0 rounded-lg !px-2 !py-1 text-sm"
                        value={filters.year}
                        onChange={(event) => go({ year: Number(event.target.value) })}
                        aria-label="Year"
                    >
                        {years.map((year) => (
                            <option key={year} value={year}>
                                {year}
                            </option>
                        ))}
                    </select>
                    <button type="button" className="btn btn-outline-primary h-8 px-2" onClick={() => setFilterSheet(true)} aria-label="Filters">
                        <IconFilter className="h-4 w-4" />
                    </button>
                </div>
            </div>

            <div className="mt-[10px] flex gap-1.5 overflow-x-auto">
                {REPORT_TABS.map((tab) => (
                    <button
                        key={tab}
                        type="button"
                        className={`h-9 shrink-0 rounded-md px-3.5 text-sm font-semibold ${filters.tab === tab ? 'bg-[#001C56] text-white' : 'border border-[#e0e6ed] bg-white text-[#515365] dark:border-[#1b2e4b] dark:bg-black'}`}
                        onClick={() => go({ tab })}
                    >
                        {REPORT_TAB_LABELS[tab]}
                    </button>
                ))}
            </div>

            {snapshot.emptyMessage ? <p className="mt-4 rounded-lg border border-[#e0e6ed] bg-white p-6 text-sm text-white-dark dark:border-[#1b2e4b]">{snapshot.emptyMessage}</p> : null}

            {filters.tab === 'overview' ? (
                <>
                    <div className="mt-[10px] grid grid-cols-2 gap-3 xl:grid-cols-5">
                        <KpiCard label="Gross revenue" value={formatUsd(snapshot.kpis.grossRevenue.current)} hint={`vs. ${filters.year - 1} same period`} delta={snapshot.kpis.grossRevenue} />
                        <KpiCard label="Settled amount" value={formatUsd(snapshot.kpis.settledAmount.current)} hint="Net after deductions" delta={snapshot.kpis.settledAmount} />
                        <KpiCard label="Loads" value={String(snapshot.kpis.loads.current)} hint={`${snapshot.kpis.deliveredCount} delivered · ${snapshot.kpis.inRouteCount} in route`} delta={snapshot.kpis.loads} />
                        <div className="hidden xl:block">
                            <KpiCard label="Billed miles" value={formatMiles(snapshot.kpis.billedMiles.current)} hint="Loaded + deadhead" delta={snapshot.kpis.billedMiles} />
                        </div>
                        <KpiCard label="Net profit" value={formatUsd(snapshot.kpis.netProfit.current)} hint="After costs · Settings › Costs" delta={snapshot.kpis.netProfit} />
                    </div>
                    <div className="mt-4 hidden gap-4 lg:grid lg:grid-cols-[minmax(0,1.8fr)_minmax(280px,1fr)]">
                        <section className="rounded-lg border border-[#e0e6ed] bg-white p-4 dark:border-[#1b2e4b] dark:bg-black">
                            <h2 className="text-base font-bold text-[#001C56] dark:text-white-light">Revenue vs previous year</h2>
                            <p className="text-xs text-white-dark">
                                Monthly gross revenue, {filters.year} vs {filters.year - 1}
                                {snapshot.partialMonthLabel ? ` · ${snapshot.partialMonthLabel}` : ''}
                            </p>
                            <RevenueYearChart points={snapshot.revenueByMonth} year={filters.year} />
                        </section>
                        <section className="rounded-lg border border-[#e0e6ed] bg-white p-4 dark:border-[#1b2e4b] dark:bg-black">
                            <h2 className="text-base font-bold text-[#001C56] dark:text-white-light">Where the money goes</h2>
                            <p className="text-xs text-white-dark">Expenses by category · {filters.year}</p>
                            <ExpenseDonutChart slices={snapshot.expenses} totalCents={snapshot.expenseTotalCents} />
                            <ExpenseLegend snapshot={snapshot} />
                        </section>
                    </div>
                    <MobileChartCarousel charts={overviewCharts} index={chartIndex} onIndex={setChartIndex} hint="Swipe sideways for Expenses and Settled-by-month charts" />
                </>
            ) : null}

            {filters.tab === 'revenue' ? (
                <>
                    <div className="mt-[10px] grid grid-cols-2 gap-3 xl:grid-cols-4">
                        <KpiCard label="Top customer share" value={`${snapshot.revenueKpis.topCustomerShare}%`} hint={`${snapshot.revenueKpis.topCustomerName} · ${formatUsd(snapshot.revenueKpis.topCustomerRevenueCents)}`} />
                        <KpiCard
                            label="Top lane"
                            value={`${formatRpm(snapshot.revenueKpis.topLaneRpm)}/mi`}
                            hint={snapshot.revenueKpis.topLane}
                            delta={
                                snapshot.revenueKpis.topLaneDelta == null
                                    ? undefined
                                    : {
                                          current: 0,
                                          previous: 0,
                                          deltaPercent: snapshot.revenueKpis.topLaneDelta,
                                          direction: (snapshot.revenueKpis.topLaneDelta ?? 0) >= 0 ? 'up' : 'down',
                                      }
                            }
                        />
                        <KpiCard
                            label="Avg revenue / load"
                            value={formatUsd(snapshot.revenueKpis.avgRevenuePerLoadCents)}
                            hint={`${snapshot.revenueKpis.loadCount} loads in ${filters.year}`}
                            delta={
                                snapshot.revenueKpis.avgRevenueDelta == null
                                    ? undefined
                                    : {
                                          current: 0,
                                          previous: 0,
                                          deltaPercent: snapshot.revenueKpis.avgRevenueDelta,
                                          direction: (snapshot.revenueKpis.avgRevenueDelta ?? 0) >= 0 ? 'up' : 'down',
                                      }
                            }
                        />
                        <KpiCard label="Active customers" value={String(snapshot.revenueKpis.activeCustomers)} hint={`${snapshot.revenueKpis.newCustomers} new this year`} />
                    </div>
                    <div className="mt-[10px] flex flex-wrap items-center justify-between gap-2">
                        <div className="flex gap-1">
                            {(['revenue', 'loads', 'miles', 'rpm'] as TopMetric[]).map((metric) => (
                                <button key={metric} type="button" className={`rounded-md px-3 py-1.5 text-xs font-semibold ${filters.metric === metric ? 'bg-primary text-white' : 'bg-[#eef1f6] text-[#515365]'}`} onClick={() => go({ metric })}>
                                    {metric === 'rpm' ? 'Rate / mile' : metric[0]!.toUpperCase() + metric.slice(1)}
                                </button>
                            ))}
                        </div>
                        <div className="flex items-center gap-1">
                            <span className="text-xs text-white-dark">Show</span>
                            {([5, 10, 'all'] as TopLimit[]).map((limit) => (
                                <button key={String(limit)} type="button" className={`rounded-md px-3 py-1.5 text-xs font-semibold ${filters.top === limit ? 'bg-white text-primary shadow-sm' : 'bg-[#eef1f6]'}`} onClick={() => go({ top: limit })}>
                                    {limit === 'all' ? 'All' : `Top ${limit}`}
                                </button>
                            ))}
                        </div>
                    </div>
                    <div className="mt-4 grid gap-4 lg:grid-cols-2">
                        <TopCard title="Top customers" subtitle={`Gross revenue by customer · ${filters.year}`} rows={snapshot.topCustomers} metric={filters.metric} onViewAll={() => go({ top: 'all' })} />
                        <TopCard title="Top agencies" subtitle={`Gross revenue by booking agency · ${filters.year}`} rows={snapshot.topAgencies} metric={filters.metric} onViewAll={() => go({ top: 'all' })} />
                        <TopCard title="Top origin → destination lanes" subtitle={`Revenue by lane · ${filters.year}`} rows={snapshot.topLanes} metric={filters.metric} onViewAll={() => go({ top: 'all' })} />
                        <TopCard title="Top shippers" subtitle={`Revenue by shipper · ${filters.year}`} rows={snapshot.topShippers} metric={filters.metric} onViewAll={() => go({ top: 'all' })} />
                    </div>
                </>
            ) : null}

            {filters.tab === 'settlements' ? (
                <>
                    <div className="mt-[10px] hidden grid-cols-2 gap-3 md:grid xl:grid-cols-5">
                        <KpiCard label="Gross revenue" value={formatUsd(snapshot.settlementKpis.gross.current)} hint={`${filters.year} year to date`} delta={snapshot.settlementKpis.gross} />
                        <KpiCard label="Refunds" value={formatUsd(snapshot.settlementKpis.refundsCents)} hint="Fuel & toll refunds" />
                        <KpiCard label="Deductions & charges" value={formatUsd(snapshot.settlementKpis.deductions.current)} hint="Fuel, insurance, equipment" delta={snapshot.settlementKpis.deductions} />
                        <KpiCard label="Settled amount" value={formatUsd(snapshot.settlementKpis.settled.current)} hint="Paid to company" delta={snapshot.settlementKpis.settled} />
                        <KpiCard label="Settlements" value={String(snapshot.settlementKpis.statementCount)} hint="Weekly statements" />
                    </div>
                    <div className="mt-[10px] grid grid-cols-2 gap-3 md:hidden">
                        <KpiCard label="Gross revenue" value={formatUsd(snapshot.settlementKpis.gross.current)} hint={`${filters.year} year to date`} delta={snapshot.settlementKpis.gross} />
                        <KpiCard label="Settled amount" value={formatUsd(snapshot.settlementKpis.settled.current)} hint="Paid to company" delta={snapshot.settlementKpis.settled} />
                        <KpiCard label="Deductions" value={formatUsd(snapshot.settlementKpis.deductions.current)} hint="Fuel, insurance, equipment" delta={snapshot.settlementKpis.deductions} />
                        <KpiCard label="Refunds" value={formatUsd(snapshot.settlementKpis.refundsCents)} hint="Fuel & toll refunds" />
                    </div>
                    <div className="mt-4 hidden gap-4 lg:grid lg:grid-cols-[minmax(0,1.6fr)_minmax(280px,1fr)]">
                        <section className="rounded-lg border border-[#e0e6ed] bg-white p-4 dark:border-[#1b2e4b] dark:bg-black">
                            <h2 className="font-bold text-[#001C56] dark:text-white-light">From gross revenue to settled amount</h2>
                            <p className="text-xs text-white-dark">{filters.year} · gross + refunds − deductions = settled</p>
                            <WaterfallChart steps={snapshot.waterfall} />
                        </section>
                        <section className="rounded-lg border border-[#e0e6ed] bg-white p-4 dark:border-[#1b2e4b] dark:bg-black">
                            <h2 className="font-bold text-[#001C56] dark:text-white-light">Settled amount by month</h2>
                            <p className="text-xs text-white-dark">
                                {filters.year} vs {filters.year - 1}
                            </p>
                            <SettledMonthChart points={snapshot.settledByMonth} year={filters.year} />
                        </section>
                    </div>
                    <MobileChartCarousel
                        charts={[
                            { title: 'Gross → settled', node: <WaterfallChart steps={snapshot.waterfall} /> },
                            { title: 'Settled amount by month', node: <SettledMonthChart points={snapshot.settledByMonth} year={filters.year} /> },
                        ]}
                        index={chartIndex}
                        onIndex={setChartIndex}
                        hint="Swipe sideways for Settled amount by month"
                    />
                </>
            ) : null}

            {filters.tab === 'profitability' ? <ProfitabilityPanel snapshot={snapshot} userId={userId} tenantId={tenantId} ssrLayoutBucket={ssrLayoutBucket} /> : null}

            {filters.tab === 'fuel' ? (
                <div className="mt-[10px] grid grid-cols-2 gap-3 xl:grid-cols-4">
                    <KpiCard label="Fuel spend" value={formatUsd(snapshot.fuel.fuelCents)} hint="Diesel, DEF, gasoline" />
                    <KpiCard label="Gallons" value={snapshot.fuel.gallons.toFixed(1)} hint="All fuel types" />
                    <KpiCard label="Avg price" value={snapshot.fuel.avgPrice == null ? '—' : `$${snapshot.fuel.avgPrice.toFixed(3)}`} hint="Per gallon" />
                    <KpiCard label="IFTA miles" value={formatMiles(snapshot.fuel.iftaMiles)} hint={snapshot.fuel.mpg == null ? 'MPG unavailable' : `${snapshot.fuel.mpg} MPG`} />
                </div>
            ) : null}

            {filters.tab === 'metrics' ? (
                <div className="mt-[10px] grid grid-cols-2 gap-3 xl:grid-cols-3">
                    <KpiCard label="Rate per mile" value={formatRpm(snapshot.metrics.rpm)} hint="Gross ÷ billed miles" />
                    <KpiCard label="Cost per mile" value={formatRpm(snapshot.metrics.cpm)} hint="Settings › Costs" />
                    <KpiCard label="Loaded miles" value={`${snapshot.metrics.loadedPercent}%`} hint={`${snapshot.metrics.deadheadPercent}% deadhead`} />
                    <KpiCard label="Avg revenue / load" value={snapshot.metrics.avgRevenuePerLoadCents == null ? '—' : formatUsd(snapshot.metrics.avgRevenuePerLoadCents)} hint="Selected period" />
                    <KpiCard label="Profit margin" value={snapshot.metrics.profitMarginPercent == null ? '—' : `${snapshot.metrics.profitMarginPercent}%`} hint="Net profit ÷ gross" />
                    <KpiCard label="Loads" value={String(snapshot.kpis.loads.current)} hint={snapshot.range.label} />
                </div>
            ) : null}

            <ReportsSheet snapshot={snapshot} userId={userId} tenantId={tenantId} onChange={go} ssrLayoutBucket={ssrLayoutBucket} />

            {filterSheet ? (
                <div className="fixed inset-0 z-40 bg-black/40 md:hidden" onClick={() => setFilterSheet(false)}>
                    <div className="absolute inset-x-0 bottom-0 rounded-t-xl bg-white p-4 dark:bg-black" onClick={(event) => event.stopPropagation()}>
                        <p className="font-bold">Filters</p>
                        <select className="form-select mt-3" value={filters.truck} onChange={(event) => go({ truck: event.target.value })}>
                            <option value="all">All trucks</option>
                            {snapshot.trucks.map((truck) => (
                                <option key={truck}>{truck}</option>
                            ))}
                        </select>
                        <select className="form-select mt-3" value={filters.driver} onChange={(event) => go({ driver: event.target.value })}>
                            <option value="all">All drivers</option>
                            {snapshot.drivers.map((driver) => (
                                <option key={driver}>{driver}</option>
                            ))}
                        </select>
                        <button type="button" className={`mt-3 h-9 w-full rounded-md text-sm font-semibold ${filters.period === 'custom' ? 'bg-primary text-white' : 'bg-[#eef1f6]'}`} onClick={() => go({ period: 'custom' })}>
                            Custom range
                        </button>
                        {filters.period === 'custom' ? (
                            <div className="mt-3 grid grid-cols-2 gap-2">
                                <input className="form-input" type="date" value={filters.from ?? ''} onChange={(event) => go({ from: event.target.value, period: 'custom' })} />
                                <input className="form-input" type="date" value={filters.to ?? ''} onChange={(event) => go({ to: event.target.value, period: 'custom' })} />
                            </div>
                        ) : null}
                        <button type="button" className="btn btn-primary mt-4 w-full" onClick={() => setFilterSheet(false)}>
                            Apply
                        </button>
                    </div>
                </div>
            ) : null}

            {shareOpen ? (
                <div className="fixed inset-0 z-40 bg-black/40 md:hidden" onClick={() => setShareOpen(false)}>
                    <div className="absolute inset-x-0 bottom-0 rounded-t-xl bg-white p-4 dark:bg-black" onClick={(event) => event.stopPropagation()}>
                        <p className="font-bold">Share</p>
                        <button type="button" className="btn btn-outline-primary mt-3 w-full" onClick={() => void exportFile('csv')}>
                            CSV
                        </button>
                        <button type="button" className="btn btn-outline-primary mt-2 w-full" onClick={() => void exportFile('xlsx')}>
                            Excel
                        </button>
                        <button type="button" className="btn btn-outline-primary mt-2 w-full" onClick={() => void exportFile('pdf')}>
                            PDF report
                        </button>
                        <button type="button" className="btn btn-primary mt-2 w-full" onClick={openPrint}>
                            Print
                        </button>
                    </div>
                </div>
            ) : null}
        </div>
    );
}

function ExpenseLegend({ snapshot }: { snapshot: ReportSnapshot }) {
    return (
        <ul className="mt-2 space-y-1">
            {snapshot.expenses.map((slice) => (
                <li key={slice.id} className="flex justify-between text-xs">
                    <span>{slice.label}</span>
                    <span className="font-semibold">{slice.percent}%</span>
                </li>
            ))}
        </ul>
    );
}

function TopCard({
    title,
    subtitle,
    rows,
    metric,
    onViewAll,
}: {
    title: string;
    subtitle: string;
    rows: ReportSnapshot['topCustomers'];
    metric: TopMetric;
    onViewAll: () => void;
}) {
    return (
        <section className="rounded-lg border border-[#e0e6ed] bg-white p-4 dark:border-[#1b2e4b] dark:bg-black">
            <div className="mb-3 flex items-start justify-between gap-2">
                <div>
                    <h2 className="font-bold text-[#001C56] dark:text-white-light">{title}</h2>
                    <p className="text-xs text-white-dark">{subtitle}</p>
                </div>
                <button type="button" className="text-xs font-semibold text-primary" onClick={onViewAll}>
                    View all
                </button>
            </div>
            <HorizontalTopChart rows={rows} metric={metric} />
        </section>
    );
}

function MobileChartCarousel({
    charts,
    index,
    onIndex,
    hint,
}: {
    charts: Array<{ title: string; node: ReactNode }>;
    index: number;
    onIndex: (index: number) => void;
    hint: string;
}) {
    const scroller = useRef<HTMLDivElement>(null);
    return (
        <div className="mt-4 lg:hidden">
            <section className="rounded-lg border border-[#e0e6ed] bg-white p-4 dark:border-[#1b2e4b] dark:bg-black">
                <div
                    ref={scroller}
                    className="flex snap-x snap-mandatory overflow-x-auto"
                    onScroll={(event) => {
                        const width = event.currentTarget.clientWidth || 1;
                        onIndex(Math.round(event.currentTarget.scrollLeft / width));
                    }}
                >
                    {charts.map((chart, chartIdx) => (
                        <div key={chart.title} className="w-full shrink-0 snap-start">
                            <div className="flex justify-between">
                                <h2 className="text-base font-bold">{chart.title}</h2>
                                <span className="text-xs text-white-dark">
                                    {chartIdx + 1} / {charts.length}
                                </span>
                            </div>
                            {chart.node}
                        </div>
                    ))}
                </div>
                <div className="mt-2 flex justify-center gap-1">
                    {charts.map((chart, chartIdx) => (
                        <button
                            key={chart.title}
                            type="button"
                            className={`h-2 w-2 rounded-full ${index === chartIdx ? 'bg-primary' : 'bg-[#d0d7e2]'}`}
                            onClick={() => {
                                onIndex(chartIdx);
                                scroller.current?.scrollTo({ left: chartIdx * (scroller.current.clientWidth || 0), behavior: 'smooth' });
                            }}
                            aria-label={chart.title}
                        />
                    ))}
                </div>
                <p className="mt-2 text-center text-[11px] text-white-dark">{hint}</p>
            </section>
        </div>
    );
}

function Equation({ snapshot, annual }: { snapshot: ReportSnapshot; annual?: boolean }) {
    const eq = annual ? snapshot.annual.equation : snapshot.weekly.equation;
    return (
        <>
            <div className="mt-3 hidden items-stretch gap-2 md:flex">
                <EquationTile label="Gross revenue" value={formatUsdExact(eq.grossCents)} />
                <span className="self-center text-lg font-bold text-white-dark">+</span>
                <EquationTile label="Refunds" value={formatUsdExact(eq.refundsCents)} valueClass="text-[#00ab55]" />
                <span className="self-center text-lg font-bold text-white-dark">−</span>
                <EquationTile label="Deductions & charges" value={formatUsdExact(eq.deductionsCents)} valueClass="text-[#e7515a]" />
                <span className="self-center text-lg font-bold text-white-dark">=</span>
                <div className="min-w-0 flex-1 rounded-lg bg-[#001C56] p-3 text-white">
                    <p className="text-xs text-white/80">Settled amount</p>
                    <p className="text-lg font-bold">{formatUsdExact(eq.settledCents)}</p>
                </div>
            </div>
            <div className="mt-3 space-y-2 md:hidden">
                <MobileEquationRow label="Gross revenue" value={formatUsdExact(eq.grossCents)} />
                <MobileEquationRow label="+ Refunds" value={formatUsdExact(eq.refundsCents)} valueClass="text-[#00ab55]" />
                <MobileEquationRow label="− Deductions & charges" value={`−${formatUsdExact(eq.deductionsCents)}`} valueClass="text-[#e7515a]" />
                <div className="flex items-center justify-between rounded-lg bg-[#001C56] px-3 py-2 text-white">
                    <span className="text-sm font-semibold">= Settled amount</span>
                    <span className="font-bold">{formatUsdExact(eq.settledCents)}</span>
                </div>
            </div>
        </>
    );
}

function EquationTile({ label, value, valueClass }: { label: string; value: string; valueClass?: string }) {
    return (
        <div className="min-w-0 flex-1 rounded-lg bg-[#f8fafc] p-3 dark:bg-[#1b2e4b]">
            <p className="text-xs text-white-dark">{label}</p>
            <p className={`text-lg font-bold ${valueClass ?? ''}`}>{value}</p>
        </div>
    );
}

function MobileEquationRow({ label, value, valueClass }: { label: string; value: string; valueClass?: string }) {
    return (
        <div className="flex items-center justify-between rounded-lg bg-[#f8fafc] px-3 py-2 dark:bg-[#1b2e4b]">
            <span className="text-sm text-white-dark">{label}</span>
            <span className={`font-bold ${valueClass ?? ''}`}>{value}</span>
        </div>
    );
}

function useColumnVisibility<Id extends string>(tableId: string, userId: string, tenantId: string, ids: readonly Id[]) {
    const key = visibilityStorageKey(tableId, userId, tenantId);
    const [visibility, setVisibility] = useState<Record<Id, boolean>>(() => defaultVisibility(ids));
    useEffect(() => {
        setVisibility(readVisibility(key, ids));
    }, [ids, key]);
    const persist = (next: Record<Id, boolean>) => {
        setVisibility(next);
        if (userId && tenantId) {
            window.localStorage.setItem(key, JSON.stringify(next));
        }
    };
    const reset = () => persist(defaultVisibility(ids));
    return { visibility, persist, reset };
}

function ReportsSheet({
    snapshot,
    userId,
    tenantId,
    onChange,
    ssrLayoutBucket,
}: {
    snapshot: ReportSnapshot;
    userId: string;
    tenantId: string;
    onChange: (patch: Partial<ReportFilters>) => void;
    ssrLayoutBucket?: LayoutWidthBucket;
}) {
    const sheet = snapshot.filters.sheet;
    return (
        <section className="mt-4 overflow-hidden rounded-lg border border-[#e0e6ed] bg-white dark:border-[#1b2e4b] dark:bg-black">
            <div className="p-4">
                {sheet === 'weekly' ? <WeeklySheet snapshot={snapshot} userId={userId} tenantId={tenantId} onChange={onChange} ssrLayoutBucket={ssrLayoutBucket} /> : null}
                {sheet === 'annual' ? <AnnualSheet snapshot={snapshot} userId={userId} tenantId={tenantId} ssrLayoutBucket={ssrLayoutBucket} /> : null}
                {sheet === 'loads' ? <LoadsSheet snapshot={snapshot} userId={userId} tenantId={tenantId} onChange={onChange} ssrLayoutBucket={ssrLayoutBucket} /> : null}
                {sheet === 'expenses' ? <ExpensesSheet snapshot={snapshot} userId={userId} tenantId={tenantId} ssrLayoutBucket={ssrLayoutBucket} /> : null}
            </div>
            <div className="sticky bottom-0 flex gap-1 overflow-x-auto border-t border-[#e0e6ed] bg-[#f8fafc] px-2 py-1.5 dark:border-[#1b2e4b] dark:bg-[#0e1726]">
                {REPORT_SHEETS.map((id) => (
                    <button
                        key={id}
                        type="button"
                        className={`h-8 shrink-0 rounded-md px-3 text-xs font-semibold ${sheet === id ? 'bg-white text-primary shadow-sm' : 'text-[#515365]'}`}
                        onClick={() => onChange({ sheet: id })}
                    >
                        <span className="md:hidden">{id === 'weekly' ? 'Weekly' : id === 'annual' ? 'Annual' : id === 'loads' ? 'Loads' : 'Expenses'}</span>
                        <span className="hidden md:inline">{REPORT_SHEET_LABELS[id]}</span>
                    </button>
                ))}
            </div>
        </section>
    );
}

function WeeklySheet({
    snapshot,
    userId,
    tenantId,
    onChange,
    ssrLayoutBucket,
}: {
    snapshot: ReportSnapshot;
    userId: string;
    tenantId: string;
    onChange: (patch: Partial<ReportFilters>) => void;
    ssrLayoutBucket?: LayoutWidthBucket;
}) {
    const freightCols = WEEKLY_COLUMNS.map((id) => ({ id, label: WEEKLY_COLUMN_LABELS[id], align: id === 'miles' || id === 'linehaul' || id === 'fsc' || id === 'gross' ? ('right' as const) : ('left' as const) }));
    const deductionCols = DEDUCTION_COLUMNS.map((id) => ({ id, label: DEDUCTION_COLUMN_LABELS[id], align: id === 'amount' ? ('right' as const) : ('left' as const) }));
    const freightVis = useColumnVisibility(REPORTS_WEEKLY_TABLE_ID, userId, tenantId, WEEKLY_COLUMNS);
    const deductionVis = useColumnVisibility(REPORTS_WEEKLY_DEDUCTIONS_TABLE_ID, userId, tenantId, DEDUCTION_COLUMNS);
    const miles = snapshot.weekly.freight.reduce((sum, row) => sum + row.miles, 0);
    const linehaul = snapshot.weekly.freight.reduce((sum, row) => sum + row.linehaulCents, 0);
    const fsc = snapshot.weekly.freight.reduce((sum, row) => sum + row.fscCents, 0);
    const gross = snapshot.weekly.freight.reduce((sum, row) => sum + row.grossCents, 0);
    const deductions = snapshot.weekly.deductions.reduce((sum, row) => sum + row.amountCents, 0);

    return (
        <div>
            <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                    <h2 className="font-bold text-[#001C56] dark:text-white-light">Weekly Settlements</h2>
                    <p className="text-xs text-white-dark">
                        Settlement week of {formatReportDay(snapshot.weekly.weekStartIso)} – {formatReportDayYear(snapshot.weekly.weekEndIso)}
                    </p>
                </div>
                <div className="flex items-center gap-2">
                    <label className="relative flex h-9 items-center gap-1.5 rounded-lg border border-[#e0e6ed] px-2 text-xs font-semibold">
                        <IconCalendar className="h-4 w-4" />
                        <span>Week of {formatReportDayYear(snapshot.weekly.weekStartIso)}</span>
                        <input className="absolute inset-0 cursor-pointer opacity-0" type="date" value={snapshot.weekly.weekStartIso} onChange={(event) => onChange({ week: event.target.value })} aria-label="Settlement week" />
                    </label>
                    <ReportsColumnsMenu columns={freightCols} visibility={freightVis.visibility} anchorId="freightBill" onChange={freightVis.persist} onReset={freightVis.reset} />
                </div>
            </div>
            <Equation snapshot={snapshot} />
            <div className="mt-4 hidden md:block">
                <ReportsDataTable<WeeklyColumnId, WeeklyFreightRow>
                    tableId={REPORTS_WEEKLY_TABLE_ID}
                    userId={userId}
                    tenantId={tenantId}
                    columns={freightCols}
                    rows={snapshot.weekly.freight}
                    visibility={freightVis.visibility}
                    defaults={WEEKLY_WIDTHS}
                    ssrLayoutBucket={ssrLayoutBucket}
                    empty="No freight bills in this settlement week."
                    renderCell={(row, id) => {
                        if (id === 'pickupDate') return formatReportDay(row.pickupDate);
                        if (id === 'miles') return formatMiles(row.miles);
                        if (id === 'linehaul') return formatUsdExact(row.linehaulCents);
                        if (id === 'fsc') return formatUsdExact(row.fscCents);
                        if (id === 'gross') return formatUsdExact(row.grossCents);
                        return row[id];
                    }}
                    footer={{
                        freightBill: `Total · ${snapshot.weekly.freight.length} loads`,
                        miles: formatMiles(miles),
                        linehaul: formatUsdExact(linehaul),
                        fsc: formatUsdExact(fsc),
                        gross: formatUsdExact(gross),
                    }}
                />
            </div>
            <div className="mt-3 space-y-2 md:hidden">
                {snapshot.weekly.freight.map((row) => (
                    <article key={row.id} className="rounded-lg border border-[#e0e6ed] p-3">
                        <div className="flex justify-between font-semibold">
                            <span>
                                {row.freightBill} · {row.loadNumber}
                            </span>
                            <span>{formatUsdExact(row.grossCents)}</span>
                        </div>
                        <p className={`text-xs font-semibold ${statusClass(row.status)}`}>{row.status}</p>
                        <p className="whitespace-nowrap text-xs text-white-dark">
                            {formatReportDay(row.pickupDate)} · {formatMiles(row.miles)} mi · {row.truck}
                        </p>
                        <p className="whitespace-nowrap text-xs text-white-dark">
                            {row.origin} → {row.destination}
                        </p>
                    </article>
                ))}
                <p className="text-[11px] text-white-dark">Tap a load to see its freight bill, deductions, and documents.</p>
            </div>
            <div className="mt-4 hidden md:block">
                <ReportsDataTable<DeductionColumnId, DeductionRow>
                    tableId={REPORTS_WEEKLY_DEDUCTIONS_TABLE_ID}
                    userId={userId}
                    tenantId={tenantId}
                    columns={deductionCols}
                    rows={snapshot.weekly.deductions}
                    visibility={deductionVis.visibility}
                    defaults={DEDUCTION_WIDTHS}
                    ssrLayoutBucket={ssrLayoutBucket}
                    empty="No deductions in this settlement week."
                    renderCell={(row, id) => {
                        if (id === 'date') return formatReportDay(row.date);
                        if (id === 'amount') return <span className="text-[#e7515a]">−{formatUsdExact(row.amountCents)}</span>;
                        return row[id];
                    }}
                    footer={{
                        deduction: 'Total deductions',
                        amount: <span className="text-[#e7515a]">−{formatUsdExact(deductions)}</span>,
                    }}
                />
            </div>
            <p className="mt-3 text-[12px] text-[#888ea8]">Tables follow the Loads table standard: full width, drag to resize columns, and show/hide columns from Columns. Switch sheets with the tabs below.</p>
        </div>
    );
}

function AnnualSheet({
    snapshot,
    userId,
    tenantId,
    ssrLayoutBucket,
}: {
    snapshot: ReportSnapshot;
    userId: string;
    tenantId: string;
    ssrLayoutBucket?: LayoutWidthBucket;
}) {
    const weekCols = ANNUAL_WEEK_COLUMNS.map((id) => ({ id, label: ANNUAL_WEEK_COLUMN_LABELS[id], align: id === 'weekEnding' ? ('left' as const) : ('right' as const) }));
    const billCols = ANNUAL_BILL_COLUMNS.map((id) => ({ id, label: ANNUAL_BILL_COLUMN_LABELS[id], align: id === 'gross' ? ('right' as const) : ('left' as const) }));
    const weekVis = useColumnVisibility(REPORTS_ANNUAL_WEEKS_TABLE_ID, userId, tenantId, ANNUAL_WEEK_COLUMNS);
    const billVis = useColumnVisibility(REPORTS_ANNUAL_BILLS_TABLE_ID, userId, tenantId, ANNUAL_BILL_COLUMNS);
    const bills = snapshot.annual.weeks.reduce((sum, row) => sum + row.freightBills, 0);
    const revenue = snapshot.annual.weeks.reduce((sum, row) => sum + row.revenueCents, 0);
    const settled = snapshot.annual.weeks.reduce((sum, row) => sum + row.settledCents, 0);
    const gross = snapshot.annual.bills.reduce((sum, row) => sum + row.grossCents, 0);

    return (
        <div>
            <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                    <h2 className="font-bold text-[#001C56] dark:text-white-light">Annual Settlements</h2>
                    <p className="text-xs text-white-dark">
                        Settlement year {snapshot.filters.year} · {snapshot.annual.weeks.length} weekly statements
                    </p>
                </div>
                <ReportsColumnsMenu columns={weekCols} visibility={weekVis.visibility} anchorId="weekEnding" onChange={weekVis.persist} onReset={weekVis.reset} />
            </div>
            <Equation snapshot={snapshot} annual />
            <div className="mt-4 hidden gap-4 md:grid lg:grid-cols-2">
                <div>
                    <h3 className="mb-2 text-sm font-bold">Settlement description</h3>
                    <ReportsDataTable<AnnualWeekColumnId, AnnualWeekRow>
                        tableId={REPORTS_ANNUAL_WEEKS_TABLE_ID}
                        userId={userId}
                        tenantId={tenantId}
                        columns={weekCols}
                        rows={snapshot.annual.weeks}
                        visibility={weekVis.visibility}
                        defaults={ANNUAL_WEEK_WIDTHS}
                        ssrLayoutBucket={ssrLayoutBucket}
                        empty="No settlement weeks in this year."
                        renderCell={(row, id) => {
                            if (id === 'weekEnding') return formatReportDayYear(row.weekEnding);
                            if (id === 'freightBills') return String(row.freightBills);
                            if (id === 'revenue') return formatUsdExact(row.revenueCents);
                            return formatUsdExact(row.settledCents);
                        }}
                        footer={{
                            weekEnding: `Total · ${snapshot.annual.weeks.length} weeks`,
                            freightBills: String(bills),
                            revenue: formatUsdExact(revenue),
                            settled: formatUsdExact(settled),
                        }}
                    />
                </div>
                <div>
                    <h3 className="mb-2 text-sm font-bold">Freight bill detail</h3>
                    <ReportsDataTable<AnnualBillColumnId, AnnualBillRow>
                        tableId={REPORTS_ANNUAL_BILLS_TABLE_ID}
                        userId={userId}
                        tenantId={tenantId}
                        columns={billCols}
                        rows={snapshot.annual.bills}
                        visibility={billVis.visibility}
                        defaults={ANNUAL_BILL_WIDTHS}
                        ssrLayoutBucket={ssrLayoutBucket}
                        empty="No freight bills in this year."
                        renderCell={(row, id) => {
                            if (id === 'date') return formatReportDay(row.date);
                            if (id === 'gross') return formatUsdExact(row.grossCents);
                            return row[id];
                        }}
                        footer={{
                            freightBill: `Total · ${snapshot.annual.bills.length} bills`,
                            gross: formatUsdExact(gross),
                        }}
                    />
                </div>
            </div>
            <div className="mt-3 space-y-2 md:hidden">
                {snapshot.annual.weeks.map((row) => (
                    <article key={row.id} className="rounded-lg border border-[#e0e6ed] p-3">
                        <div className="flex justify-between font-semibold">
                            <span>{formatReportDayYear(row.weekEnding)}</span>
                            <span>{formatUsdExact(row.settledCents)}</span>
                        </div>
                        <p className="text-xs text-white-dark">
                            {row.freightBills} freight bills · revenue {formatUsdExact(row.revenueCents)}
                        </p>
                        <p className="text-xs font-semibold text-[#00ab55]">Settled</p>
                    </article>
                ))}
                <p className="text-[11px] text-white-dark">Tap a week to open its freight bills and deductions.</p>
            </div>
            <p className="mt-3 hidden text-[12px] text-[#888ea8] md:block">Filter by year, truck, trailer, or freight bill. Tables follow the Loads table standard: full width, drag to resize columns, and show/hide columns from Columns.</p>
        </div>
    );
}

function LoadsSheet({
    snapshot,
    userId,
    tenantId,
    onChange,
    ssrLayoutBucket,
}: {
    snapshot: ReportSnapshot;
    userId: string;
    tenantId: string;
    onChange: (patch: Partial<ReportFilters>) => void;
    ssrLayoutBucket?: LayoutWidthBucket;
}) {
    const cols = LOADS_DETAIL_COLUMNS.map((id) => ({
        id,
        label: LOADS_DETAIL_COLUMN_LABELS[id],
        align: id === 'miles' || id === 'revenue' || id === 'rpm' ? ('right' as const) : ('left' as const),
    }));
    const vis = useColumnVisibility(REPORTS_LOADS_TABLE_ID, userId, tenantId, LOADS_DETAIL_COLUMNS);
    const miles = snapshot.loadsDetail.reduce((sum, row) => sum + row.miles, 0);
    const revenue = snapshot.loadsDetail.reduce((sum, row) => sum + row.revenueCents, 0);
    const rpm = miles > 0 ? revenue / 100 / miles : null;

    return (
        <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                    <h2 className="font-bold text-[#001C56] dark:text-white-light">Loads Detail</h2>
                    <p className="text-xs text-white-dark">Every load in {snapshot.filters.year} · sorted by revenue</p>
                </div>
                <div className="flex flex-wrap gap-2">
                    <select className="form-select h-9 rounded-lg" value={snapshot.filters.customer} onChange={(event) => onChange({ customer: event.target.value })}>
                        <option value="all">All customers</option>
                        {snapshot.customers.map((customer) => (
                            <option key={customer}>{customer}</option>
                        ))}
                    </select>
                    <select className="form-select h-9 rounded-lg" value={snapshot.filters.lane} onChange={(event) => onChange({ lane: event.target.value })}>
                        <option value="all">All lanes</option>
                        {snapshot.lanes.map((lane) => (
                            <option key={lane}>{lane}</option>
                        ))}
                    </select>
                    <ReportsColumnsMenu columns={cols} visibility={vis.visibility} anchorId="loadNumber" onChange={vis.persist} onReset={vis.reset} />
                </div>
            </div>
            <div className="mt-3 hidden md:block">
                <ReportsDataTable<LoadsDetailColumnId, LoadsDetailRow>
                    tableId={REPORTS_LOADS_TABLE_ID}
                    userId={userId}
                    tenantId={tenantId}
                    columns={cols}
                    rows={snapshot.loadsDetail}
                    visibility={vis.visibility}
                    defaults={LOADS_DETAIL_WIDTHS}
                    ssrLayoutBucket={ssrLayoutBucket}
                    empty="No loads in this period."
                    renderCell={(row, id) => {
                        if (id === 'date') return formatReportDay(row.date);
                        if (id === 'miles') return formatMiles(row.miles);
                        if (id === 'revenue') return formatUsdExact(row.revenueCents);
                        if (id === 'rpm') return formatRpm(row.rpm);
                        if (id === 'status') return <span className={`font-semibold ${statusClass(row.status)}`}>{row.status}</span>;
                        if (id === 'customer') return <span className="font-semibold">{row.customer}</span>;
                        return row[id];
                    }}
                    footer={{
                        loadNumber: `Total · ${snapshot.loadsDetail.length} loads`,
                        miles: formatMiles(miles),
                        revenue: formatUsdExact(revenue),
                        rpm: formatRpm(rpm),
                    }}
                />
            </div>
            <div className="mt-3 space-y-2 md:hidden">
                {snapshot.loadsDetail.map((row) => (
                    <article key={row.id} className="rounded-lg border border-[#e0e6ed] p-3">
                        <div className="flex justify-between font-semibold">
                            <span>{row.loadNumber}</span>
                            <span>{formatUsdExact(row.revenueCents)}</span>
                        </div>
                        <p className="whitespace-nowrap text-xs">
                            {row.origin} → {row.destination}
                        </p>
                    </article>
                ))}
            </div>
            <p className="mt-3 hidden text-[12px] text-[#888ea8] md:block">RPM = revenue ÷ miles. Tables follow the Loads table standard: full width, drag to resize columns, and show/hide columns from Columns.</p>
        </div>
    );
}

function ExpensesSheet({
    snapshot,
    userId,
    tenantId,
    ssrLayoutBucket,
}: {
    snapshot: ReportSnapshot;
    userId: string;
    tenantId: string;
    ssrLayoutBucket?: LayoutWidthBucket;
}) {
    const cols = EXPENSE_COLUMNS.map((id) => ({ id, label: EXPENSE_COLUMN_LABELS[id], align: id === 'amount' ? ('right' as const) : ('left' as const) }));
    const vis = useColumnVisibility(REPORTS_EXPENSES_TABLE_ID, userId, tenantId, EXPENSE_COLUMNS);
    const total = snapshot.expensesSheet.reduce((sum, row) => sum + row.amountCents, 0);
    return (
        <div>
            <div className="flex items-start justify-between gap-2">
                <h2 className="font-bold text-[#001C56] dark:text-white-light">Expenses</h2>
                <ReportsColumnsMenu columns={cols} visibility={vis.visibility} anchorId="date" onChange={vis.persist} onReset={vis.reset} />
            </div>
            <div className="mt-3">
                <ReportsDataTable<ExpenseColumnId, ExpenseRow>
                    tableId={REPORTS_EXPENSES_TABLE_ID}
                    userId={userId}
                    tenantId={tenantId}
                    columns={cols}
                    rows={snapshot.expensesSheet}
                    visibility={vis.visibility}
                    defaults={EXPENSE_WIDTHS}
                    ssrLayoutBucket={ssrLayoutBucket}
                    empty="No expenses in this period."
                    renderCell={(row, id) => {
                        if (id === 'date') return formatReportDay(row.date);
                        if (id === 'amount') return formatUsdExact(row.amountCents);
                        return row[id];
                    }}
                    footer={{ date: 'Total', amount: formatUsdExact(total) }}
                />
            </div>
        </div>
    );
}

function ProfitabilityPanel({
    snapshot,
    userId,
    tenantId,
    ssrLayoutBucket,
}: {
    snapshot: ReportSnapshot;
    userId: string;
    tenantId: string;
    ssrLayoutBucket?: LayoutWidthBucket;
}) {
    const cols = PROFIT_COLUMNS.map((id) => ({
        id,
        label: PROFIT_COLUMN_LABELS[id],
        align: id === 'truck' ? ('left' as const) : ('right' as const),
    }));
    const vis = useColumnVisibility(REPORTS_PROFIT_TABLE_ID, userId, tenantId, PROFIT_COLUMNS);
    return (
        <section className="mt-4 rounded-lg border border-[#e0e6ed] bg-white p-4 dark:border-[#1b2e4b] dark:bg-black">
            <div className="flex items-start justify-between gap-2">
                <div>
                    <h2 className="font-bold text-[#001C56] dark:text-white-light">Profitability by truck</h2>
                    <p className="text-xs text-white-dark">Gross, miles, net earnings, RPM, CPM, profit per load, and profit per day from Settings › Costs.</p>
                </div>
                <ReportsColumnsMenu columns={cols} visibility={vis.visibility} anchorId="truck" onChange={vis.persist} onReset={vis.reset} />
            </div>
            <div className="mt-3 hidden md:block">
                <ReportsDataTable<ProfitColumnId, ProfitabilityRow>
                    tableId={REPORTS_PROFIT_TABLE_ID}
                    userId={userId}
                    tenantId={tenantId}
                    columns={cols}
                    rows={snapshot.profitability}
                    visibility={vis.visibility}
                    defaults={PROFIT_WIDTHS}
                    ssrLayoutBucket={ssrLayoutBucket}
                    empty="No truck profitability for this period."
                    renderCell={(row, id) => {
                        if (id === 'truck') return row.truckLabel;
                        if (id === 'loads') return String(row.loadCount);
                        if (id === 'miles') return formatMiles(row.miles);
                        if (id === 'gross') return formatUsdExact(row.revenueCents);
                        if (id === 'rpm') return formatRpm(row.rpm);
                        if (id === 'cpm') return formatRpm(row.cpm);
                        if (id === 'netEarnings') return formatUsdExact(row.netEarningsCents);
                        if (id === 'profitPerLoad') return row.profitPerLoadCents == null ? '—' : formatUsdExact(row.profitPerLoadCents);
                        return row.profitPerDayCents == null ? '—' : formatUsdExact(row.profitPerDayCents);
                    }}
                />
            </div>
            <div className="mt-3 space-y-2 md:hidden">
                {snapshot.profitability.map((row) => (
                    <article key={row.id} className="rounded-lg border border-[#e0e6ed] p-3">
                        <div className="flex justify-between font-semibold">
                            <span>{row.truckLabel}</span>
                            <span>{formatUsdExact(row.netEarningsCents)}</span>
                        </div>
                        <p className="text-xs text-white-dark">
                            {row.loadCount} loads · {formatMiles(row.miles)} mi · RPM {formatRpm(row.rpm)}
                        </p>
                    </article>
                ))}
            </div>
        </section>
    );
}

export function ReportsDenied() {
    return (
        <div>
            <h1 className="text-[22px] font-bold text-[#001C56]">Reports</h1>
            <p className="mt-3 text-sm text-white-dark">Reports are not available for this account.</p>
            <Link href="/" className="mt-3 inline-block text-sm font-semibold text-primary">
                Back to Dashboard
            </Link>
        </div>
    );
}
