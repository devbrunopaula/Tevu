'use client';

import AdminDashboardNote from '@/components/admin/admin-dashboard-note';
import AdminPeriodPicker from '@/components/admin/admin-period-picker';
import { formatMoney } from '@/lib/admin/format';
import type { DashboardMetricsPayload, FunnelStep, PlanMixRow, StatusSlice } from '@/lib/admin/metrics';
import type { ApexOptions } from 'apexcharts';
import dynamic from 'next/dynamic';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

const ReactApexChart = dynamic(() => import('react-apexcharts'), { ssr: false });

const MONTH_PERIODS = [
    { value: '30d', label: 'Last 30 days' },
    { value: '3m', label: 'Last 3 months' },
    { value: '12m', label: 'Last 12 months' },
];

const WEEK_PERIODS = [
    { value: '12w', label: 'Last 12 weeks' },
    { value: '8w', label: 'Last 8 weeks' },
    { value: '4w', label: 'Last 4 weeks' },
];

const STATUS_COLORS = ['#2889FE', '#001C56', '#e2a03f', '#e7515a', '#888ea8'];
const BAR_WIDTH = [
    'w-0',
    'w-[1%]',
    'w-[2%]',
    'w-[3%]',
    'w-[4%]',
    'w-[5%]',
    'w-[6%]',
    'w-[7%]',
    'w-[8%]',
    'w-[9%]',
    'w-[10%]',
    'w-[11%]',
    'w-[12%]',
    'w-[13%]',
    'w-[14%]',
    'w-[15%]',
    'w-[16%]',
    'w-[17%]',
    'w-[18%]',
    'w-[19%]',
    'w-[20%]',
    'w-[21%]',
    'w-[22%]',
    'w-[23%]',
    'w-[24%]',
    'w-[25%]',
    'w-[26%]',
    'w-[27%]',
    'w-[28%]',
    'w-[29%]',
    'w-[30%]',
    'w-[31%]',
    'w-[32%]',
    'w-[33%]',
    'w-[34%]',
    'w-[35%]',
    'w-[36%]',
    'w-[37%]',
    'w-[38%]',
    'w-[39%]',
    'w-[40%]',
    'w-[41%]',
    'w-[42%]',
    'w-[43%]',
    'w-[44%]',
    'w-[45%]',
    'w-[46%]',
    'w-[47%]',
    'w-[48%]',
    'w-[49%]',
    'w-[50%]',
    'w-[51%]',
    'w-[52%]',
    'w-[53%]',
    'w-[54%]',
    'w-[55%]',
    'w-[56%]',
    'w-[57%]',
    'w-[58%]',
    'w-[59%]',
    'w-[60%]',
    'w-[61%]',
    'w-[62%]',
    'w-[63%]',
    'w-[64%]',
    'w-[65%]',
    'w-[66%]',
    'w-[67%]',
    'w-[68%]',
    'w-[69%]',
    'w-[70%]',
    'w-[71%]',
    'w-[72%]',
    'w-[73%]',
    'w-[74%]',
    'w-[75%]',
    'w-[76%]',
    'w-[77%]',
    'w-[78%]',
    'w-[79%]',
    'w-[80%]',
    'w-[81%]',
    'w-[82%]',
    'w-[83%]',
    'w-[84%]',
    'w-[85%]',
    'w-[86%]',
    'w-[87%]',
    'w-[88%]',
    'w-[89%]',
    'w-[90%]',
    'w-[91%]',
    'w-[92%]',
    'w-[93%]',
    'w-[94%]',
    'w-[95%]',
    'w-[96%]',
    'w-[97%]',
    'w-[98%]',
    'w-[99%]',
    'w-full',
] as const;

const FUNNEL_NOTE =
    'Each stage counts accounts that reached that stage and every earlier stage. Trials can start before setup is finished, so the order is Signed up, Started trial, Finished setup, then Paid. Percents show share of the previous stage and of signed up, and never exceed 100%.';

function periodLabel(options: Array<{ value: string; label: string }>, value: string) {
    return options.find((option) => option.value === value)?.label ?? value;
}

