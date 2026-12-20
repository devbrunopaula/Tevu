'use client';

import IconBox from '@/components/icon/icon-box';
import IconSquareCheck from '@/components/icon/icon-square-check';
import IconWheel from '@/components/icon/icon-wheel';
import {
    deliveredRadialPercent,
    formatDeltaBadge,
    trucksRadialPercent,
    type FleetOverviewMetrics,
} from '@/lib/fleet-overview/metrics';
import type { ApexOptions } from 'apexcharts';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { FleetChartSlot, FleetDeltaBadge, FleetPeriodButton } from './fleet-shared';

const fleetCardClass =
    'panel relative overflow-hidden border border-[#e0e6ed] !p-3 shadow-[0_2px_6px_rgba(0,0,0,0.04)] dark:border-[#1b2e4b] lg:!p-4';

function donutOptions(): ApexOptions {
    return {
        chart: { type: 'donut', sparkline: { enabled: true } },
        colors: ['#4361ee', '#ebedf2'],
        stroke: { width: 0 },
        plotOptions: {
            pie: {
                donut: {
                    size: '68%',
                },
            },
        },
        dataLabels: { enabled: false },
        tooltip: { enabled: false },
        states: { hover: { filter: { type: 'none' } }, active: { filter: { type: 'none' } } },
    };
}

function MetricIconTile({ children, className }: { children: ReactNode; className: string }) {
    return <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${className}`}>{children}</div>;
}

function MiniColumns({ values }: { values: number[] }) {
    const source = values.length > 0 ? values : [0, 0, 0, 0];
    const bars = source.length >= 4 ? source.slice(-4) : [...Array.from({ length: 4 - source.length }, () => 0), ...source];
    const max = Math.max(...bars, 1);
    return (
        <div className="flex h-[50px] w-[60px] items-end gap-1.5" aria-hidden>
            {bars.map((value, index) => {
                const height = Math.max(8, Math.round((value / max) * 46));
                const active = index === bars.length - 1;
                return <span key={index} className={`w-2.5 rounded-[3px] ${active ? 'bg-primary' : 'bg-[#bfc9f9]'}`} style={{ height }} />;
            })}
        </div>
    );
}

function RadialRing({ ready, percent, chartKey }: { ready: boolean; percent: number; chartKey: string }) {
    const safe = Math.max(0, Math.min(100, percent));
    return (
        <div className="h-[58px] w-[58px] shrink-0">
            <FleetChartSlot
                ready={ready}
                height={58}
                type="donut"
                chartKey={chartKey}
                series={[Math.max(safe, 0), Math.max(0, 100 - safe)]}
                options={donutOptions()}
            />
        </div>
    );
}

export default function FleetKpiRow({ metrics, loadsSparkSource }: { metrics: FleetOverviewMetrics; loadsSparkSource: number[] }) {
    const [ready, setReady] = useState(false);

    useEffect(() => {
        setReady(true);
    }, []);

    const trucksPercent = trucksRadialPercent(metrics.trucksInRoute.active, metrics.trucksInRoute.fleetSize);
    const deliveredPercent = deliveredRadialPercent(metrics.deliveredLoads.count, Math.max(metrics.totalLoads.count, metrics.deliveredLoads.count, 1));
    const trucksDelta = formatDeltaBadge(metrics.trucksInRoute.comparison);
    const loadsDelta = formatDeltaBadge(metrics.totalLoads.comparison);
    const deliveredDelta = formatDeltaBadge(metrics.deliveredLoads.comparison);
    const spark = useMemo(() => loadsSparkSource, [loadsSparkSource]);

    return (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-3">
            <article className={`${fleetCardClass} flex h-[118px] flex-col lg:h-[130px]`}>
                <div className="flex items-start gap-1.5 lg:gap-2">
                    <MetricIconTile className="bg-primary/10 text-primary">
                        <IconWheel className="h-4 w-4" />
                    </MetricIconTile>
                    <div className="min-w-0">
                        <h5 className="whitespace-nowrap text-[13px] font-semibold text-black dark:text-white-light lg:text-sm">Trucks in Route</h5>
                        <FleetPeriodButton label="This week" />
                    </div>
                </div>
                <div className="mt-auto flex items-end justify-between gap-2">
                    <div className="flex items-end gap-2">
                        <div className="text-[30px] font-bold leading-none tabular-nums text-primary">
                            {metrics.trucksInRoute.active}
                            <span className="text-[#c3cbe0]"> / {metrics.trucksInRoute.fleetSize > 0 ? metrics.trucksInRoute.fleetSize : '—'}</span>
                        </div>
                        {trucksDelta ? <FleetDeltaBadge label={trucksDelta} tone="primary" /> : null}
                    </div>
                    <RadialRing ready={ready} percent={trucksPercent} chartKey={`trucks-${trucksPercent}`} />
                </div>
            </article>

            <article className={`${fleetCardClass} flex h-[118px] flex-col lg:h-[130px]`}>
                <div className="flex items-start gap-1.5 lg:gap-2">
                    <MetricIconTile className="bg-info/10 text-info">
                        <IconBox className="h-4 w-4" />
                    </MetricIconTile>
                    <div className="min-w-0">
                        <h5 className="whitespace-nowrap text-[13px] font-semibold text-black dark:text-white-light lg:text-sm">Total Loads</h5>
                        <FleetPeriodButton label="30 days" />
                    </div>
                </div>
                <div className="mt-auto flex items-end justify-between gap-2">
                    <div className="flex items-end gap-2">
                        <div className="text-[30px] font-bold leading-none tabular-nums text-primary">{metrics.totalLoads.count}</div>
                        {loadsDelta ? <FleetDeltaBadge label={loadsDelta} tone="success" /> : null}
                    </div>
                    <MiniColumns values={spark} />
                </div>
            </article>

            <article className={`${fleetCardClass} col-span-2 flex h-[84px] flex-row items-center gap-2 lg:col-span-1 lg:h-[130px] lg:flex-col lg:items-stretch lg:gap-3`}>
                <div className="flex shrink-0 items-start gap-1.5 lg:gap-2">
                    <MetricIconTile className="bg-success/10 text-success">
                        <IconSquareCheck className="h-4 w-4" />
                    </MetricIconTile>
                    <div>
                        <h5 className="whitespace-nowrap text-[13px] font-semibold text-black dark:text-white-light lg:text-sm">Delivered Loads</h5>
                        <FleetPeriodButton label="This year" />
                    </div>
                </div>
                <div className="ml-auto flex items-center gap-3 lg:ml-0 lg:mt-auto lg:w-full lg:items-end lg:justify-between">
                    <div className="flex items-end gap-2">
                        <div className="text-[30px] font-bold leading-none tabular-nums text-primary">{metrics.deliveredLoads.count}</div>
                        {deliveredDelta ? <FleetDeltaBadge label={deliveredDelta} tone="success" /> : null}
                    </div>
                    <RadialRing ready={ready} percent={deliveredPercent} chartKey={`delivered-${deliveredPercent}`} />
                </div>
            </article>
        </div>
    );
}
