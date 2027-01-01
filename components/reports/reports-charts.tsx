'use client';

import type { ApexOptions } from 'apexcharts';
import dynamic from 'next/dynamic';
import { formatUsd, formatUsdExact } from '@/lib/reports/format';
import type { ExpenseSlice, MonthPoint, TopMetric, TopRow, WaterfallStep } from '@/lib/reports/types';

const ReactApexChart = dynamic(() => import('react-apexcharts'), { ssr: false });

const EXPENSE_COLORS = ['#2889FE', '#001C56', '#7CA5FF', '#F5B942', '#8B5CF6', '#94A3B8'];

function chartValue(cents: number | null): number | null {
    return cents;
}

export function RevenueYearChart({ points, year }: { points: MonthPoint[]; year: number }) {
    const partial = points.some((point) => point.partial && point.currentCents != null);
    const options: ApexOptions = {
        chart: { type: 'area', toolbar: { show: false }, fontFamily: 'Nunito, sans-serif', zoom: { enabled: false } },
        stroke: { curve: 'smooth', width: [2.5, 2], dashArray: [0, 6] },
        colors: ['#2889FE', '#94A3B8'],
        fill: { type: ['gradient', 'solid'], gradient: { shadeIntensity: 0.2, opacityFrom: 0.28, opacityTo: 0.04 }, opacity: [1, 0] },
        dataLabels: { enabled: false },
        markers: { size: [3, 0] },
        legend: { show: true, position: 'top', horizontalAlign: 'right' },
        grid: { borderColor: '#E0E6ED' },
        xaxis: { categories: points.map((point) => (point.partial ? `${point.label}*` : point.label)) },
        yaxis: { labels: { formatter: (value) => formatUsd(Math.round(value)) } },
        tooltip: {
            y: {
                formatter: (value) => (value == null ? '—' : formatUsd(Math.round(value))),
            },
        },
        forecastDataPoints: partial ? { count: 1, fillOpacity: 0.25, strokeWidth: 2, dashArray: 5 } : undefined,
    };
    return (
        <div>
            <ReactApexChart
                type="area"
                height={250}
                options={options}
                series={[
                    { name: String(year), data: points.map((point) => chartValue(point.currentCents)) },
                    { name: String(year - 1), data: points.map((point) => chartValue(point.previousCents)) },
                ]}
            />
            {partial ? <p className="mt-1 text-[11px] text-white-dark">* Current month is partial and uses a dashed segment.</p> : null}
        </div>
    );
}

export function ExpenseDonutChart({ slices, totalCents }: { slices: ExpenseSlice[]; totalCents: number }) {
    const options: ApexOptions = {
        chart: { type: 'donut', fontFamily: 'Nunito, sans-serif' },
        labels: slices.map((slice) => slice.label),
        colors: EXPENSE_COLORS,
        legend: { show: false },
        dataLabels: { enabled: false },
        plotOptions: {
            pie: {
                donut: {
                    size: '72%',
                    labels: {
                        show: true,
                        total: {
                            show: true,
                            label: 'Total expenses',
                            formatter: () => formatUsd(totalCents),
                        },
                    },
                },
            },
        },
    };
    if (slices.length === 0) {
        return <p className="py-10 text-center text-sm text-white-dark">No expenses in this period.</p>;
    }
    return <ReactApexChart type="donut" height={180} options={options} series={slices.map((slice) => slice.cents)} />;
}

export function SettledMonthChart({ points, year }: { points: MonthPoint[]; year: number }) {
    const options: ApexOptions = {
        chart: { type: 'bar', toolbar: { show: false }, fontFamily: 'Nunito, sans-serif' },
        colors: ['#2889FE', '#CBD5E1'],
        plotOptions: { bar: { columnWidth: '55%', borderRadius: 3 } },
        dataLabels: { enabled: false },
        legend: { position: 'top', horizontalAlign: 'right' },
        grid: { borderColor: '#E0E6ED' },
        xaxis: { categories: points.map((point) => point.label) },
        yaxis: { labels: { formatter: (value) => formatUsd(Math.round(value)) } },
    };
    return (
        <ReactApexChart
            type="bar"
            height={240}
            options={options}
            series={[
                { name: String(year), data: points.map((point) => chartValue(point.currentCents)) },
                { name: String(year - 1), data: points.map((point) => chartValue(point.previousCents)) },
            ]}
        />
    );
}

