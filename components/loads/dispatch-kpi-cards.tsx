'use client';

import Dropdown from '@/components/dropdown';
import { TevuLoader } from '@/components/elements/tevu-loader';
import IconHorizontalDots from '@/components/icon/icon-horizontal-dots';
import IconInfoTriangle from '@/components/icon/icon-info-triangle';
import IconTrendingUp from '@/components/icon/icon-trending-up';
import {
    compareAvgRpmPeriod,
    compareBcoGrossPeriod,
    dispatchKpis,
    DISPATCH_PERIOD_LABELS,
    KPI_PERIODS,
    loadStatusCounts,
    LOAD_STATUSES,
    LOAD_STATUS_LABELS,
    loadStatusTextClass,
    loadsInPeriod,
    loadsInPriorKpiPeriod,
    kpiPeriodFromTable,
    priorKpiPeriodLabel,
    rpmSparklineSeries,
    rpmTone,
    type DispatchLoad,
    type DispatchPeriod,
    type KpiPeriod,
    type LoadStatus,
} from '@/lib/loads/dispatch';
import type { WeekDefinition } from '@/lib/account/week-definition';
import { formatCents, formatRpm } from '@/lib/ratecon-parser';
import type { ApexOptions } from 'apexcharts';
import dynamic from 'next/dynamic';
import { useEffect, useMemo, useState, type ReactNode } from 'react';

const ReactApexChart = dynamic(() => import('react-apexcharts'), { ssr: false });

const STATUS_BAR_CLASS: Record<LoadStatus, string> = {
    booked: 'bg-gradient-to-r from-[#4361ee] to-[#805dca]',
    picked_up: 'bg-gradient-to-r from-[#2196f3] to-[#3b82f6]',
    in_route: 'bg-gradient-to-r from-[#fe5f75] to-[#fc9842]',
    delivered: 'bg-gradient-to-r from-[#00ab55] to-[#1abc9c]',
    settled: 'bg-gradient-to-r from-[#805dca] to-[#4361ee]',
};

const CURRENT_RPM_SPARKLINE_COLOR = '#009688';
const PRIOR_RPM_SPARKLINE_COLOR = '#e2a03f';

function rpmSparklineChartOptions(color: string): ApexOptions {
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
                color,
                opacity: 0.4,
            },
        },
        stroke: {
            curve: 'smooth',
            width: 2,
        },
        colors: [color],
        grid: {
            padding: { top: 5, bottom: 5, left: 5, right: 5 },
        },
        tooltip: {
            x: { show: false },
            y: {
                title: {
                    formatter: () => '',
                },
                formatter: (value) => {
                    if (typeof value !== 'number' || !Number.isFinite(value)) {
                        return '—';
                    }
                    return `$${value.toFixed(2)}/mi`;
                },
            },
        },
    };
}

function KpiPeriodMenu({ value, onChange }: { value: KpiPeriod; onChange: (period: KpiPeriod) => void }) {
    return (
        <div className="dropdown">
            <Dropdown
                offset={[0, 5]}
                placement="bottom-end"
                btnClassName="hover:text-primary"
                button={<IconHorizontalDots className="h-5 w-5 text-black/70 hover:!text-primary dark:text-white/70" />}
            >
                <ul>
                    {KPI_PERIODS.map((item) => (
                        <li key={item}>
                            <button
                                type="button"
                                className={value === item ? 'text-primary' : ''}
                                onClick={() => onChange(item)}
                            >
                                {DISPATCH_PERIOD_LABELS[item]}
                            </button>
                        </li>
                    ))}
                </ul>
            </Dropdown>
        </div>
    );
}

function formatChangePercent(value: number | null): string {
    if (value == null) {
        return '—';
    }
    const rounded = Math.round(value * 10) / 10;
    const prefix = rounded > 0 ? '+' : '';
    return `${prefix}${rounded}%`;
}

function comparisonCaption(period: KpiPeriod): string {
    switch (period) {
        case 'week':
            return 'vs last week';
        case 'last_week':
            return 'vs prior week';
        case 'month':
            return 'vs last month';
        case 'last_month':
            return 'vs prior month';
        default: {
            const exhaustive: never = period;
            return exhaustive;
        }
    }
}

function TrendIcon({ trend }: { trend: 'up' | 'down' | 'flat' | 'new' }) {
    if (trend === 'flat' || trend === 'new') {
        return null;
    }
    const up = trend === 'up';
    return (
        <IconTrendingUp className={`inline h-5 w-5 ${up ? 'text-success' : 'text-danger rotate-180'}`} aria-hidden />
    );
}

