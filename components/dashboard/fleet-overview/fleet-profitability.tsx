'use client';

import IconBarChart from '@/components/icon/icon-bar-chart';
import { formatCompactMoney, type FleetOverviewMetrics, type FleetWeeklyProfitDay } from '@/lib/fleet-overview/metrics';
import { formatCents } from '@/lib/ratecon-parser';
import type { IRootState } from '@/store';
import type { ApexOptions } from 'apexcharts';
import { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import FleetRecentDocuments from './fleet-recent-documents';
import { FleetChartSlot, FleetDotsMenu, FleetPeriodButton, FleetSoftLink } from './fleet-shared';

function dollarFigure(cents: number | null): string {
    if (cents == null || !Number.isFinite(cents) || cents === 0) {
        return '$0.00';
    }
    return formatCents(cents);
}

function statFigure(cents: number | null): string {
    if (cents == null || !Number.isFinite(cents) || cents === 0) {
        return '$0';
    }
    return formatCompactMoney(cents);
}

function barLabel(dollars: number): string {
    if (!Number.isFinite(dollars) || dollars < 100) {
        return '';
    }
    if (dollars >= 1000) {
        const compact = Math.round(dollars / 100) / 10;
        return `$${compact % 1 === 0 ? compact.toFixed(0) : compact.toFixed(1)}K`;
    }
    return `$${Math.round(dollars)}`;
}

function weeklyOptions(days: FleetWeeklyProfitDay[], isDark: boolean): ApexOptions {
    const labelColor = isDark ? '#888ea8' : '#888ea8';
    const tallest = Math.max(...days.map((day) => day.revenueCents / 100), 1);
    return {
        chart: {
            type: 'bar',
            stacked: true,
            fontFamily: 'Nunito, sans-serif',
            toolbar: { show: false },
            parentHeightOffset: 0,
        },
        plotOptions: {
            bar: {
                horizontal: false,
                columnWidth: '46%',
                borderRadius: 10,
                borderRadiusApplication: 'end',
                borderRadiusWhenStacked: 'last',
                dataLabels: { position: 'center' },
            },
        },
        colors: ['#4361EE', isDark ? '#1B2E4B' : '#D5DCE8'],
        dataLabels: {
            enabled: true,
            formatter: (value, opts) => {
                const dollars = Number(value);
                if (opts?.seriesIndex !== 0 || dollars < tallest * 0.3) {
                    return '';
                }
                return barLabel(dollars);
            },
            style: { fontSize: '10px', fontWeight: 700, colors: ['#ffffff'] },
            offsetY: -6,
            background: { enabled: false },
            dropShadow: { enabled: false },
        },
        stroke: { show: false, width: 0 },
        xaxis: {
            categories: days.map((day) => day.label),
            axisBorder: { show: false },
            axisTicks: { show: false },
            labels: { style: { colors: labelColor, fontSize: '11px', fontWeight: 600, fontFamily: 'Nunito, sans-serif' } },
        },
        yaxis: { show: false, min: 0, labels: { show: false }, axisBorder: { show: false }, axisTicks: { show: false } },
        grid: { show: false, padding: { left: 0, right: 0, top: -8, bottom: 0 }, xaxis: { lines: { show: false } }, yaxis: { lines: { show: false } } },
        legend: {
            show: true,
            position: 'bottom',
            horizontalAlign: 'center',
            fontSize: '12px',
            fontWeight: 600,
            labels: { colors: '#506690' },
            markers: { size: 8, shape: 'circle', offsetX: -2 },
            itemMargin: { horizontal: 10, vertical: 0 },
        },
        tooltip: {
            y: { formatter: (value) => formatCents(Math.round(Number(value) * 100)) },
        },
        states: { hover: { filter: { type: 'none' } }, active: { filter: { type: 'none' } } },
    };
}

function WeeklyProfitChart({ days }: { days: FleetWeeklyProfitDay[] }) {
    const [ready, setReady] = useState(false);
    const isDark = useSelector((state: IRootState) => state.themeConfig.theme === 'dark' || state.themeConfig.isDarkMode);
    useEffect(() => {
        setReady(true);
    }, []);

    const series = [
        { name: 'Revenue', data: days.map((day) => day.revenueCents / 100) },
        { name: 'Fuel & Cost', data: days.map((day) => day.fuelAndCostCents / 100) },
    ];

    return <FleetChartSlot ready={ready} height={210} type="bar" series={series} options={weeklyOptions(days, isDark)} chartKey={`weekly-${isDark ? 'dark' : 'light'}`} />;
}

export default function FleetProfitability({ metrics, showDocuments = true }: { metrics: FleetOverviewMetrics; showDocuments?: boolean }) {
    return (
        <div className="panel flex h-full flex-col !rounded-2xl !p-0">
            <div className="flex items-center justify-between gap-3 px-5 pb-3 pt-5">
                <div className="flex items-center gap-2">
                    <IconBarChart className="h-5 w-5 text-primary" />
                    <h5 className="text-base font-semibold text-black dark:text-white-light">Profitability</h5>
                </div>
                <div className="flex items-center gap-1.5">
                    <FleetSoftLink href="/settlements">Details</FleetSoftLink>
                    <FleetDotsMenu items={['This month', 'Last month', 'YTD']} />
                </div>
            </div>

            <div className="mx-5 rounded-xl bg-[#F4F5FF] p-4 dark:bg-[#1B2338]">
                <div className="text-[28px] font-bold leading-none tracking-tight text-black tabular-nums dark:text-white-light">{dollarFigure(metrics.profitability.netProfitCents)}</div>
                <div className="mt-3 flex items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-[#888ea8]">BCO Net Profit</p>
                    <FleetPeriodButton label="This month" />
                </div>
            </div>

            <div className="px-5 pb-2 pt-5">
                <div className="mb-1 flex items-center justify-between">
                    <span className="text-sm font-semibold text-black dark:text-white-light">Weekly Profit</span>
                    <FleetPeriodButton label="This week" />
                </div>
                <WeeklyProfitChart days={metrics.profitability.weeklyDays} />
            </div>

            <div className="grid grid-cols-3 gap-2.5 px-5 py-4">
                <StatBlock label="Total Gross" value={statFigure(metrics.profitability.totalGrossCents)} tone="text-[#4361EE]" />
                <StatBlock label="Fuel & Costs" value={statFigure(metrics.profitability.fuelAndCostCents)} tone="text-[#E2A03F]" />
                <StatBlock label="Net Profit" value={statFigure(metrics.profitability.netProfitCents)} tone="text-[#00AB55]" />
            </div>

            {showDocuments ? (
                <div className="mt-auto hidden border-t border-[#EEF1F6] px-5 py-4 dark:border-[#1b2e4b] lg:block">
                    <h6 className="mb-3 text-sm font-semibold text-black dark:text-white-light">Recent Documents</h6>
                    <FleetRecentDocuments items={metrics.recentDocuments} compact />
                </div>
            ) : null}
        </div>
    );
}

function StatBlock({ label, value, tone }: { label: string; value: string; tone: string }) {
    return (
        <div className="rounded-xl bg-[#F7F8FC] px-1.5 py-3 text-center dark:bg-[#1B2338]">
            <div className={`text-sm font-bold tabular-nums sm:text-base ${tone}`}>{value}</div>
            <div className="mt-1 whitespace-nowrap text-[10px] font-semibold text-[#888ea8] sm:text-[11px]">{label}</div>
        </div>
    );
}
