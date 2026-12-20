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
import { useEffect, useMemo, useState } from 'react';
import { FleetChartSlot, FleetDeltaBadge, FleetIconTile, FleetPeriodButton } from './fleet-shared';

function donutOptions(percent: number, color: string): ApexOptions {
    return {
        chart: { type: 'donut', sparkline: { enabled: true } },
        colors: [color, '#ebedf2'],
        stroke: { width: 0 },
        plotOptions: {
            pie: {
                donut: {
                    size: '72%',
                },
            },
        },
        dataLabels: { enabled: false },
        tooltip: { enabled: false },
        states: { hover: { filter: { type: 'none' } }, active: { filter: { type: 'none' } } },
    };
}

function barSparkOptions(color: string): ApexOptions {
    return {
        chart: { type: 'bar', sparkline: { enabled: true }, toolbar: { show: false } },
        colors: [color],
        plotOptions: { bar: { columnWidth: '45%', borderRadius: 2 } },
        dataLabels: { enabled: false },
        tooltip: { enabled: false },
        grid: { padding: { left: 0, right: 0, top: -10, bottom: -10 } },
    };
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

    const barSeries = useMemo(() => [{ data: loadsSparkSource }], [loadsSparkSource]);

    return (
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
            <div className="panel flex items-center justify-between gap-3 !p-5">
                <div className="min-w-0">
                    <div className="mb-3 flex items-center gap-3">
                        <FleetIconTile tone="primary">
                            <IconWheel className="h-5 w-5" />
                        </FleetIconTile>
                        <div className="min-w-0">
                            <div className="flex items-center gap-2">
                                <h5 className="text-sm font-semibold text-black dark:text-white-light">Trucks in Route</h5>
                                <FleetPeriodButton label="This week" />
                            </div>
                        </div>
                    </div>
                    <div className="flex flex-wrap items-end gap-2">
                        <div className="text-3xl font-bold tabular-nums text-primary">
                            {metrics.trucksInRoute.active}
                            <span className="text-xl text-white-dark">
                                {' '}
                                / {metrics.trucksInRoute.fleetSize > 0 ? metrics.trucksInRoute.fleetSize : '—'}
                            </span>
                        </div>
                        {trucksDelta ? <FleetDeltaBadge label={trucksDelta} tone="primary" /> : null}
                    </div>
                </div>
                <div className="w-24 shrink-0">
                    <FleetChartSlot
                        ready={ready}
                        height={72}
                        type="donut"
                        chartKey={`trucks-${trucksPercent}`}
                        series={[Math.max(trucksPercent, metrics.trucksInRoute.active > 0 ? 8 : 0), Math.max(0, 100 - trucksPercent)]}
                        options={donutOptions(trucksPercent, '#4361ee')}
                    />
                </div>
            </div>

            <div className="panel flex items-center justify-between gap-3 !p-5">
                <div className="min-w-0">
                    <div className="mb-3 flex items-center gap-3">
                        <FleetIconTile tone="primary">
                            <IconBox className="h-5 w-5" />
                        </FleetIconTile>
                        <div className="min-w-0">
                            <div className="flex items-center gap-2">
                                <h5 className="text-sm font-semibold text-black dark:text-white-light">Total Loads</h5>
                                <FleetPeriodButton label="30 days" />
                            </div>
                        </div>
                    </div>
                    <div className="flex flex-wrap items-end gap-2">
                        <div className="text-3xl font-bold tabular-nums text-[#0e1726] dark:text-white-light">{metrics.totalLoads.count}</div>
                        {loadsDelta ? <FleetDeltaBadge label={loadsDelta} tone="success" /> : null}
                    </div>
                </div>
                <div className="w-28 shrink-0">
                    <FleetChartSlot ready={ready} height={58} type="bar" chartKey={`loads-${barSeries[0].data.join('-')}`} series={barSeries} options={barSparkOptions('#4361ee')} />
                </div>
            </div>

            <div className="panel flex items-center justify-between gap-3 !p-5 sm:col-span-2 lg:col-span-1">
                <div className="min-w-0">
                    <div className="mb-3 flex items-center gap-3">
                        <FleetIconTile tone="success">
                            <IconSquareCheck className="h-5 w-5" />
                        </FleetIconTile>
                        <div className="min-w-0">
                            <div className="flex items-center gap-2">
                                <h5 className="text-sm font-semibold text-black dark:text-white-light">Delivered Loads</h5>
                                <FleetPeriodButton label="This year" />
                            </div>
                        </div>
                    </div>
                    <div className="flex flex-wrap items-end gap-2">
                        <div className="text-3xl font-bold tabular-nums text-[#0e1726] dark:text-white-light">{metrics.deliveredLoads.count}</div>
                        {deliveredDelta ? <FleetDeltaBadge label={deliveredDelta} tone="success" /> : null}
                    </div>
                </div>
                <div className="w-24 shrink-0">
                    <FleetChartSlot
                        ready={ready}
                        height={72}
                        type="donut"
                        chartKey={`delivered-${deliveredPercent}`}
                        series={[Math.max(deliveredPercent, metrics.deliveredLoads.count > 0 ? 12 : 0), Math.max(0, 100 - deliveredPercent)]}
                        options={donutOptions(deliveredPercent, '#4361ee')}
                    />
                </div>
            </div>
        </div>
    );
}