function StatusRow({ status, count, total }: { status: LoadStatus; count: number; total: number }) {
    const percent = total > 0 ? `${Math.round((count / total) * 100)}%` : '0%';
    const width = total > 0 ? `${Math.max((count / total) * 100, count > 0 ? 8 : 0)}%` : '0%';
    return (
        <div>
            <div className="mb-0.5 flex items-center justify-between text-[11px] leading-tight">
                <span className={`font-semibold ${loadStatusTextClass(status)}`}>{LOAD_STATUS_LABELS[status]}</span>
                <span className="tabular-nums text-white-dark">
                    {count}
                    <span className="ltr:ml-1 rtl:mr-1">{percent}</span>
                </span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-dark-light dark:bg-dark-light/10">
                <div className={`h-full rounded-full ${STATUS_BAR_CLASS[status]}`} style={{ width }} />
            </div>
        </div>
    );
}

function RpmSparkline({
    ready,
    color,
    data,
    chartKey,
}: {
    ready: boolean;
    color: string;
    data: number[];
    chartKey: string;
}) {
    if (!ready) {
        return (
            <div
                className="grid place-content-center bg-white-light/30 dark:bg-dark dark:bg-opacity-[0.08]"
                style={{ minHeight: 58 }}
            >
                <TevuLoader size="sm" centered={false} label="Loading chart" />
            </div>
        );
    }
    if (data.length === 0) {
        return (
            <div className="flex h-[58px] items-center justify-center text-xs font-normal text-white-dark" role="status">
                No loads
            </div>
        );
    }
    return (
        <ReactApexChart
            key={chartKey}
            type="line"
            height={58}
            width="100%"
            series={[{ data }]}
            options={rpmSparklineChartOptions(color)}
        />
    );
}