function useDarkMode() {
    const [dark, setDark] = useState(false);
    useEffect(() => {
        const read = () => setDark(document.documentElement.classList.contains('dark') || document.body.classList.contains('dark'));
        read();
        const observer = new MutationObserver(read);
        observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
        observer.observe(document.body, { attributes: true, attributeFilter: ['class'] });
        return () => observer.disconnect();
    }, []);
    return dark;
}

function useViewportFlags() {
    const [flags, setFlags] = useState({ narrow: false, compact: false });
    useEffect(() => {
        const read = () => setFlags({ narrow: window.innerWidth < 640, compact: window.innerWidth < 1180 });
        read();
        window.addEventListener('resize', read);
        return () => window.removeEventListener('resize', read);
    }, []);
    return flags;
}

function compactDateLabel(isoDate: string, fallback: string) {
    const date = new Date(`${isoDate}T00:00:00.000Z`);
    if (Number.isNaN(date.getTime())) {
        return fallback;
    }
    return `${date.getUTCMonth() + 1}/${date.getUTCDate()}`;
}

function labelStep(count: number, narrow: boolean, compact: boolean) {
    if (count <= 6) {
        return 1;
    }
    if (narrow) {
        return count > 10 ? 3 : 2;
    }
    if (compact) {
        return 2;
    }
    return 1;
}

function sparseLabelFormatter(categories: string[], step: number) {
    return (value: string) => {
        const index = categories.indexOf(String(value));
        if (index < 0 || step <= 1) {
            return value;
        }
        if (index === 0 || index === categories.length - 1 || index % step === 0) {
            return value;
        }
        return '';
    };
}

function ChartEmpty({ message }: { message: string }) {
    return (
        <div className="grid min-h-[180px] place-content-center px-2">
            <AdminDashboardNote>{message}</AdminDashboardNote>
        </div>
    );
}

function widthClass(pct: number) {
    const clamped = Math.max(0, Math.min(100, Math.round(pct)));
    return BAR_WIDTH[clamped];
}

function AdminChartSlot({
    heightClass,
    chartKey,
    children,
}: {
    heightClass: string;
    chartKey: string;
    children: (width: number) => ReactNode;
}) {
    const slotRef = useRef<HTMLDivElement>(null);
    const [width, setWidth] = useState(0);

    useEffect(() => {
        const element = slotRef.current;
        if (!element) {
            return;
        }
        const apply = () => {
            const next = Math.max(0, Math.floor(element.clientWidth));
            setWidth((current) => (current === next ? current : next));
        };
        apply();
        const observer = new ResizeObserver(apply);
        observer.observe(element);
        window.addEventListener('orientationchange', apply);
        window.addEventListener('resize', apply);
        return () => {
            observer.disconnect();
            window.removeEventListener('orientationchange', apply);
            window.removeEventListener('resize', apply);
        };
    }, [chartKey]);

    return (
        <div ref={slotRef} className={`min-w-0 w-full max-w-full overflow-hidden ${heightClass}`}>
            {width > 0 ? children(width) : <div className={`${heightClass} w-full`} aria-hidden="true" />}
        </div>
    );
}

function CardHeader({ title, picker, extra }: { title: ReactNode; picker: ReactNode; extra?: ReactNode }) {
    return (
        <div className="mb-3 flex items-start justify-between gap-2">
            <div className="min-w-0">
                {title}
                {extra}
            </div>
            <div className="shrink-0">{picker}</div>
        </div>
    );
}

function FunnelBars({ steps }: { steps: FunnelStep[] }) {
    const max = Math.max(...steps.map((step) => step.count), 1);
    return (
        <div className="space-y-3">
            {steps.map((step, index) => {
                const pct = Math.round((step.count / max) * 100);
                const barColor = step.key === 'paid' ? 'bg-[#00ab55]' : index === 0 ? 'bg-[#001C56] dark:bg-[#2889FE]' : 'bg-[#2889FE]';
                return (
                    <div key={step.key}>
                        <div className="mb-1 flex items-start justify-between gap-2 text-[12px] font-semibold text-[#0e1726] dark:text-white-light">
                            <span className="shrink-0">{step.label}</span>
                            <span className="min-w-0 text-right tabular-nums text-[#515365] dark:text-[#a0a8c0]">
                                <span className="block">{step.count}</span>
                                {step.pct_of_previous == null ? null : (
                                    <span className="funnel-share block text-[11px] font-normal">
                                        {step.pct_of_previous}% of previous · {step.pct_of_signed_up ?? 0}% of signed up
                                    </span>
                                )}
                            </span>
                        </div>
                        <div className="h-[18px] overflow-hidden rounded bg-[#eef2f7] dark:bg-[#1b2e4b]">
                            <div className={`h-full rounded ${barColor} ${widthClass(pct)}`} />
                        </div>
                    </div>
                );
            })}
        </div>
    );
}

