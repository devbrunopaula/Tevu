'use client';

import type { FleetOverviewMetrics } from '@/lib/fleet-overview/metrics';
import type { ApexOptions } from 'apexcharts';
import { useEffect, useState } from 'react';
import { FleetChartSlot, FleetPeriodButton } from './fleet-shared';

type CostRange = 'week' | 'month' | 'quarter' | 'ytd';

const RANGE_OPTIONS: { value: CostRange; label: string; centerLabel: string }[] = [
    { value: 'week', label: 'This week', centerLabel: 'Weekly Cost' },
    { value: 'month', label: 'This month', centerLabel: 'Monthly Cost' },
    { value: 'quarter', label: 'This quarter', centerLabel: 'Quarterly Cost' },
    { value: 'ytd', label: 'Year to date', centerLabel: 'YTD Cost' },
];

function rangeMultiplier(range: CostRange): number {
    if (range === 'week') return 12 / 52;
    if (range === 'quarter') return 3;
    if (range === 'ytd') {
        const now = new Date();
        const startOfYear = new Date(now.getFullYear(), 0, 1);
        const daysElapsed = Math.max(1, Math.floor((now.getTime() - startOfYear.getTime()) / 86_400_000) + 1);
        return (daysElapsed / 365) * 12;
    }
    return 1;
}

function formatCurrency(dollars: number): string {
    return new Intl.NumberFormat('en-US', {
        style: 'currency',
        currency: 'USD',
        maximumFractionDigits: 0,
    }).format(Math.max(0, Math.round(dollars)));
}

function buildDonutOptions(isDark: boolean, totalDollars: number, centerLabel: string): ApexOptions {
    return {
        chart: {
            type: 'donut',
            fontFamily: 'Nunito, sans-serif',
            toolbar: { show: false },
        },
        dataLabels: { enabled: false },
        stroke: {
            show: true,
            width: 8,
            colors: [isDark ? '#0e1726' : '#ffffff'],
        },
        colors: ['#2889fe', '#805dca', '#e2a03f'],
        legend: {
            show: false,
        },
        plotOptions: {
            pie: {
                donut: {
                    size: '65%',
                    background: 'transparent',
                    labels: {
                        show: true,
                        name: {
                            show: true,
                            fontSize: '14px',
                            fontWeight: 600,
                            color: isDark ? '#888ea8' : '#64748b',
                            offsetY: -8,
                        },
                        value: {
                            show: true,
                            fontSize: '22px',
                            fontWeight: 800,
                            color: isDark ? '#bfc9d4' : '#001c56',
                            offsetY: 8,
                            formatter: (val: string) => formatCurrency(Number(val)),
                        },
                        total: {
                            show: true,
                            label: centerLabel,
                            color: isDark ? '#888ea8' : '#64748b',
                            fontSize: '13px',
                            fontWeight: 600,
                            formatter: () => formatCurrency(totalDollars),
                        },
                    },
                },
            },
        },
        labels: ['Fixed Costs', 'Variable Costs', 'Fuel'],
        tooltip: {
            theme: isDark ? 'dark' : 'light',
            y: {
                formatter: (val: number) => {
                    const pct = totalDollars > 0 ? Math.round((val / totalDollars) * 100) : 0;
                    return `${formatCurrency(val)} (${pct}%)`;
                },
            },
        },
        states: {
            hover: { filter: { type: 'none' } },
            active: { filter: { type: 'none' } },
        },
    };
}