function SingleStatCard({
    title,
    period,
    onPeriodChange,
    showPeriodMenu = true,
    value,
    valueClassName = 'dark:text-white-light',
    caption,
    icon,
    iconTone,
    trailing,
}: {
    title: string;
    period?: KpiPeriod;
    onPeriodChange?: (period: KpiPeriod) => void;
    showPeriodMenu?: boolean;
    value: string;
    valueClassName?: string;
    caption: ReactNode;
    icon: ReactNode;
    iconTone: string;
    trailing?: ReactNode;
}) {
    return (
        <div className="panel flex h-full flex-col justify-between !p-4">
            <div className="mb-2 flex items-center justify-between dark:text-white-light">
                <h5 className="text-sm font-semibold">{title}</h5>
                {showPeriodMenu && period != null && onPeriodChange ? <KpiPeriodMenu value={period} onChange={onPeriodChange} /> : null}
            </div>
            <div className="flex items-center justify-between gap-3">
                <div className="flex min-w-0 items-center">
                    <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${iconTone}`}>{icon}</div>
                    <div className="min-w-0 font-semibold ltr:ml-3 rtl:mr-3">
                        <p className={`truncate text-2xl tabular-nums ${valueClassName}`}>{value}</p>
                        <h5 className="text-xs text-[#506690]">{caption}</h5>
                    </div>
                </div>
                {trailing}
            </div>
        </div>
    );
}

export default function DispatchKpiCards({
    loads,
    tablePeriod,
    weekDefinition,
    now,
}: {
    loads: DispatchLoad[];
    tablePeriod: DispatchPeriod;
    weekDefinition: WeekDefinition;
    now: Date;
}) {
    const defaultKpiPeriod = useMemo(() => kpiPeriodFromTable(tablePeriod), [tablePeriod]);
    const [bcoPeriod, setBcoPeriod] = useState<KpiPeriod>(defaultKpiPeriod);
    const [rpmPeriod, setRpmPeriod] = useState<KpiPeriod>(defaultKpiPeriod);
    const [chartsReady, setChartsReady] = useState(false);

    useEffect(() => {
        const next = kpiPeriodFromTable(tablePeriod);
        setBcoPeriod(next);
        setRpmPeriod(next);
    }, [tablePeriod]);

    useEffect(() => {
        setChartsReady(true);
    }, []);

    const periodLoads = useMemo(() => loadsInPeriod(loads, tablePeriod, now, weekDefinition), [loads, tablePeriod, now, weekDefinition]);
    const missingPods = useMemo(() => dispatchKpis(periodLoads).missingPods, [periodLoads]);

    const statusCounts = useMemo(() => loadStatusCounts(loads), [loads]);
    const totalLoads = loads.length;

    const bcoComparison = useMemo(() => compareBcoGrossPeriod(loads, bcoPeriod, now, weekDefinition), [loads, bcoPeriod, now, weekDefinition]);
    const bcoValue = useMemo(() => {
        const gross = dispatchKpis(loadsInPeriod(loads, bcoPeriod, now, weekDefinition)).bcoGrossCents;
        return gross != null ? formatCents(gross) : '—';
    }, [loads, bcoPeriod, now, weekDefinition]);

    const rpmComparison = useMemo(() => compareAvgRpmPeriod(loads, rpmPeriod, now, weekDefinition), [loads, rpmPeriod, now, weekDefinition]);
    const rpmValue = rpmComparison.currentRpm;
    const rpmToneClass = rpmTone(rpmValue) === 'meet' ? 'text-success' : rpmTone(rpmValue) === 'short' ? 'text-warning' : 'dark:text-white-light';

    const currentRpmLoads = useMemo(() => loadsInPeriod(loads, rpmPeriod, now, weekDefinition), [loads, rpmPeriod, now, weekDefinition]);
    const priorRpmLoads = useMemo(() => loadsInPriorKpiPeriod(loads, rpmPeriod, now, weekDefinition), [loads, rpmPeriod, now, weekDefinition]);
    const currentRpmSeries = useMemo(() => rpmSparklineSeries(currentRpmLoads), [currentRpmLoads]);
    const priorRpmSeries = useMemo(() => rpmSparklineSeries(priorRpmLoads), [priorRpmLoads]);
    const rpmChartKey = `${rpmPeriod}-${currentRpmSeries.join(',')}-${priorRpmSeries.join(',')}`;

    return (
        <div className="mb-4 grid auto-rows-fr grid-cols-1 items-stretch gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div className="panel flex h-full flex-col justify-between !p-4">
                <div className="mb-2 flex items-center justify-between dark:text-white-light">
                    <h5 className="text-sm font-semibold">Active Loads</h5>
                    <span className="text-xl font-bold tabular-nums text-[#515365] dark:text-white-light">{totalLoads}</span>
                </div>
                <div className="flex flex-col space-y-1.5">
                    {LOAD_STATUSES.map((status) => (
                        <StatusRow key={status} status={status} count={statusCounts[status]} total={totalLoads} />
                    ))}
                </div>
            </div>

            <div className="panel flex h-full flex-col justify-between !p-4">
                <div className="mb-2 flex items-center justify-between dark:text-white-light">
                    <h5 className="text-sm font-semibold">BCO Gross</h5>
                    <KpiPeriodMenu value={bcoPeriod} onChange={setBcoPeriod} />
                </div>
                <div className="my-2 text-2xl font-bold text-[#e95f2b]">
                    <span className="tabular-nums">{bcoValue}</span>
                    <span className="text-sm font-semibold text-black ltr:ml-1 rtl:mr-1 dark:text-white-light">{DISPATCH_PERIOD_LABELS[bcoPeriod].toLowerCase()} </span>
                    <TrendIcon trend={bcoComparison.trend} />
                </div>
                <div className="flex items-center justify-between gap-3">
                    <div className="h-2.5 min-w-0 flex-1 overflow-hidden rounded-full bg-dark-light dark:bg-dark-light/10">
                        <div
                            className={`h-full rounded-full bg-gradient-to-r from-[#4361ee] to-[#805dca]`}
                            style={{ width: `${bcoComparison.progressPercent}%` }}
                        />
                    </div>
                    <span className="shrink-0 text-xs font-semibold tabular-nums dark:text-white-light">
                        {formatChangePercent(bcoComparison.changePercent)}
                        <span className="block font-normal text-white-dark">{comparisonCaption(bcoPeriod)}</span>
                    </span>
                </div>
            </div>

            <div className="panel flex h-full flex-col justify-between !p-4">
                <div className="mb-2 flex items-center justify-between dark:text-white-light">
                    <h5 className="text-sm font-semibold">Avg Rate Per Mile</h5>
                    <KpiPeriodMenu value={rpmPeriod} onChange={setRpmPeriod} />
                </div>
                <div className="grid grid-cols-2 gap-4 text-sm font-bold text-[#515365] dark:text-white-light">
                    <div>
                        <div>
                            <div>{DISPATCH_PERIOD_LABELS[rpmPeriod]}</div>
                            <div className={`text-lg tabular-nums ${rpmToneClass}`}>{formatRpm(rpmValue)}</div>
                        </div>
                        <div className="overflow-hidden">
                            <RpmSparkline
                                ready={chartsReady}
                                color={CURRENT_RPM_SPARKLINE_COLOR}
                                data={currentRpmSeries}
                                chartKey={`rpm-current-${rpmChartKey}`}
                            />
                        </div>
                    </div>
                    <div>
                        <div>
                            <div>{priorKpiPeriodLabel(rpmPeriod)}</div>
                            <div className="text-lg tabular-nums">{formatRpm(rpmComparison.priorRpm)}</div>
                        </div>
                        <div className="overflow-hidden">
                            <RpmSparkline
                                ready={chartsReady}
                                color={PRIOR_RPM_SPARKLINE_COLOR}
                                data={priorRpmSeries}
                                chartKey={`rpm-prior-${rpmChartKey}`}
                            />
                        </div>
                    </div>
                </div>
            </div>

            <SingleStatCard
                title="Missing PODs"
                showPeriodMenu={false}
                value={String(missingPods)}
                valueClassName={missingPods > 0 ? 'text-warning' : 'dark:text-white-light'}
                caption={<span>For {DISPATCH_PERIOD_LABELS[tablePeriod].toLowerCase()}</span>}
                icon={<IconInfoTriangle className="h-5 w-5" />}
                iconTone={missingPods > 0 ? 'bg-warning/10 text-warning dark:bg-warning dark:text-white-light' : 'bg-dark-light/40 text-white-dark dark:bg-dark-light/10'}
            />
        </div>
    );
}