'use client';

import IconBarChart from '@/components/icon/icon-bar-chart';
import Link from 'next/link';
import { formatCents } from '@/lib/ratecon-parser';
import { formatCompactMoney, type FleetOverviewMetrics, type FleetWeeklyProfitDay } from '@/lib/fleet-overview/metrics';
import type { ApexOptions } from 'apexcharts';
import { useEffect, useMemo, useRef, useState } from 'react';
import FleetFuelMpgSnapshot from './fleet-fuel-mpg-snapshot';
import FleetRecentDocuments from './fleet-recent-documents';
import { FleetChartSlot, FleetDotsMenu, FleetPeriodButton } from './fleet-shared';

function netProfitLabel(cents: number | null): string {
    if (cents == null || !Number.isFinite(cents)) {
        return '$0.00';
    }
    return formatCents(cents);
}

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

function weeklyChartOptions(days: FleetWeeklyProfitDay[]): ApexOptions {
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
                borderRadius: 8,
                borderRadiusApplication: 'around',
                borderRadiusWhenStacked: 'last',
                dataLabels: {
                    position: 'center',
                },
            },
        },
        colors: ['#4361ee', '#eef0f6'],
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
            shared: true,
            intersect: false,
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

export default function FleetProfitability({ metrics, showDocuments = true }: { metrics: FleetOverviewMetrics; showDocuments?: boolean }) {
    const [ready, setReady] = useState(false);
    const [chartHeight, setChartHeight] = useState(168);

    useEffect(() => {
        setReady(true);
        const apply = () => setChartHeight(window.innerWidth < 1024 ? 168 : 176);
        apply();
        window.addEventListener('resize', apply);
        return () => window.removeEventListener('resize', apply);
    }, []);

    const days = metrics.profitability.weeklyDays;
    const revenueDollars = useMemo(() => days.map((day) => day.revenueCents / 100), [days]);
    const series = useMemo(() => {
        const peak = Math.max(...revenueDollars, 0);
        const scale = peak > 0 ? peak / 0.85 : 1;
        return [
            { name: 'Revenue', data: revenueDollars },
            { name: 'Fuel & Cost', data: revenueDollars.map((value) => Math.max(0, scale - value)) },
        ];
    }, [revenueDollars]);
    const options = useMemo(() => weeklyChartOptions(days), [days]);

    return (
        <div className="fleet-profit panel flex h-full min-w-0 flex-col border border-[#e0e6ed] !p-0 shadow-[0_2px_6px_rgba(0,0,0,0.04)] dark:border-[#1b2e4b]">
            <div className="flex items-center justify-between gap-3 px-5 pb-2 pt-4">
                <div className="flex items-center gap-2">
                    <IconBarChart className="h-5 w-5 text-primary" />
                    <h5 className="text-[17px] font-bold text-black dark:text-white-light">Profitability</h5>
                </div>
                <div className="flex items-center gap-2">
                    <Link href="/settlements" className="inline-flex h-7 items-center rounded-md bg-primary-light px-3.5 text-xs font-semibold text-primary">
                        Details
                    </Link>
                    <FleetDotsMenu items={['This month', 'Last month', 'YTD']} />
                </div>
            </div>

            <div className="px-5">
                <div className="flex items-end justify-between gap-3 rounded-lg bg-[#F4F5FF] px-4 py-4 dark:bg-primary/10">
                    <div>
                        <div className="fleet-profit-figure font-extrabold leading-none tabular-nums text-black dark:text-white-light">{netProfitLabel(metrics.profitability.netProfitCents)}</div>
                        <p className="mt-2 text-[13px] font-semibold text-[#888ea8]">BCO Net Profit</p>
                    </div>
                    <FleetPeriodButton label="This month" />
                </div>
            </div>

            <div className="fleet-profit-chart px-5 pb-1 pt-4">
                <div className="mb-2 flex items-center justify-between">
                    <span className="text-sm font-bold text-black dark:text-white-light">Weekly Profit</span>
                    <FleetPeriodButton label="This week" />
                </div>
                <div className="relative">
                    <FleetChartSlot
                        ready={ready}
                        height={chartHeight}
                        type="bar"
                        chartKey={days.map((day) => `${day.label}-${day.revenueCents}`).join('|')}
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
                        <span className="h-2 w-2 rounded-full bg-[#d5dbe8]" />
                        Fuel &amp; Cost
                    </span>
                </div>
            </div>

            <div className="grid grid-cols-3 gap-2.5 px-5 py-4">
                <StatTile label="Total Gross" value={formatCompactMoney(metrics.profitability.totalGrossCents)} tone="text-primary" />
                <StatTile label="Fuel & Costs" value={formatCompactMoney(metrics.profitability.fuelAndCostCents)} tone="text-warning" />
                <StatTile label="Net Profit" value={formatCompactMoney(metrics.profitability.netProfitCents)} tone="text-success" />
            </div>

            <div className="border-t border-white-light px-5 py-4 dark:border-[#1b2e4b]">
                <FleetFuelMpgSnapshot snapshot={metrics.fuelMpgSnapshot} />
            </div>

            {showDocuments ? (
                <div className="fleet-docs-inline mt-auto border-t border-[#ebedf2] px-5 py-4 dark:border-[#1b2e4b]">
                    <h6 className="mb-4 text-[15px] font-bold text-black dark:text-white-light">Recent Documents</h6>
                    <FleetRecentDocuments items={metrics.recentDocuments} />
                </div>
            ) : null}
        </div>
    );
}

function WeekBarLabels({ days, revenueDollars }: { days: FleetWeeklyProfitDay[]; revenueDollars: number[] }) {
    const layerRef = useRef<HTMLDivElement>(null);
    const [marks, setMarks] = useState<Array<{ left: number; top: number } | null>>([]);

    useEffect(() => {
        const layer = layerRef.current;
        const root = layer?.parentElement;
        if (!layer || !root) {
            return;
        }
        const place = () => {
            const rootBox = root.getBoundingClientRect();
            const blues = Array.from(root.querySelectorAll('.apexcharts-bar-area')).filter((node) => (node.getAttribute('fill') || '').replace(/\s/g, '').includes('67,97,238'));
            setMarks(
                blues.map((node) => {
                    const box = node.getBoundingClientRect();
                    if (box.height < 16) {
                        return null;
                    }
                    return { left: box.left - rootBox.left + box.width / 2, top: box.top - rootBox.top + box.height / 2 - 6 };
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

function StatTile({ label, value, tone }: { label: string; value: string; tone: string }) {
    return (
        <div className="min-w-0 rounded-md border border-[#e0e6ed] bg-[#f6f8fa] px-1 py-3 text-center dark:border-[#1b2e4b] dark:bg-[#1b2e4b]/40">
            <div className={`truncate text-lg font-extrabold tabular-nums leading-none ${tone}`}>{value}</div>
            <div className="mt-1.5 text-xs font-semibold text-[#888ea8]">{label}</div>
        </div>
    );
}
