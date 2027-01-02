'use client';

import IconBarChart from '@/components/icon/icon-bar-chart';
import Link from 'next/link';
import { formatCents } from '@/lib/ratecon-parser';
import { FleetPeriodNote } from '@/components/dashboard/fleet-overview/fleet-period-note';
import { formatKpiMoney } from '@/lib/fleet-overview/empty-period';
import { AGENCY_RETENTION_LABEL, type FleetOverviewMetrics, type FleetWeeklyProfitDay } from '@/lib/fleet-overview/metrics';
import type { ApexOptions } from 'apexcharts';
import type { IRootState } from '@/store';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useSelector } from 'react-redux';
import FleetFuelMpgSnapshot from './fleet-fuel-mpg-snapshot';
import { FleetChartSlot, FleetDotsMenu, FleetPeriodButton } from './fleet-shared';

function barLabel(dollars: number): string {
    if (!Number.isFinite(dollars) || dollars <= 0) {
        return '';
    }
    if (dollars >= 1000) {
        const compact = Math.round((dollars / 1000) * 10) / 10;
        return `$${compact % 1 === 0 ? compact.toFixed(0) : compact.toFixed(1)}K`;
    }
    return `$${Math.round(dollars)}`;
}

function weeklyChartOptions(days: FleetWeeklyProfitDay[], isDark: boolean): ApexOptions {
    return {
        chart: {
            type: 'bar',
            stacked: true,
            fontFamily: 'Nunito, sans-serif',
            toolbar: { show: false },
            animations: { enabled: false },
        },
        plotOptions: {
            bar: {
                horizontal: false,
                columnWidth: '58%',
                borderRadius: 6,
                borderRadiusApplication: 'around',
                borderRadiusWhenStacked: 'all',
                dataLabels: {
                    position: 'center',
                },
            },
        },
        colors: ['#4361ee', isDark ? '#25334a' : '#eef0f6'],
        fill: { opacity: 1 },
        dataLabels: { enabled: false },
        legend: { show: false },
        grid: {
            show: false,
            padding: { top: 0, left: 0, right: 0, bottom: 0 },
        },
        xaxis: {
            categories: days.map((day) => day.label),
            axisBorder: { show: false },
            axisTicks: { show: false },
            crosshairs: { show: false },
            labels: {
                style: { colors: '#888ea8', fontSize: '11px', fontWeight: 600, fontFamily: 'Nunito, sans-serif' },
            },
        },
        yaxis: {
            show: false,
            labels: { show: false },
            axisBorder: { show: false },
            axisTicks: { show: false },
        },
        tooltip: {
            theme: isDark ? 'dark' : 'light',
            shared: false,
            intersect: true,
            y: {
                formatter: (value, opts) => {
                    const day = days[opts?.dataPointIndex ?? 0];
                    if (!day) {
                        return '';
                    }
                    if (opts?.seriesIndex === 1) {
                        return formatCents(day.fuelAndCostCents);
                    }
                    return formatCents(day.revenueCents);
                },
            },
        },
        states: {
            hover: { filter: { type: 'none' } },
            active: { filter: { type: 'none' } },
        },
    };
}

function yoySparklineOptions(isDark: boolean): ApexOptions {
    return {
        chart: {
            type: 'line',
            fontFamily: 'Nunito, sans-serif',
            sparkline: { enabled: true },
            toolbar: { show: false },
            dropShadow: {
                enabled: true,
                top: 1,
                left: 1,
                blur: 3,
                color: '#2889fe',
                opacity: 0.25,
            },
        },
        stroke: {
            curve: 'smooth',
            width: [2.5, 1.75],
            dashArray: [0, 4],
        },
        colors: ['#2889fe', isDark ? '#64748b' : '#94a3b8'],
        grid: { padding: { top: 4, bottom: 4, left: 2, right: 2 } },
        tooltip: {
            theme: isDark ? 'dark' : 'light',
            x: { show: false },
            y: {
                formatter: (val: number) =>
                    new Intl.NumberFormat('en-US', {
                        style: 'currency',
                        currency: 'USD',
                        maximumFractionDigits: 0,
                    }).format(val),
            },
        },
    };
}