function PlanMixBars({ rows }: { rows: PlanMixRow[] }) {
    const maxAccounts = Math.max(...rows.map((row) => row.accounts), 1);
    return (
        <div className="space-y-3">
            {rows.map((row) => (
                <div key={row.plan} className="grid grid-cols-1 items-center gap-2 md:grid-cols-[90px_minmax(0,1fr)_minmax(180px,auto)]">
                    <p className="text-sm font-semibold text-[#0e1726] dark:text-white-light">{row.label}</p>
                    <div className="space-y-1">
                        <div className="h-2.5 overflow-hidden rounded bg-[#eef2f7] dark:bg-[#1b2e4b]">
                            <div className={`h-full rounded bg-[#2889FE] ${widthClass(Math.round((row.accounts / maxAccounts) * 100))}`} />
                        </div>
                        <div className="h-2.5 overflow-hidden rounded bg-[#eef2f7] dark:bg-[#1b2e4b]">
                            <div className={`h-full rounded bg-[#001C56] dark:bg-[#7eb6ff] ${widthClass(row.mrr_share_pct)}`} />
                        </div>
                    </div>
                    <p className="text-[12px] font-semibold tabular-nums text-[#515365] dark:text-[#a0a8c0]">
                        {row.accounts} account{row.accounts === 1 ? '' : 's'} · {formatMoney(row.mrr_cents)} MRR · {row.mrr_share_pct}% of MRR
                    </p>
                </div>
            ))}
        </div>
    );
}

