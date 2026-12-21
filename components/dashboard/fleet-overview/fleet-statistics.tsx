'use client';

import { formatCompactMoney, type FleetOverviewMetrics } from '@/lib/fleet-overview/metrics';
import { formatRpm } from '@/lib/ratecon-parser';
import type { ApexOptions } from 'apexcharts';
import { useEffect, useState } from 'react';
import { FleetChartSlot, FleetDotsMenu } from './fleet-shared';

function sparklineOptions(color: string): ApexOptions {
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
        stroke: { curve: 'smooth', width: 2 },
        colors: [color],
        grid: { padding: { top: 5, bottom: 5, left: 5, right: 5 } },
        tooltip: {
            x: { show: false },
            y: { title: { formatter: () => '' } },
        },
    };
}

function seriesOrFlat(values: number[]): number[] {
    if (values.length >= 2) {
        return values;
    }
    if (values.length === 1) {
        return [values[0], values[0]];
    }
    return [0, 0];
}

export default function FleetStatistics({ metrics }: { metrics: FleetOverviewMetrics }) {
    const [ready, setReady] = useState(false);

    useEffect(() => {
        setReady(true);
    }, []);

    const rpmSeries = [{ data: seriesOrFlat(metrics.pulse.rpmSparkline) }];
    const fuelSeries = [{ data: seriesOrFlat(metrics.pulse.fuelSparkline) }];
    const rpmLabel = metrics.pulse.avgRpm == null ? '—' : formatRpm(metrics.pulse.avgRpm);
    const fuelLabel = formatCompactMoney(metrics.pulse.fuelCostCents);

    return (
        <div className="panel flex h-full min-h-[240px] flex-col border border-[#e0e6ed] shadow-[0_2px_6px_rgba(0,0,0,0.04)] dark:border-[#1b2e4b]">
            <div className="mb-5 flex items-center justify-between dark:text-white-light">
                <h5 className="text-lg font-semibold">Statistics</h5>
                <FleetDotsMenu items={['This week', 'Last week', 'This month', 'Last month']} />
            </div>
            <div className="grid flex-1 content-start grid-cols-2 gap-4 text-sm font-bold text-[#515365]">
                <div>
                    <div>Rate Per Mile</div>
                    <div className="text-xs font-semibold text-[#888ea8]">Avg RPM</div>
                    <div className="text-lg text-[#f8538d]">{rpmLabel}</div>
                    <div className="overflow-hidden">
                        <FleetChartSlot ready={ready} type="line" height={58} series={rpmSeries} options={sparklineOptions('#009688')} chartKey={`rpm-${rpmSeries[0].data.join('-')}`} />
                    </div>
                </div>
                <div>
                    <div>Fuel Cost</div>
                    <div className="text-lg text-[#f8538d]">{fuelLabel}</div>
                    <div className="overflow-hidden">
                        <FleetChartSlot ready={ready} type="line" height={58} series={fuelSeries} options={sparklineOptions('#e2a03f')} chartKey={`fuel-${fuelSeries[0].data.join('-')}`} />
                    </div>
                </div>
            </div>
        </div>
    );
}
