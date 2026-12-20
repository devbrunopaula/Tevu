'use client';

import IconBox from '@/components/icon/icon-box';
import IconSquareCheck from '@/components/icon/icon-square-check';
import IconWheel from '@/components/icon/icon-wheel';
import {
    deliveredRadialPercent,
    FLEET_KPI_DEFAULT_PERIOD,
    FLEET_KPI_PERIOD_LABELS,
    FLEET_KPI_PERIODS,
    formatDeltaBadge,
    trucksRadialPercent,
    type FleetKpiPeriod,
    type FleetKpiWindow,
    type FleetOverviewMetrics,
} from '@/lib/fleet-overview/metrics';
import type { ApexOptions } from 'apexcharts';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { FleetChartSlot, FleetDeltaBadge, FleetPeriodButton } from './fleet-shared';

const fleetCardClass =
    'panel relative border border-[#e0e6ed] !p-3 shadow-[0_2px_6px_rgba(0,0,0,0.04)] dark:border-[#1b2e4b] lg:!p-4';

const WIDE_KPI_QUERY = 620;

const PERIOD_OPTIONS = FLEET_KPI_PERIODS.map((period) => ({ value: period, label: FLEET_KPI_PERIOD_LABELS[period] }));

function donutOptions(): ApexOptions {
    return {
        chart: { type: 'donut', sparkline: { enabled: true }, parentHeightOffset: 0 },
        colors: ['#4361ee', '#ebedf2'],
        stroke: { width: 0 },
        legend: { show: false },
        grid: { padding: { top: 0, right: 0, bottom: 0, left: 0 } },
        plotOptions: {
            pie: {
                expandOnClick: false,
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

function MiniColumns({ values, wide }: { values: number[]; wide: boolean }) {
    const source = values.length > 0 ? values : [0, 0, 0, 0];
    const bars = source.length >= 4 ? source.slice(-4) : [...Array.from({ length: 4 - source.length }, () => 0), ...source];
    const max = Math.max(...bars, 1);
    const chartHeight = wide ? 46 : 38;
    return (
        <div className={`fleet-kpi-visual flex items-end ${wide ? 'gap-1.5' : 'gap-1'}`} data-visual="columns" aria-hidden>
            {bars.map((value, index) => {
                const height = Math.max(8, Math.round((value / max) * chartHeight));
                const active = index === bars.length - 1;
                return <span key={index} className={`w-2.5 rounded-[3px] ${active ? 'bg-primary' : 'bg-[#bfc9f9]'}`} style={{ height }} />;
            })}
        </div>
    );
}

function RadialRing({ ready, percent, chartKey, size }: { ready: boolean; percent: number; chartKey: string; size: number }) {
    const safe = Math.max(0, Math.min(100, percent));
    return (
        <div className="fleet-kpi-visual" data-visual="ring" style={{ height: size, width: size }}>
            <FleetChartSlot
                ready={ready}
                height={size}
                type="donut"
                chartKey={chartKey}
                series={[Math.max(safe, 0), Math.max(0, 100 - safe)]}
                options={donutOptions()}
            />
        </div>
    );
}

function useWideKpiRow() {
    const ref = useRef<HTMLDivElement>(null);
    const [width, setWidth] = useState(0);

    useEffect(() => {
        const element = ref.current;
        if (!element) {
            return;
        }
        const apply = () => setWidth(element.clientWidth);
        apply();
        const observer = new ResizeObserver(apply);
        observer.observe(element);
        return () => observer.disconnect();
    }, []);

    const wide = width >= WIDE_KPI_QUERY;
    const squareRing = wide ? 58 : width > 0 && width < 400 ? 40 : 46;
    return { ref, wide, squareRing };
}

function PeriodMenu({
    card,
    period,
    onChange,
}: {
    card: string;
    period: FleetKpiPeriod;
    onChange: (period: FleetKpiPeriod) => void;
}) {
    return (
        <FleetPeriodButton
            label={FLEET_KPI_PERIOD_LABELS[period]}
            value={period}
            options={PERIOD_OPTIONS}
            ariaLabel={`${card} period`}
            onChange={(next) => {
                if ((FLEET_KPI_PERIODS as readonly string[]).includes(next)) {
                    onChange(next as FleetKpiPeriod);
                }
            }}
        />
    );
}

function KpiValue({ figure, badge, tone }: { figure: ReactNode; badge: string | null; tone: 'primary' | 'success' }) {
    return (
        <div className="fleet-kpi-value">
            <div className="fleet-kpi-figure whitespace-nowrap font-bold tabular-nums text-primary" data-kpi-figure>
                {figure}
            </div>
            {badge ? <FleetDeltaBadge label={badge} tone={tone} /> : null}
        </div>
    );
}

export default function FleetKpiRow({ metrics }: { metrics: FleetOverviewMetrics }) {
    const [ready, setReady] = useState(false);
    const { ref, wide, squareRing } = useWideKpiRow();
    const [trucksPeriod, setTrucksPeriod] = useState<FleetKpiPeriod>(FLEET_KPI_DEFAULT_PERIOD.trucks);
    const [loadsPeriod, setLoadsPeriod] = useState<FleetKpiPeriod>(FLEET_KPI_DEFAULT_PERIOD.loads);
    const [deliveredPeriod, setDeliveredPeriod] = useState<FleetKpiPeriod>(FLEET_KPI_DEFAULT_PERIOD.delivered);

    useEffect(() => {
        setReady(true);
    }, []);

    const windows = metrics.kpiByPeriod;
    const trucksWindow: FleetKpiWindow = windows?.[trucksPeriod] ?? {
        trucksInRoute: metrics.trucksInRoute,
        totalLoads: metrics.totalLoads,
        deliveredLoads: metrics.deliveredLoads,
    };
    const loadsWindow: FleetKpiWindow = windows?.[loadsPeriod] ?? trucksWindow;
    const deliveredWindow: FleetKpiWindow = windows?.[deliveredPeriod] ?? trucksWindow;

    const trucks = trucksWindow.trucksInRoute;
    const loads = loadsWindow.totalLoads;
    const delivered = deliveredWindow.deliveredLoads;
    const trucksPercent = trucksRadialPercent(trucks.active, trucks.fleetSize);
    const deliveredPercent = deliveredRadialPercent(delivered.count, Math.max(deliveredWindow.totalLoads.count, delivered.count, 1));
    const trucksDelta = formatDeltaBadge(trucks.comparison);
    const loadsDelta = formatDeltaBadge(loads.comparison);
    const deliveredDelta = formatDeltaBadge(delivered.comparison);
    const fleetSizeLabel = trucks.fleetSize > 0 ? trucks.fleetSize : '—';
    const deliveredRing = wide ? 58 : 52;

    return (
        <div ref={ref} className="fleet-kpi">
            <div className="fleet-kpi-grid">
                <article className={`${fleetCardClass} fleet-kpi-card`} data-kpi-card="trucks">
                    <div className="fleet-kpi-head">
                        <MetricIconTile className="bg-primary/10 text-primary">
                            <IconWheel className="h-4 w-4" />
                        </MetricIconTile>
                        <div className="min-w-0">
                            <h5 className="whitespace-nowrap text-[13px] font-semibold leading-5 text-black dark:text-white-light lg:text-sm">Trucks in Route</h5>
                            <PeriodMenu card="Trucks in Route" period={trucksPeriod} onChange={setTrucksPeriod} />
                        </div>
                    </div>
                    <KpiValue
                        tone="primary"
                        badge={trucksDelta}
                        figure={
                            <>
                                {trucks.active}
                                <span className="text-[#c3cbe0]"> / {fleetSizeLabel}</span>
                            </>
                        }
                    />
                    <RadialRing ready={ready} percent={trucksPercent} chartKey={`trucks-${trucksPeriod}-${trucksPercent}`} size={squareRing} />
                </article>

                <article className={`${fleetCardClass} fleet-kpi-card`} data-kpi-card="loads">
                    <div className="fleet-kpi-head">
                        <MetricIconTile className="bg-info/10 text-info">
                            <IconBox className="h-4 w-4" />
                        </MetricIconTile>
                        <div className="min-w-0">
                            <h5 className="whitespace-nowrap text-[13px] font-semibold leading-5 text-black dark:text-white-light lg:text-sm">Total Loads</h5>
                            <PeriodMenu card="Total Loads" period={loadsPeriod} onChange={setLoadsPeriod} />
                        </div>
                    </div>
                    <KpiValue tone="success" badge={loadsDelta} figure={loads.count} />
                    <MiniColumns values={loads.sparkline} wide={wide} />
                </article>

                <article className={`${fleetCardClass} fleet-kpi-card fleet-kpi-delivered`} data-kpi-card="delivered">
                    <div className="fleet-kpi-head">
                        <MetricIconTile className="bg-success/10 text-success">
                            <IconSquareCheck className="h-4 w-4" />
                        </MetricIconTile>
                        <div className="min-w-0">
                            <h5 className="whitespace-nowrap text-[13px] font-semibold leading-5 text-black dark:text-white-light lg:text-sm">Delivered Loads</h5>
                            <PeriodMenu card="Delivered Loads" period={deliveredPeriod} onChange={setDeliveredPeriod} />
                        </div>
                    </div>
                    <KpiValue tone="success" badge={deliveredDelta} figure={delivered.count} />
                    <RadialRing ready={ready} percent={deliveredPercent} chartKey={`delivered-${deliveredPeriod}-${deliveredPercent}`} size={deliveredRing} />
                </article>
            </div>
        </div>
    );
}
