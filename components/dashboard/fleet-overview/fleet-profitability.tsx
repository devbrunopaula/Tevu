'use client';

import IconBarChart from '@/components/icon/icon-bar-chart';
import { formatCents } from '@/lib/ratecon-parser';
import { formatCompactMoney, type FleetOverviewMetrics, type FleetWeeklyProfitDay } from '@/lib/fleet-overview/metrics';
import FleetRecentDocuments from './fleet-recent-documents';
import { FleetDotsMenu, FleetPeriodButton, FleetSoftLink } from './fleet-shared';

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

function WeeklyProfitBars({ days }: { days: FleetWeeklyProfitDay[] }) {
    const max = Math.max(...days.map((day) => day.revenueCents), 0);
    return (
        <div>
            <div className="flex h-44 items-end justify-between gap-1.5 sm:gap-2">
                {days.map((day) => {
                    const ratio = max > 0 && day.revenueCents > 0 ? day.revenueCents / max : 0;
                    const height = ratio === 0 ? 0 : Math.max(ratio * 92, 22);
                    const label = day.revenueCents > 0 ? formatCompactMoney(day.revenueCents) : '';
                    return (
                        <div key={day.key} className="flex h-full min-w-0 flex-1 flex-col items-center">
                            <div className="flex w-full max-w-[34px] flex-1 items-end justify-center">
                                <div className="relative flex h-full w-7 items-end overflow-hidden rounded-full bg-[#EEF1F7] dark:bg-[#1B2338] sm:w-8">
                                    <div className="flex w-full items-center justify-center rounded-full bg-[#4361EE]" style={{ height: `${height}%` }}>
                                        {label && height >= 28 ? <span className="px-0.5 text-[9px] font-bold leading-none text-white">{label}</span> : null}
                                    </div>
                                </div>
                            </div>
                            <span className="mt-2 text-[11px] font-semibold text-[#888ea8]">{day.label}</span>
                        </div>
                    );
                })}
            </div>
            <div className="mt-3 flex items-center justify-center gap-5 text-xs font-semibold text-[#506690]">
                <span className="inline-flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-[#4361EE]" />
                    Revenue
                </span>
                <span className="inline-flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-[#D5DCE8]" />
                    Fuel &amp; Cost
                </span>
            </div>
        </div>
    );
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

            <div className="mx-5 rounded-xl bg-[#F4F6FF] p-4 dark:bg-[#1B2338]">
                <div className="text-[28px] font-bold leading-none tracking-tight text-black tabular-nums dark:text-white-light">{dollarFigure(metrics.profitability.netProfitCents)}</div>
                <div className="mt-3 flex items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-[#888ea8]">BCO Net Profit</p>
                    <FleetPeriodButton label="This month" />
                </div>
            </div>

            <div className="px-5 pb-2 pt-5">
                <div className="mb-3 flex items-center justify-between">
                    <span className="text-sm font-semibold text-black dark:text-white-light">Weekly Profit</span>
                    <FleetPeriodButton label="This week" />
                </div>
                <WeeklyProfitBars days={metrics.profitability.weeklyDays} />
            </div>

            <div className="grid grid-cols-3 gap-2.5 px-5 py-4">
                <StatBlock label="Total Gross" value={statFigure(metrics.profitability.totalGrossCents)} tone="text-[#4361EE]" />
                <StatBlock label="Fuel & Costs" value={statFigure(metrics.profitability.fuelAndCostCents)} tone="text-[#E2A03F]" />
                <StatBlock label="Net Profit" value={statFigure(metrics.profitability.netProfitCents)} tone="text-[#00AB55]" />
            </div>

            {showDocuments ? (
                <div className="mt-auto hidden border-t border-[#EEF1F6] px-5 py-4 dark:border-[#1b2e4b] xl:block">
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