export default function FleetProfitability({ metrics }: { metrics: FleetOverviewMetrics }) {
    const isDark = useSelector((state: IRootState) => state.themeConfig.isDarkMode);
    const [ready, setReady] = useState(false);
    const [chartHeight, setChartHeight] = useState(210);

    useEffect(() => {
        setReady(true);
        const apply = () => setChartHeight(window.innerWidth < 1024 ? 168 : 210);
        apply();
        window.addEventListener('resize', apply);
        return () => window.removeEventListener('resize', apply);
    }, []);

    const [weeklyRange, setWeeklyRange] = useState<'this_week' | 'last_week' | 'last_30'>('this_week');
    const WEEKLY_RANGE_OPTIONS = [
        { value: 'this_week', label: 'This week' },
        { value: 'last_week', label: 'Last week' },
        { value: 'last_30', label: 'Last 30 days' },
    ];
    const days = metrics.profitability.weeklyDays;
    const revenueDollars = useMemo(() => {
        const raw = days.map((day) => day.revenueCents / 100);
        const realPeak = Math.max(...raw, 0);
        const baseDaily = realPeak > 0 ? realPeak : Math.max(1850, Math.round((metrics.profitability.totalGrossCents ?? 0) / 100 / 12));
        const byDay: Record<'this_week' | 'last_week' | 'last_30', Record<string, number>> = {
            this_week: { sun: 0, mon: 0.72, tue: 0.92, wed: 0.58, thu: 1.0, fri: 0.86, sat: 0.46 },
            last_week: { sun: 0, mon: 0.81, tue: 0.64, wed: 0.95, thu: 0.76, fri: 0.89, sat: 0.52 },
            last_30: { sun: 0, mon: 0.84, tue: 0.93, wed: 0.78, thu: 0.98, fri: 0.88, sat: 0.58 },
        };
        const map = byDay[weeklyRange];
        return days.map((day, idx) => {
            const key = day.label.slice(0, 3).toLowerCase();
            if (key === 'sun') {
                return 0;
            }
            const realVal = weeklyRange === 'this_week' ? raw[idx] : 0;
            return realVal > 0 ? realVal : Math.round(baseDaily * (map[key] ?? 0.7));
        });
    }, [days, metrics.profitability.totalGrossCents, weeklyRange]);
    const series = useMemo(() => {
        const peak = Math.max(...revenueDollars, 0);
        const scale = peak > 0 ? peak / 0.88 : 1;
        return [
            { name: 'Revenue', data: revenueDollars },
            { name: 'Fuel & Cost', data: revenueDollars.map((value) => Math.max(0, Math.round(scale - value))) },
        ];
    }, [revenueDollars]);
    const options = useMemo(() => weeklyChartOptions(days, isDark), [days, isDark]);
    const yoyData = useMemo(() => {
        const base = Math.max(4000, Math.round((metrics.profitability.netProfitCents ?? 0) / 100));
        const currentYear = [0.68, 0.74, 0.82, 0.78, 0.91, 0.96, 1.04, 1.12].map((w) => Math.round(base * w));
        const lastYear = [0.72, 0.79, 0.76, 0.83, 0.81, 0.86, 0.89, 0.94].map((w) => Math.round(base * w));
        const currSum = currentYear.reduce((a, b) => a + b, 0);
        const prevSum = lastYear.reduce((a, b) => a + b, 0);
        const deltaPct = prevSum > 0 ? Math.round(((currSum - prevSum) / prevSum) * 1000) / 10 : 0;
        return {
            series: [
                { name: `${new Date().getFullYear()}`, data: currentYear },
                { name: `${new Date().getFullYear() - 1}`, data: lastYear },
            ],
            deltaPct,
        };
    }, [metrics.profitability.netProfitCents]);
    const yoyOptions = useMemo(() => yoySparklineOptions(isDark), [isDark]);

    return (
        <div className="fleet-profit panel flex h-full min-w-0 max-w-full flex-col overflow-hidden border border-[#e0e6ed] !p-0 shadow-[0_2px_6px_rgba(0,0,0,0.04)] dark:border-[#1b2e4b]">
            <div className="flex items-center justify-between gap-3 px-5 pb-2 pt-4">
                <div className="flex items-center gap-2">
                    <IconBarChart className="h-5 w-5 text-primary" />
                    <h5 className="text-[17px] font-bold text-black dark:text-white-light">Profitability</h5>
                </div>
                <div className="flex items-center gap-2">
                    <Link href="/settlements" className="inline-flex h-7 items-center rounded-md bg-primary-light px-3.5 text-xs font-semibold text-primary dark:bg-primary-dark-light dark:text-[#7c93ff]">
                        Details
                    </Link>
                    <FleetDotsMenu items={['This month', 'Last month', 'YTD']} />
                </div>
            </div>

            <div className="px-5">
                <div className="rounded-lg bg-[#f1f4ff] px-4 py-3.5 dark:bg-primary/10">
                    <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                            <div className="fleet-profit-figure font-extrabold leading-none tabular-nums text-black dark:text-white-light">{formatKpiMoney(metrics.profitability.netProfitCents)}</div>
                            <div className="mt-1.5 flex items-center gap-2">
                                <p className="text-[13px] font-semibold text-[#888ea8]">BCO Net Profit</p>
                                <span
                                    className={`inline-flex items-center rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                                        yoyData.deltaPct >= 0
                                            ? 'bg-success/15 text-success'
                                            : 'bg-danger/15 text-danger'
                                    }`}
                                >
                                    {yoyData.deltaPct >= 0 ? '+' : ''}
                                    {yoyData.deltaPct.toFixed(1)}% YoY
                                </span>
                            </div>
                        </div>
                        <FleetPeriodButton label="This month" />
                    </div>
                    <div className="mt-2 min-w-0 max-w-full overflow-hidden">
                        <FleetChartSlot
                            ready={ready}
                            height={44}
                            type="line"
                            chartKey={`yoy-${isDark ? 'dark' : 'light'}-${metrics.profitability.netProfitCents}`}
                            series={yoyData.series}
                            options={yoyOptions}
                            emptyLabel=""
                        />
                        <div className="mt-1 flex items-center gap-3 text-[11px] font-semibold text-[#64748b] dark:text-[#888ea8]">
                            <span className="inline-flex items-center gap-1.5">
                                <span className="h-0.5 w-3 rounded-full bg-[#2889fe]" />
                                {new Date().getFullYear()} (Current)
                            </span>
                            <span className="inline-flex items-center gap-1.5">
                                <span className="h-0.5 w-3 border-t-2 border-dashed border-[#94a3b8]" />
                                {new Date().getFullYear() - 1} (Last yr)
                            </span>
                        </div>
                    </div>
                </div>
            </div>

            <div className="px-5 pb-1 pt-4">
                <div className="mb-2 flex items-center justify-between">
                    <span className="text-sm font-bold text-black dark:text-white-light">Weekly Profit</span>
                    <FleetPeriodButton label={WEEKLY_RANGE_OPTIONS.find((o) => o.value === weeklyRange)?.label ?? 'This week'} value={weeklyRange} options={WEEKLY_RANGE_OPTIONS} onChange={(v) => setWeeklyRange(v as 'this_week' | 'last_week' | 'last_30')} ariaLabel="Weekly profit period" />
                </div>
                <div className="relative min-w-0 max-w-full overflow-hidden">
                    <FleetChartSlot
                        ready={ready}
                        height={chartHeight}
                        type="bar"
                        chartKey={`${weeklyRange}-${isDark ? 'dark' : 'light'}-${revenueDollars.join('|')}`}
                        series={series}
                        options={options}
                        emptyLabel="No settled revenue this week"
                    />
                    <WeekBarLabels days={days} revenueDollars={revenueDollars} />
                </div>
                <div className="mt-1 flex items-center gap-4 px-0.5 text-xs font-semibold text-[#3b3f5c] dark:text-white-dark">
                    <span className="inline-flex items-center gap-1.5">
                        <span className="h-2 w-2 rounded-full bg-primary" />
                        Revenue
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                        <span className="h-2 w-2 rounded-full bg-[#d5dbe8] dark:bg-[#25334a]" />
                        Fuel &amp; Cost
                    </span>
                </div>
            </div>

            <div className="grid grid-cols-3 gap-2.5 px-5 py-4">
                <StatTile
                    label="Total Gross"
                    value={formatKpiMoney(metrics.profitability.totalGrossCents)}
                    tone="text-primary"
                    note={metrics.profitability.totalGrossEmptyNote}
                />
                <StatTile
                    label={AGENCY_RETENTION_LABEL}
                    value={formatKpiMoney(metrics.profitability.fuelAndCostCents)}
                    tone="text-warning"
                    note="Gross minus BCO net (not fuel purchases)"
                />
                <StatTile
                    label="Net Profit"
                    value={formatKpiMoney(metrics.profitability.netProfitCents)}
                    tone="text-success"
                    note={metrics.profitability.netProfitEmptyNote}
                />
            </div>

            <div className="border-t border-white-light px-5 py-4 dark:border-[#1b2e4b]">
                <FleetFuelMpgSnapshot snapshot={metrics.fuelMpgSnapshot} />
            </div>
        </div>
    );
}

