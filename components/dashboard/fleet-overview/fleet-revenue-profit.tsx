'use client';

import { REVENUE_OPERATING_MARGIN_LABEL, type FleetOverviewMetrics } from '@/lib/fleet-overview/metrics';
import { formatCents } from '@/lib/ratecon-parser';
import type { IRootState } from '@/store';
import type { ApexOptions } from 'apexcharts';
import { useEffect, useMemo, useState } from 'react';
import { useSelector } from 'react-redux';
import { FleetChartSlot, FleetPeriodButton } from './fleet-shared';

type RevenueRange = 'week' | 'month' | 'quarter' | 'ytd';

const RANGE_OPTIONS: { value: RevenueRange; label: string }[] = [
    { value: 'week', label: 'This week' },
    { value: 'month', label: 'This month' },
    { value: 'quarter', label: 'This quarter' },
    { value: 'ytd', label: 'Year to date' },
];

function buildRevenueOptions(categories: string[], isDark: boolean, yMax: number): ApexOptions {
    return {
        chart: {
            type: 'bar',
            fontFamily: 'Nunito, sans-serif',
            toolbar: { show: false },
            zoom: { enabled: false },
            animations: { enabled: false },
        },
        plotOptions: {
            bar: {
                horizontal: false,
                columnWidth: '55%',
                borderRadius: 4,
            },
        },
        dataLabels: { enabled: false },
        stroke: {
            show: true,
            width: 0,
        },
        colors: [isDark ? '#2889fe' : '#1b55e2', '#e7515a'],
        xaxis: {
            categories,
            axisBorder: { show: false },
            axisTicks: { show: false },
            labels: {
                offsetY: 2,
                style: {
                    fontSize: '10px',
                    colors: '#888ea8',
                    fontFamily: 'Nunito, sans-serif',
                },
            },
        },
        yaxis: {
            min: 0,
            max: yMax > 0 ? yMax * 1.15 : undefined,
            tickAmount: 4,
            labels: {
                formatter: (value: number) => (value >= 1000 ? `$${(value / 1000).toFixed(1)}k` : `$${Math.round(value)}`),
                offsetX: -8,
                style: {
                    fontSize: '10px',
                    colors: '#888ea8',
                    fontFamily: 'Nunito, sans-serif',
                },
            },
        },
        grid: {
            borderColor: isDark ? '#191e3a' : '#e0e6ed',
            strokeDashArray: 4,
            xaxis: { lines: { show: false } },
            yaxis: { lines: { show: true } },
            padding: { top: 0, right: 4, bottom: 0, left: 4 },
        },
        legend: { show: false },
        tooltip: {
            theme: isDark ? 'dark' : 'light',
            shared: true,
            intersect: false,
            y: {
                formatter: (val: number) =>
                    new Intl.NumberFormat('en-US', {
                        style: 'currency',
                        currency: 'USD',
                        maximumFractionDigits: 0,
                    }).format(val),
            },
        },
        fill: { opacity: 1 },
        states: {
            hover: { filter: { type: 'none' } },
            active: { filter: { type: 'none' } },
        },
    };
}

export default function FleetRevenueProfit({ metrics }: { metrics: FleetOverviewMetrics }) {
    const isDark = useSelector((state: IRootState) => state.themeConfig.isDarkMode);
    const [ready, setReady] = useState(false);
    const [range, setRange] = useState<RevenueRange>('month');

    useEffect(() => {
        setReady(true);
    }, []);

    const chart = metrics.revenueByRange?.[range];
    const categories = chart?.categories ?? [];
    const income = chart?.incomeDollars ?? [];
    const expenses = chart?.expenseDollars ?? [];
    const totalProfitCents = chart?.totalProfitCents ?? 0;
    const hasActivity = useMemo(() => income.some((v) => v > 0) || expenses.some((v) => v > 0), [income, expenses]);
    const yMax = useMemo(() => Math.max(...income, ...expenses, 0), [income, expenses]);

    const activeOption = RANGE_OPTIONS.find((o) => o.value === range) ?? RANGE_OPTIONS[1];
    const series = useMemo(
        () => [
            { name: 'Gross revenue', data: income },
            { name: 'Expenses', data: expenses },
        ],
        [income, expenses],
    );
    const options = useMemo(() => buildRevenueOptions(categories, isDark, yMax), [categories, isDark, yMax]);

    return (
        <div className="panel flex h-full min-h-[240px] flex-col border border-[#e0e6ed] shadow-[0_2px_6px_rgba(0,0,0,0.04)] dark:border-[#1b2e4b]">
            <div className="mb-1 flex items-center justify-between dark:text-white-light">
                <h5 className="text-lg font-semibold">Revenue</h5>
                <FleetPeriodButton
                    label={activeOption.label}
                    value={range}
                    options={RANGE_OPTIONS}
                    onChange={(next) => setRange(next as RevenueRange)}
                    ariaLabel="Revenue period"
                />
            </div>
            <p className="mb-0.5 text-xs font-semibold text-[#64748b] dark:text-[#888ea8]">
                {REVENUE_OPERATING_MARGIN_LABEL}{' '}
                <span className="ml-1 font-bold tabular-nums text-primary">{formatCents(totalProfitCents)}</span>
            </p>
            <p className="mb-2 text-[10px] font-medium text-[#888ea8]">Load gross minus fuel &amp; operating costs in range</p>
            <div className="flex flex-1 flex-col justify-between">
                <div className="w-full">
                    <FleetChartSlot
                        ready={ready}
                        type="bar"
                        height={195}
                        series={series}
                        options={options}
                        chartKey={`rev-profit-${range}-${isDark ? 'dark' : 'light'}-${income.join('-')}`}
                        emptyLabel={hasActivity ? undefined : 'No revenue in this period'}
                    />
                </div>
                <div className="mt-1 flex items-center justify-center gap-4 border-t border-[#e0e6ed] pt-2.5 text-xs font-semibold text-[#64748b] dark:border-[#1b2e4b] dark:text-[#888ea8]">
                    <span className="inline-flex items-center gap-1.5">
                        <span className="h-2.5 w-2.5 rounded-full bg-[#1b55e2] dark:bg-[#2889fe]" />
                        Gross revenue
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                        <span className="h-2.5 w-2.5 rounded-full bg-[#e7515a]" />
                        Expenses
                    </span>
                </div>
            </div>
        </div>
    );
}