'use client';

import IconBarChart from '@/components/icon/icon-bar-chart';
import Link from 'next/link';
import { formatCents } from '@/lib/ratecon-parser';
import { formatCompactMoney, type FleetOverviewMetrics } from '@/lib/fleet-overview/metrics';
import type { ApexOptions } from 'apexcharts';
import { useEffect, useMemo, useState } from 'react';
import FleetRecentDocuments from './fleet-recent-documents';
import { FleetChartSlot, FleetDotsMenu, FleetPeriodButton } from './fleet-shared';

export default function FleetProfitability({ metrics, showDocuments = true }: { metrics: FleetOverviewMetrics; showDocuments?: boolean }) {
    const [ready, setReady] = useState(false);

    useEffect(() => {
        setReady(true);
    }, []);

    const barSeries = useMemo(
        () => [
            { name: 'Revenue', data: metrics.profitability.weeklyDays.map((day) => Math.round(day.revenueCents / 100)) },
            { name: 'Fuel & Cost', data: metrics.profitability.weeklyDays.map((day) => Math.round(day.fuelAndCostCents / 100)) },
        ],
        [metrics.profitability.weeklyDays],
    );

    const categories = metrics.profitability.weeklyDays.map((day) => day.label);

    const options: ApexOptions = useMemo(
        () => ({
            chart: { type: 'bar', fontFamily: 'Nunito, sans-serif', toolbar: { show: false }, height: 260 },
            plotOptions: {
                bar: {
                    horizontal: false,
                    columnWidth: '42%',
                    borderRadius: 6,
                },
            },
            colors: ['#4361ee', '#ebedf2'],
            dataLabels: {
                enabled: true,
                offsetY: -16,
                style: { fontSize: '10px', fontWeight: 700, colors: ['#4361ee'] },
                formatter: (value) => {
                    const dollars = typeof value === 'number' ? value : Number(value);
                    if (!Number.isFinite(dollars) || dollars <= 0) {
                        return '';
                    }
                    return dollars >= 1000 ? `$${(dollars / 1000).toFixed(1)}K` : `$${Math.round(dollars)}`;
                },
            },
            legend: {
                position: 'bottom',
                horizontalAlign: 'center',
                markers: { size: 6 },
                fontSize: '12px',
            },
            grid: { borderColor: '#e0e6ed', padding: { top: 12, left: 8, right: 8 } },
            xaxis: { categories, axisBorder: { show: true, color: '#e0e6ed' } },
            yaxis: { labels: { formatter: (value) => `$${value}` } },
            tooltip: { y: { formatter: (value) => `$${value}` } },
        }),
        [categories],
    );

    return (
        <div className="panel flex h-full flex-col !p-0">
            <div className="border-b border-white-light px-5 py-4 dark:border-[#1b2e4b]">
                <div className="mb-4 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                        <IconBarChart className="h-5 w-5 text-primary" />
                        <h5 className="text-lg font-semibold text-black dark:text-white-light">Profitability</h5>
                    </div>
                    <div className="flex items-center gap-2">
                        <Link href="/settlements" className="btn btn-outline-primary btn-sm">
                            Details
                        </Link>
                        <FleetDotsMenu items={['This month', 'Last month', 'YTD']} />
                    </div>
                </div>
                <div className="flex flex-wrap items-end justify-between gap-3">
                    <div>
                        <div className="text-3xl font-bold tabular-nums text-black dark:text-white-light">{formatCents(metrics.profitability.netProfitCents)}</div>
                        <p className="text-sm font-semibold text-white-dark">BCO Net Profit</p>
                    </div>
                    <FleetPeriodButton label="This month" />
                </div>
            </div>

            <div className="px-3 pb-2 pt-4">
                <div className="mb-2 flex items-center justify-between px-2">
                    <span className="text-sm font-semibold text-black dark:text-white-light">Profit</span>
                    <FleetPeriodButton label="This week" />
                </div>
                <FleetChartSlot ready={ready} height={260} type="bar" chartKey={categories.join('-')} series={barSeries} options={options} emptyLabel="No settled revenue this week" />
            </div>

            <div className="grid grid-cols-3 gap-2 border-t border-white-light px-4 py-4 dark:border-[#1b2e4b]">
                <StatBlock label="Total Gross" value={formatCompactMoney(metrics.profitability.totalGrossCents)} tone="text-primary" />
                <StatBlock label="Fuel & Costs" value={formatCompactMoney(metrics.profitability.fuelAndCostCents)} tone="text-warning" />
                <StatBlock label="Net Profit" value={formatCompactMoney(metrics.profitability.netProfitCents)} tone="text-success" />
            </div>

            {showDocuments ? (
                <div className="border-t border-white-light px-4 py-4 dark:border-[#1b2e4b]">
                    <h6 className="mb-3 text-sm font-semibold text-black dark:text-white-light">Recent Documents</h6>
                    <FleetRecentDocuments items={metrics.recentDocuments} compact />
                </div>
            ) : null}
        </div>
    );
}

function StatBlock({ label, value, tone }: { label: string; value: string; tone: string }) {
    return (
        <div className="rounded-md bg-white-light/40 px-2 py-3 text-center dark:bg-dark/30">
            <div className={`text-lg font-bold tabular-nums ${tone}`}>{value}</div>
            <div className="text-[11px] font-semibold text-white-dark">{label}</div>
        </div>
    );
}