export function WaterfallChart({ steps }: { steps: WaterfallStep[] }) {
    const peak = Math.max(1, ...steps.map((step) => Math.abs(step.cents)), steps[0]?.cents ?? 0);
    let running = 0;
    const bars = steps.map((step) => {
        const amount = Math.abs(step.cents);
        if (step.kind === 'gross' || step.kind === 'total') {
            running = step.kind === 'total' ? amount : step.cents;
            return { ...step, base: 0, amount };
        }
        if (step.kind === 'add') {
            const base = running;
            running += step.cents;
            return { ...step, base, amount };
        }
        running -= amount;
        return { ...step, base: Math.max(0, running), amount };
    });
    const chartHeight = 160;
    const slot = 100;
    const width = Math.max(slot, bars.length * slot);
    return (
        <div>
            <div className="mb-3 flex flex-wrap gap-3 text-xs text-white-dark">
                <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-2 rounded-sm bg-[#2889FE]" /> Gross
                </span>
                <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-2 rounded-sm bg-[#00AB55]" /> Added
                </span>
                <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-2 rounded-sm bg-[#E7515A]" /> Deducted
                </span>
                <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-2 rounded-sm bg-[#001C56]" /> Settled
                </span>
            </div>
            <svg className="h-[220px] w-full" viewBox={`0 0 ${width} 220`} role="img" aria-label="Settlement waterfall">
                {bars.map((step, index) => {
                    const height = Math.max(4, Math.round((step.amount / peak) * chartHeight));
                    const offset = Math.round((step.base / peak) * chartHeight);
                    const x = index * slot + 28;
                    const y = 28 + (chartHeight - offset - height);
                    const fill = step.kind === 'gross' ? 'fill-[#2889FE]' : step.kind === 'add' ? 'fill-[#00AB55]' : step.kind === 'total' ? 'fill-[#001C56]' : 'fill-[#E7515A]';
                    const label = step.kind === 'deduct' ? `−${formatUsd(step.cents)}` : formatUsd(step.cents);
                    const connectorY = 28 + (chartHeight - Math.round(((step.base + (step.kind === 'deduct' ? step.amount : 0)) / peak) * chartHeight));
                    return (
                        <g key={step.id}>
                            {index > 0 ? <line x1={index * slot - 8} y1={connectorY} x2={x} y2={connectorY} className="stroke-[#d0d7e2]" strokeWidth="1" /> : null}
                            <text x={x + 22} y={Math.max(12, y - 6)} textAnchor="middle" fontSize="11" className="fill-[#0e1726] font-semibold">
                                {label}
                            </text>
                            <rect x={x} y={y} width="44" height={height} rx="3" className={fill} />
                            <text x={x + 22} y="210" textAnchor="middle" fontSize="10" className="fill-[#888ea8]">
                                {step.label}
                            </text>
                        </g>
                    );
                })}
            </svg>
        </div>
    );
}

function topValue(row: TopRow, metric: TopMetric): string {
    if (metric === 'loads') {
        return String(row.loads);
    }
    if (metric === 'miles') {
        return row.miles.toLocaleString('en-US');
    }
    if (metric === 'rpm') {
        return row.rpm == null ? '—' : `$${row.rpm.toFixed(2)}`;
    }
    return formatUsdExact(row.revenueCents);
}

export function HorizontalTopChart({ rows, metric = 'revenue' }: { rows: TopRow[]; metric?: TopMetric }) {
    const max = Math.max(1, ...rows.map((row) => row.value));
    if (rows.length === 0) {
        return <p className="py-8 text-center text-sm text-white-dark">No rows for this period.</p>;
    }
    return (
        <ul className="space-y-2.5">
            {rows.map((row, index) => (
                <li key={row.id} className="grid grid-cols-[minmax(0,9rem)_minmax(0,1fr)_auto] items-center gap-3">
                    <p className="truncate text-xs font-semibold text-[#0e1726] dark:text-white-light">{row.label}</p>
                    <svg className="h-2.5 w-full" viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden>
                        <rect x="0" y="0" width="100" height="10" rx="5" className="fill-[#eef1f6] dark:fill-[#1b2e4b]" />
                        <rect
                            x="0"
                            y="0"
                            width={Math.max(2, Math.round((row.value / max) * 100))}
                            height="10"
                            rx="5"
                            className={index === 0 ? 'fill-[#2889FE]' : 'fill-[#7CA5FF]'}
                        />
                    </svg>
                    <span className="text-xs font-semibold tabular-nums text-[#0e1726] dark:text-white-light">{topValue(row, metric)}</span>
                </li>
            ))}
        </ul>
    );
}