function StatusLegend({ slices }: { slices: StatusSlice[] }) {
    return (
        <ul className="space-y-2 text-sm">
            {slices.map((slice, index) => (
                <li key={slice.status} className="flex items-center gap-2">
                    <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${['bg-[#2889FE]', 'bg-[#001C56]', 'bg-[#e2a03f]', 'bg-[#e7515a]', 'bg-[#888ea8]'][index]}`} />
                    <span className="min-w-0 flex-1 whitespace-nowrap text-[#0e1726] dark:text-white-light">{slice.label}</span>
                    <span className="tabular-nums font-semibold">{slice.count}</span>
                    <span className="w-12 text-right tabular-nums text-[#888ea8] dark:text-[#a0a8c0]">({slice.pct}%)</span>
                </li>
            ))}
        </ul>
    );
}

export default function AdminDashboardCharts({ metrics }: { metrics: DashboardMetricsPayload }) {
    const dark = useDarkMode();
    const { narrow, compact } = useViewportFlags();
    const [mrrPeriod, setMrrPeriod] = useState<'30d' | '3m' | '12m'>('12m');
    const [signupPeriod, setSignupPeriod] = useState<'12w' | '8w' | '4w'>('12w');
    const [statusPeriod, setStatusPeriod] = useState<'30d' | '3m' | '12m'>('12m');
    const [funnelPeriod, setFunnelPeriod] = useState<'30d' | '3m' | '12m'>('12m');
    const [churnPeriod, setChurnPeriod] = useState<'30d' | '3m' | '12m'>('12m');
    const [planPeriod, setPlanPeriod] = useState<'30d' | '3m' | '12m'>('12m');

    const axis = dark ? '#a0a8c0' : '#888ea8';
    const grid = dark ? '#191e3a' : '#e0e6ed';
    const mrrSeries = metrics.mrr[mrrPeriod];
    const signupSeries = metrics.signups[signupPeriod];
    const status = metrics.status[statusPeriod];
    const funnel = metrics.funnel[funnelPeriod];
    const churn = metrics.churn[churnPeriod];
    const planMix = metrics.plan_mix[planPeriod];
    const changePositive = metrics.mrr_change_pct >= 0;
    const mrrCategories = mrrSeries.map((point) => (compact && mrrPeriod === '30d' ? compactDateLabel(point.date, point.label) : point.label));
    const signupCategories = signupSeries.map((point) => (compact ? compactDateLabel(point.week_start, point.label) : point.label));
    const churnCategories = churn.map((point) => (compact ? compactDateLabel(point.date, point.label) : point.label));
    const mrrStep = labelStep(mrrCategories.length, narrow, compact);
    const signupStep = labelStep(signupCategories.length, narrow, compact);
    const churnStep = labelStep(churnCategories.length, narrow, compact);
    const chartBase = useMemo(
        () => ({ fontFamily: 'Nunito, sans-serif', toolbar: { show: false }, animations: { enabled: false }, redrawOnParentResize: true, redrawOnWindowResize: true }),
        [],
    );

    const mrrOptions: ApexOptions = useMemo(
        () => ({
            chart: { type: 'area', zoom: { enabled: false }, ...chartBase },
            colors: ['#2889FE'],
            dataLabels: { enabled: false },
            stroke: { curve: 'smooth', width: 2 },
            fill: { type: 'gradient', gradient: { shadeIntensity: 1, opacityFrom: 0.35, opacityTo: 0.05 } },
            markers: { size: 4, colors: ['#ffffff'], strokeColors: '#2889FE', strokeWidth: 2 },
            xaxis: {
                categories: mrrCategories,
                labels: {
                    style: { colors: axis, fontSize: '10px', fontFamily: 'Nunito, sans-serif' },
                    rotate: compact ? -40 : 0,
                    hideOverlappingLabels: true,
                    trim: false,
                    formatter: sparseLabelFormatter(mrrCategories, mrrStep),
                },
                axisBorder: { show: false },
                axisTicks: { show: false },
            },
            yaxis: {
                labels: {
                    formatter: (value: number) => formatMoney(Math.round(value)),
                    style: { colors: axis, fontSize: '10px', fontFamily: 'Nunito, sans-serif' },
                },
            },
            grid: { borderColor: grid, strokeDashArray: 4 },
            legend: { show: false },
            tooltip: { theme: dark ? 'dark' : 'light', y: { formatter: (value: number) => formatMoney(Math.round(value)) } },
        }),
        [axis, chartBase, compact, dark, grid, mrrCategories, mrrStep],
    );

    const signupOptions: ApexOptions = useMemo(
        () => ({
            chart: { type: 'bar', ...chartBase },
            colors: ['#2889FE'],
            plotOptions: { bar: { columnWidth: '45%', borderRadius: 4 } },
            dataLabels: { enabled: !narrow, style: { fontSize: '10px', fontFamily: 'Nunito, sans-serif', colors: [dark ? '#e0e6ed' : '#0e1726'] } },
            xaxis: {
                categories: signupCategories,
                labels: {
                    style: { colors: axis, fontSize: '10px', fontFamily: 'Nunito, sans-serif' },
                    rotate: compact ? -40 : -45,
                    hideOverlappingLabels: true,
                    trim: false,
                    formatter: sparseLabelFormatter(signupCategories, signupStep),
                },
                axisBorder: { show: false },
                axisTicks: { show: false },
            },
            yaxis: {
                min: 0,
                forceNiceScale: true,
                labels: { style: { colors: axis, fontSize: '10px', fontFamily: 'Nunito, sans-serif' } },
            },
            grid: { borderColor: grid, strokeDashArray: 4 },
            legend: { show: false },
            tooltip: { theme: dark ? 'dark' : 'light' },
        }),
        [axis, chartBase, compact, dark, grid, narrow, signupCategories, signupStep],
    );

    const donutOptions: ApexOptions = useMemo(
        () => ({
            chart: { type: 'donut', ...chartBase },
            labels: status.slices.map((slice) => slice.label),
            colors: STATUS_COLORS,
            legend: { show: false },
            dataLabels: { enabled: false },
            stroke: { width: 0 },
            plotOptions: {
                pie: {
                    donut: {
                        size: '72%',
                        labels: {
                            show: true,
                            name: { show: true, fontSize: '12px', color: axis },
                            value: { show: true, fontSize: '22px', fontWeight: 800, color: dark ? '#e0e6ed' : '#001C56' },
                            total: { show: true, label: 'accounts', formatter: () => String(status.total) },
                        },
                    },
                },
            },
            tooltip: { theme: dark ? 'dark' : 'light' },
        }),
        [axis, chartBase, dark, status.slices, status.total],
    );

    const churnOptions: ApexOptions = useMemo(
        () => ({
            chart: { type: 'line', ...chartBase },
            colors: ['#e7515a', '#e2a03f'],
            stroke: { curve: 'smooth', width: 2 },
            markers: { size: 4 },
            dataLabels: { enabled: false },
            xaxis: {
                categories: churnCategories,
                labels: {
                    style: { colors: axis, fontSize: '10px', fontFamily: 'Nunito, sans-serif' },
                    rotate: compact ? -40 : 0,
                    hideOverlappingLabels: true,
                    trim: false,
                    formatter: sparseLabelFormatter(churnCategories, churnStep),
                },
                axisBorder: { show: false },
                axisTicks: { show: false },
            },
            yaxis: [
                {
                    seriesName: 'Churn (30-day %)',
                    min: 0,
                    labels: { formatter: (value: number) => `${value}%`, style: { colors: axis, fontSize: '10px', fontFamily: 'Nunito, sans-serif' } },
                },
                {
                    seriesName: 'Past-due accounts',
                    opposite: true,
                    min: 0,
                    forceNiceScale: true,
                    labels: { formatter: (value: number) => String(Math.round(value)), style: { colors: axis, fontSize: '10px', fontFamily: 'Nunito, sans-serif' } },
                },
            ],
            grid: { borderColor: grid, strokeDashArray: 4, padding: { left: 4, right: 12, bottom: 4 } },
            legend: { show: false },
            tooltip: { theme: dark ? 'dark' : 'light' },
        }),
        [axis, chartBase, churnCategories, churnStep, compact, dark, grid],
    );

    return (
        <div className="space-y-4">
            <section className="panel min-w-0 overflow-hidden dark:border dark:border-[#191e3a] dark:bg-[#0e1726]">
                <CardHeader
                    title={<h2 className="text-[15px] font-bold text-[#001C56] dark:text-white-light">MRR trend</h2>}
                    extra={
                        <div className="mt-1 flex flex-wrap items-center gap-2">
                            <p className="text-xl font-extrabold text-[#001C56] dark:text-white-light">{formatMoney(metrics.current_mrr_cents)}</p>
                            <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${changePositive ? 'bg-[#00ab55]/15 text-[#00ab55]' : 'bg-[#e7515a]/15 text-[#e7515a]'}`}>
                                {metrics.mrr_change_pct.toFixed(1)}% vs {metrics.previous_month_label}
                            </span>
                            <span className="hidden items-center gap-1.5 text-[11px] font-semibold text-[#888ea8] sm:inline-flex dark:text-[#a0a8c0]">
                                <span className="h-2.5 w-2.5 rounded-sm bg-[#2889FE]" />
                                MRR
                            </span>
                        </div>
                    }
                    picker={
                        <AdminPeriodPicker
                            label={periodLabel(MONTH_PERIODS, mrrPeriod)}
                            value={mrrPeriod}
                            options={MONTH_PERIODS}
                            onChange={(next) => setMrrPeriod(next as '30d' | '3m' | '12m')}
                            ariaLabel="MRR period"
                            compact={compact}
                        />
                    }
                />
                {metrics.has_history ? (
                    <AdminChartSlot heightClass="min-h-[230px]" chartKey={`mrr-${mrrPeriod}-${dark ? 'dark' : 'light'}`}>
                        {(width) => (
                            <ReactApexChart
                                key={`mrr-${width}`}
                                type="area"
                                height={230}
                                width={width}
                                series={[{ name: 'MRR', data: mrrSeries.map((point) => point.mrr_cents) }]}
                                options={mrrOptions}
                            />
                        )}
                    </AdminChartSlot>
                ) : (
                    <ChartEmpty message="No MRR history yet. Daily snapshots will fill this chart as billing data is recorded." />
                )}
            </section>

            <div className="grid gap-4 lg:grid-cols-2">
                <section className="panel min-w-0 overflow-hidden dark:border dark:border-[#191e3a] dark:bg-[#0e1726]">
                    <CardHeader
                        title={<h2 className="text-[15px] font-bold text-[#001C56] dark:text-white-light">New signups per week</h2>}
                        picker={
                            <AdminPeriodPicker
                                label={periodLabel(WEEK_PERIODS, signupPeriod)}
                                value={signupPeriod}
                                options={WEEK_PERIODS}
                                onChange={(next) => setSignupPeriod(next as '12w' | '8w' | '4w')}
                                ariaLabel="Signups period"
                                compact={compact}
                            />
                        }
                    />
                    {metrics.has_history ? (
                        <AdminChartSlot heightClass={compact ? 'min-h-[250px]' : 'min-h-[220px]'} chartKey={`signups-${signupPeriod}-${dark ? 'dark' : 'light'}`}>
                            {(width) => (
                                <ReactApexChart
                                    key={`signups-${width}`}
                                    type="bar"
                                    height={compact ? 250 : 220}
                                    width={width}
                                    series={[{ name: 'Signups', data: signupSeries.map((point) => point.count) }]}
                                    options={signupOptions}
                                />
                            )}
                        </AdminChartSlot>
                    ) : (
                        <ChartEmpty message="No signup history yet. Weekly bars appear after the first account is created." />
                    )}
                </section>

                <section className="panel min-w-0 overflow-hidden dark:border dark:border-[#191e3a] dark:bg-[#0e1726]">
                    <CardHeader
                        title={<h2 className="text-[15px] font-bold text-[#001C56] dark:text-white-light">Accounts by status</h2>}
                        picker={
                            <AdminPeriodPicker
                                label={periodLabel(MONTH_PERIODS, statusPeriod)}
                                value={statusPeriod}
                                options={MONTH_PERIODS}
                                onChange={(next) => setStatusPeriod(next as '30d' | '3m' | '12m')}
                                ariaLabel="Status period"
                                compact={compact}
                            />
                        }
                    />
                    {status.total > 0 ? (
                        <div className={`grid items-center gap-2 ${compact ? 'grid-cols-[minmax(0,132px)_minmax(0,1fr)]' : 'grid-cols-[minmax(0,190px)_minmax(0,1fr)] sm:gap-3'}`}>
                            <AdminChartSlot heightClass={compact ? 'min-h-[160px]' : 'min-h-[200px]'} chartKey={`status-${statusPeriod}-${dark ? 'dark' : 'light'}`}>
                                {(width) => (
                                    <ReactApexChart
                                        key={`status-${width}`}
                                        type="donut"
                                        height={compact ? 160 : 200}
                                        width={width}
                                        series={status.slices.map((slice) => slice.count)}
                                        options={donutOptions}
                                    />
                                )}
                            </AdminChartSlot>
                            <StatusLegend slices={status.slices} />
                        </div>
                    ) : (
                        <ChartEmpty message="No accounts in this period. Status counts appear after the first signup." />
                    )}
                </section>
            </div>

            <div className="grid gap-4 lg:grid-cols-2">
                <section className="panel min-w-0 overflow-hidden dark:border dark:border-[#191e3a] dark:bg-[#0e1726]">
                    <CardHeader
                        title={<h2 className="text-[15px] font-bold text-[#001C56] dark:text-white-light">Trial-to-paid conversion</h2>}
                        picker={
                            <AdminPeriodPicker
                                label={periodLabel(MONTH_PERIODS, funnelPeriod)}
                                value={funnelPeriod}
                                options={MONTH_PERIODS}
                                onChange={(next) => setFunnelPeriod(next as '30d' | '3m' | '12m')}
                                ariaLabel="Conversion period"
                                compact={compact}
                            />
                        }
                    />
                    {funnel.steps[0]?.count ? (
                        <>
                            <FunnelBars steps={funnel.steps} />
                            <div className="mt-3 space-y-1.5">
                                <AdminDashboardNote>{FUNNEL_NOTE}</AdminDashboardNote>
                                <AdminDashboardNote>{`${funnel.converted} of ${funnel.trials} trials converted to paid (${funnel.conversion_pct}%).`}</AdminDashboardNote>
                            </div>
                        </>
                    ) : (
                        <ChartEmpty message="No conversion data in this period. The funnel uses signups, setup, trials, and paid accounts." />
                    )}
                </section>

                <section className="panel min-w-0 overflow-hidden dark:border dark:border-[#191e3a] dark:bg-[#0e1726]">
                    <CardHeader
                        title={<h2 className="text-[15px] font-bold text-[#001C56] dark:text-white-light">Churn & past due</h2>}
                        picker={
                            <AdminPeriodPicker
                                label={periodLabel(MONTH_PERIODS, churnPeriod)}
                                value={churnPeriod}
                                options={MONTH_PERIODS}
                                onChange={(next) => setChurnPeriod(next as '30d' | '3m' | '12m')}
                                ariaLabel="Churn period"
                                compact={compact}
                            />
                        }
                    />
                    <div className="mb-2 flex flex-wrap gap-3 text-[11px] font-semibold text-[#888ea8] dark:text-[#a0a8c0]">
                        <span className="inline-flex items-center gap-1.5">
                            <span className="h-2.5 w-2.5 rounded-sm bg-[#e7515a]" />
                            Churn (30-day %)
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                            <span className="h-2.5 w-2.5 rounded-sm bg-[#e2a03f]" />
                            Past-due accounts
                        </span>
                    </div>
                    {metrics.has_history ? (
                        <AdminChartSlot heightClass={compact ? 'min-h-[250px]' : 'min-h-[220px]'} chartKey={`churn-${churnPeriod}-${dark ? 'dark' : 'light'}`}>
                            {(width) => (
                                <ReactApexChart
                                    key={`churn-${width}`}
                                    type="line"
                                    height={compact ? 250 : 220}
                                    width={width}
                                    series={[
                                        { name: 'Churn (30-day %)', data: churn.map((point) => point.churn_pct) },
                                        { name: 'Past-due accounts', data: churn.map((point) => point.past_due) },
                                    ]}
                                    options={churnOptions}
                                />
                            )}
                        </AdminChartSlot>
                    ) : (
                        <ChartEmpty message="No churn history yet. Daily snapshots record churn and past-due counts." />
                    )}
                </section>
            </div>

            <section className="panel min-w-0 overflow-hidden dark:border dark:border-[#191e3a] dark:bg-[#0e1726]">
                <CardHeader
                    title={<h2 className="text-[15px] font-bold text-[#001C56] dark:text-white-light">Plan mix</h2>}
                    extra={
                        <div className="mt-2 flex flex-wrap items-center gap-3">
                            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#888ea8] dark:text-[#a0a8c0]">
                                <span className="h-2.5 w-2.5 rounded-sm bg-[#2889FE]" />
                                Accounts
                            </span>
                            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#888ea8] dark:text-[#a0a8c0]">
                                <span className="h-2.5 w-2.5 rounded-sm bg-[#001C56] dark:bg-[#7eb6ff]" />
                                MRR share
                            </span>
                        </div>
                    }
                    picker={
                        <AdminPeriodPicker
                            label={periodLabel(MONTH_PERIODS, planPeriod)}
                            value={planPeriod}
                            options={MONTH_PERIODS}
                            onChange={(next) => setPlanPeriod(next as '30d' | '3m' | '12m')}
                            ariaLabel="Plan mix period"
                            compact={compact}
                        />
                    }
                />
                {planMix.some((row) => row.accounts > 0) ? (
                    <>
                        <PlanMixBars rows={planMix} />
                        <div className="mt-3">
                            <AdminDashboardNote>Accounts and MRR share use each company&apos;s billed plan.</AdminDashboardNote>
                        </div>
                    </>
                ) : (
                    <ChartEmpty message="No plan mix yet. MRR is attributed to each company's actual plan." />
                )}
            </section>
        </div>
    );
}