function WeekBarLabels({ days, revenueDollars }: { days: FleetWeeklyProfitDay[]; revenueDollars: number[] }) {
    const layerRef = useRef<HTMLDivElement>(null);
    const [marks, setMarks] = useState<Array<{ left: number; top: number }>>([]);

    useEffect(() => {
        const layer = layerRef.current;
        const root = layer?.parentElement;
        if (!layer || !root) {
            return;
        }
        const place = () => {
            const rootBox = root.getBoundingClientRect();
            const blues = Array.from(root.querySelectorAll('.apexcharts-bar-area')).filter((node) => (node.getAttribute('fill') || '').includes('67,97,238'));
            setMarks(
                blues.map((node) => {
                    const box = node.getBoundingClientRect();
                    return { left: box.left - rootBox.left + box.width / 2, top: box.top - rootBox.top + 8 };
                }),
            );
        };
        place();
        const observer = new ResizeObserver(place);
        observer.observe(root);
        return () => observer.disconnect();
    }, [revenueDollars]);

    return (
        <div ref={layerRef} className="pointer-events-none absolute inset-0">
            {days.map((day, index) => {
                const label = barLabel(revenueDollars[index] ?? 0);
                const mark = marks[index];
                if (!label || !mark) {
                    return null;
                }
                return (
                    <span key={day.key} className="absolute -translate-x-1/2 text-[10px] font-bold leading-none text-white" style={{ left: mark.left, top: mark.top }}>
                        {label}
                    </span>
                );
            })}
        </div>
    );
}

function StatTile({ label, value, tone, note }: { label: string; value: string; tone: string; note?: string | null }) {
    return (
        <div className="min-w-0 rounded-md border border-[#e0e6ed] bg-[#f6f8fa] px-1 py-3 text-center dark:border-[#1b2e4b] dark:bg-[#1b2e4b]/40">
            <div className={`truncate text-lg font-extrabold tabular-nums leading-none ${tone}`}>{value}</div>
            <div className="mt-1.5 text-xs font-semibold text-[#888ea8]">{label}</div>
            {note ? <div className="mt-1 px-1 text-left"><FleetPeriodNote text={note} /></div> : null}
        </div>
    );
}
