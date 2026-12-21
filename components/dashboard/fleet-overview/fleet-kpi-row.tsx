'use client';

import IconBox from '@/components/icon/icon-box';
import IconSquareCheck from '@/components/icon/icon-square-check';
import { deliveredRadialPercent, formatDeltaBadge, trucksRadialPercent, type FleetOverviewMetrics } from '@/lib/fleet-overview/metrics';
import type { ReactNode } from 'react';
import { FleetDeltaBadge, FleetIconTile, FleetPeriodButton, FleetTruckIcon } from './fleet-shared';

function fourBars(values: number[]): number[] {
    const source = values.length > 0 ? values : [0, 0, 0, 0];
    const size = Math.max(1, Math.ceil(source.length / 4));
    return [0, 1, 2, 3].map((index) => source.slice(index * size, index * size + size).reduce((sum, value) => sum + value, 0));
}

function RadialRing({ percent }: { percent: number }) {
    const size = 58;
    const stroke = 7;
    const radius = (size - stroke) / 2;
    const center = size / 2;
    const circumference = 2 * Math.PI * radius;
    const visual = percent <= 0 ? 0 : Math.min(percent, 100) >= 100 ? 92 : Math.max(percent, 8);
    const dash = (visual / 100) * circumference;
    return (
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="shrink-0" aria-hidden>
            <circle cx={center} cy={center} r={radius} fill="none" stroke="#E7ECF5" strokeWidth={stroke} className="dark:stroke-[#1B2338]" />
            {visual > 0 ? (
                <circle
                    cx={center}
                    cy={center}
                    r={radius}
                    fill="none"
                    stroke="#4361EE"
                    strokeWidth={stroke}
                    strokeLinecap="round"
                    strokeDasharray={`${dash} ${circumference - dash}`}
                    transform={`rotate(-90 ${center} ${center})`}
                />
            ) : null}
        </svg>
    );
}

function MiniBars({ values }: { values: number[] }) {
    const bars = fourBars(values);
    const max = Math.max(...bars, 0);
    return (
        <div className="flex h-11 items-end gap-1" aria-hidden>
            {bars.map((value, index) => {
                const height = max <= 0 ? 16 + index * 4 : Math.max(14, Math.round((value / max) * 44));
                return <span key={index} className="w-[7px] rounded-full" style={{ height, background: max <= 0 ? '#E6EAF2' : '#4361EE' }} />;
            })}
        </div>
    );
}

function KpiCard({
    icon,
    title,
    period,
    value,
    delta,
    deltaTone,
    chart,
    className = '',
}: {
    icon: ReactNode;
    title: string;
    period: string;
    value: ReactNode;
    delta: string | null;
    deltaTone: 'primary' | 'success';
    chart: ReactNode;
    className?: string;
}) {
    return (
        <div className={`panel relative flex h-full min-h-[118px] flex-col justify-between !rounded-2xl !p-3.5 lg:min-h-[132px] lg:!p-4 ${className}`}>
            <div className="flex items-start gap-2 lg:pr-16">
                {icon}
                <div>
                    <h5 className="whitespace-nowrap text-[13px] font-semibold leading-4 tracking-tight text-black dark:text-white-light">{title}</h5>
                    <div className="mt-0.5">
                        <FleetPeriodButton label={period} />
                    </div>
                </div>
            </div>
            <div className="mt-3 flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-1.5">
                    <div className="whitespace-nowrap text-xl font-bold leading-none tabular-nums text-[#4361EE] lg:text-2xl">{value}</div>
                    {delta ? <FleetDeltaBadge label={delta} tone={deltaTone} /> : null}
                </div>
                <div className="origin-right scale-[0.82] lg:hidden">{chart}</div>
            </div>
            <div className="absolute right-4 top-1/2 hidden -translate-y-1/2 lg:block">{chart}</div>
        </div>
    );
}

export default function FleetKpiRow({ metrics, loadsSparkSource }: { metrics: FleetOverviewMetrics; loadsSparkSource: number[] }) {
    const trucksPercent = trucksRadialPercent(metrics.trucksInRoute.active, metrics.trucksInRoute.fleetSize);
    const deliveredPercent = deliveredRadialPercent(metrics.deliveredLoads.count, Math.max(metrics.totalLoads.count, metrics.deliveredLoads.count, 1));
    const trucksDelta = formatDeltaBadge(metrics.trucksInRoute.comparison);
    const loadsDelta = formatDeltaBadge(metrics.totalLoads.comparison);
    const deliveredDelta = formatDeltaBadge(metrics.deliveredLoads.comparison);
    const fleetLabel = metrics.trucksInRoute.fleetSize > 0 ? metrics.trucksInRoute.fleetSize : '—';

    return (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-3 lg:gap-5">
            <KpiCard
                icon={
                    <FleetIconTile tone="primary">
                        <FleetTruckIcon className="h-5 w-5" />
                    </FleetIconTile>
                }
                title="Trucks in Route"
                period="This week"
                delta={trucksDelta}
                deltaTone="primary"
                chart={<RadialRing percent={trucksPercent} />}
                value={
                    <>
                        {metrics.trucksInRoute.active}
                        <span className="text-lg font-semibold text-[#4361EE]/45"> / {fleetLabel}</span>
                    </>
                }
            />
            <KpiCard
                icon={
                    <FleetIconTile tone="primary">
                        <IconBox className="h-5 w-5" />
                    </FleetIconTile>
                }
                title="Total Loads"
                period="30 days"
                delta={loadsDelta}
                deltaTone="success"
                chart={<MiniBars values={loadsSparkSource} />}
                value={metrics.totalLoads.count}
            />
            <KpiCard
                className="col-span-2 lg:col-span-1"
                icon={
                    <FleetIconTile tone="success">
                        <IconSquareCheck className="h-5 w-5" />
                    </FleetIconTile>
                }
                title="Delivered Loads"
                period="This year"
                delta={deliveredDelta}
                deltaTone="success"
                chart={<RadialRing percent={deliveredPercent} />}
                value={metrics.deliveredLoads.count}
            />
        </div>
    );
}