export default function FleetStatistics({ metrics }: { metrics: FleetOverviewMetrics }) {
    const [ready, setReady] = useState(false);
    const [isDark, setIsDark] = useState(false);
    const [range, setRange] = useState<CostRange>('month');

    useEffect(() => {
        setReady(true);
        const updateTheme = () => setIsDark(document.body.classList.contains('dark') || document.documentElement.classList.contains('dark'));
        updateTheme();
        const observer = new MutationObserver(updateTheme);
        observer.observe(document.body, { attributes: true, attributeFilter: ['class'] });
        observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
        return () => observer.disconnect();
    }, []);

    const expenseSlice = metrics.expenseByRange?.[range];
    const base = metrics.costBreakdown ?? {
        fixedMonthlyDollars: 0,
        variableMonthlyDollars: 0,
        fuelMonthlyDollars: 0,
        totalMonthlyDollars: 0,
    };
    const mult = rangeMultiplier(range);
    const fixedDollars = expenseSlice?.fixedDollars ?? Math.round(base.fixedMonthlyDollars * mult);
    const variableDollars = expenseSlice?.variableDollars ?? Math.round(base.variableMonthlyDollars * mult);
    const fuelDollars = expenseSlice?.fuelDollars ?? Math.round(base.fuelMonthlyDollars * mult);
    const totalDollars = expenseSlice?.totalDollars ?? fixedDollars + variableDollars + fuelDollars;

    const activeOption = RANGE_OPTIONS.find((opt) => opt.value === range) ?? RANGE_OPTIONS[1];
    const hasValues = totalDollars > 0;
    const series = hasValues ? [fixedDollars, variableDollars, fuelDollars] : [0, 0, 0];
    const pct = (val: number) => (totalDollars > 0 ? Math.round((val / totalDollars) * 100) : 0);

    return (
        <div className="panel flex h-full min-h-[240px] flex-col border border-[#e0e6ed] shadow-[0_2px_6px_rgba(0,0,0,0.04)] dark:border-[#1b2e4b]">
            <div className="mb-3 flex items-center justify-between dark:text-white-light">
                <h5 className="text-lg font-semibold">Expenses</h5>
                <FleetPeriodButton
                    label={activeOption.label}
                    value={range}
                    options={RANGE_OPTIONS.map(({ value, label }) => ({ value, label }))}
                    onChange={(next) => setRange(next as CostRange)}
                    ariaLabel="Expenses period"
                />
            </div>
            <div className="flex flex-1 flex-col items-center justify-center">
                {hasValues ? (
                    <div className="w-full max-w-[230px]">
                        <FleetChartSlot
                            ready={ready}
                            type="donut"
                            height={205}
                            series={series}
                            options={buildDonutOptions(isDark, totalDollars, activeOption.centerLabel)}
                            chartKey={`cost-donut-${range}-${isDark ? 'dark' : 'light'}-${series.join('-')}`}
                        />
                    </div>
                ) : (
                    <div className="grid min-h-[205px] w-full max-w-[230px] place-content-center text-center text-xs font-semibold text-[#888ea8]">
                        No expenses recorded for this period
                    </div>
                )}
                <div className="mt-2 grid w-full grid-cols-3 gap-2 border-t border-[#e0e6ed] pt-3 text-center text-xs dark:border-[#1b2e4b]">
                    <div>
                        <div className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap font-semibold text-[#64748b] dark:text-[#888ea8]">
                            <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-[#2889fe]" />
                            Fixed
                        </div>
                        <div className="mt-0.5 font-bold text-[#001c56] dark:text-white-light">{pct(fixedDollars)}%</div>
                    </div>
                    <div>
                        <div className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap font-semibold text-[#64748b] dark:text-[#888ea8]">
                            <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-[#805dca]" />
                            Variable
                        </div>
                        <div className="mt-0.5 font-bold text-[#001c56] dark:text-white-light">{pct(variableDollars)}%</div>
                    </div>
                    <div>
                        <div className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap font-semibold text-[#64748b] dark:text-[#888ea8]">
                            <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-[#e2a03f]" />
                            Fuel
                        </div>
                        <div className="mt-0.5 font-bold text-[#001c56] dark:text-white-light">{pct(fuelDollars)}%</div>
                    </div>
                </div>
            </div>
        </div>
    );
}
