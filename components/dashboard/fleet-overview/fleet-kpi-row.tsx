'use client';

import IconBox from '@/components/icon/icon-box';
import IconDollarSign from '@/components/icon/icon-dollar-sign';
import IconDroplet from '@/components/icon/icon-droplet';
import IconTrendingUp from '@/components/icon/icon-trending-up';
import IconSquareCheck from '@/components/icon/icon-square-check';
import IconWheel from '@/components/icon/icon-wheel';
import {
    deliveredRadialPercent,
    FLEET_KPI_DEFAULT_PERIOD,
    FLEET_KPI_PERIOD_LABELS,
    FLEET_KPI_PERIODS,
    formatCompactMoney,
    formatDeltaBadge,
    trucksRadialPercent,
    type FleetKpiPeriod,
    type FleetKpiWindow,
    type FleetOverviewMetrics,
} from '@/lib/fleet-overview/metrics';
import type { IRootState } from '@/store';
import type { ApexOptions } from 'apexcharts';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useSelector } from 'react-redux';
import { FleetChartSlot, FleetDeltaBadge, FleetPeriodButton } from './fleet-shared';

const fleetCardClass =
    'panel relative border border-[#e0e6ed] !p-3 shadow-[0_2px_6px_rgba(0,0,0,0.04)] dark:border-[#1b2e4b] lg:!p-4';

const WIDE_KPI_QUERY = 620;

const PERIOD_OPTIONS = FLEET_KPI_PERIODS.map((period) => ({ value: period, label: FLEET_KPI_PERIOD_LABELS[period] }));

function revenueAreaOptions(isDark: boolean): ApexOptions {
    return {
        chart: {
            type: 'area',
            fontFamily: 'Nunito, sans-serif',
            sparkline: { enabled: true },
            toolbar: { show: false },
            parentHeightOffset: 0,
        },
        stroke: {
            curve: 'smooth',
            width: 2,
        },
        colors: ['#4361ee'],
        fill: {
            type: 'gradient',
            gradient: {
                type: 'vertical',
                shadeIntensity: 1,
                inverseColors: false,
                opacityFrom: isDark ? 0.35 : 0.45,
                opacityTo: 0.02,
                stops: [0, 100],
            },
        },
        grid: { padding: { top: 4, right: 0, bottom: 0, left: 0 } },
        tooltip: {
            theme: isDark ? 'dark' : 'light',
            x: { show: false },
            y: {
                title: { formatter: () => '' },
                formatter: (val) => `$${Math.round(val).toLocaleString()}`,
            },
        },
    };
}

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

type WavePoint = { label: string; value: number };

function FollowersAreaWave({
    points,
    color = '#4361ee',
    gradientId = 'rpmFollowersFill',
    formatValue,
}: {
    points: WavePoint[];
    color?: string;
    gradientId?: string;
    formatValue: (v: number) => string;
}) {
    const [activeIdx, setActiveIdx] = useState<number | null>(null);
    const hasData = points.length > 0;
    const pts: WavePoint[] =
        points.length >= 2
            ? points
            : points.length === 1
              ? [
                    { label: points[0].label, value: points[0].value * 0.9 },
                    points[0],
                ]
              : [
                    { label: '—', value: 0 },
                    { label: '—', value: 0 },
                ];

    const values = pts.map((p) => p.value);
    const min = Math.min(...values);
    const max = Math.max(...values);
    const range = max - min || 1;
    const w = 300;
    const h = 56;
    const padX = 6;
    const padTop = 10;
    const padBot = 6;
    const coords = pts.map((p, i) => {
        const x = padX + (i / Math.max(pts.length - 1, 1)) * (w - padX * 2);
        const y = max === min && max === 0 ? h - padBot : padTop + (1 - (p.value - min) / range) * (h - padTop - padBot);
        return { x, y, label: p.label, value: p.value };
    });

    let linePath = `M ${coords[0].x.toFixed(1)} ${coords[0].y.toFixed(1)}`;
    for (let i = 0; i < coords.length - 1; i++) {
        const p0 = coords[i];
        const p1 = coords[i + 1];
        const cx = ((p0.x + p1.x) / 2).toFixed(1);
        linePath += ` C ${cx} ${p0.y.toFixed(1)}, ${cx} ${p1.y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
    }
    const areaPath = `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${h} L ${coords[0].x.toFixed(1)} ${h} Z`;

    const pickIndexFromClientX = (clientX: number, rect: DOMRect) => {
        if (!hasData || rect.width <= 0) return;
        const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
        const idx = Math.round(ratio * (coords.length - 1));
        setActiveIdx(idx);
    };

    const active = activeIdx != null && coords[activeIdx] ? coords[activeIdx] : null;
    const activeRatio = active ? active.x / w : 0.5;
    const tooltipAlignClass =
        activeRatio <= 0.38 ? "left-3" : activeRatio >= 0.62 ? "right-3" : "left-1/2 -translate-x-1/2";

    return (
        <div
            className="relative mt-1 h-14 w-full cursor-crosshair select-none"
            data-visual="followers-wave"
            onMouseMove={(e) => pickIndexFromClientX(e.clientX, e.currentTarget.getBoundingClientRect())}
            onMouseLeave={() => setActiveIdx(null)}
            onTouchStart={(e) => {
                if (e.touches[0]) pickIndexFromClientX(e.touches[0].clientX, e.currentTarget.getBoundingClientRect());
            }}
            onTouchMove={(e) => {
                if (e.touches[0]) pickIndexFromClientX(e.touches[0].clientX, e.currentTarget.getBoundingClientRect());
            }}
            onTouchEnd={() => setActiveIdx(null)}
        >
            {active ? (
                <div
                    className={`pointer-events-none absolute -top-7 z-[60] max-w-[calc(100%-24px)] truncate whitespace-nowrap rounded-md border border-[#e0e6ed] bg-white px-2 py-0.5 text-[11px] font-bold shadow-md dark:border-[#1b2e4b] dark:bg-[#0e1726] dark:text-white-light ${tooltipAlignClass}`}
                >
                    <span className="font-semibold text-[#888ea8]">{active.label}</span>
                    <span className="mx-1 text-[#888ea8]">·</span>
                    <span style={{ color }}>{formatValue(active.value)}</span>
                </div>
            ) : null}
            <div className="h-full w-full overflow-hidden rounded-b-md">
                <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className="block h-full w-full">
                    <defs>
                        <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor={color} stopOpacity="0.35" />
                            <stop offset="100%" stopColor={color} stopOpacity="0.02" />
                        </linearGradient>
                    </defs>
                    <path d={areaPath} fill={`url(#${gradientId})`} />
                    <path d={linePath} fill="none" stroke={color} strokeWidth="2.25" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
                    {active ? (
                        <line
                            x1={active.x}
                            y1={0}
                            x2={active.x}
                            y2={h}
                            stroke={color}
                            strokeOpacity="0.35"
                            strokeDasharray="3 3"
                            strokeWidth="1"
                            vectorEffect="non-scaling-stroke"
                        />
                    ) : null}
                </svg>
            </div>
            {active ? (
                <span
                    className="pointer-events-none absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow dark:border-[#0e1726]"
                    style={{
                        left: `${(active.x / w) * 100}%`,
                        top: `${(active.y / h) * 100}%`,
                        backgroundColor: color,
                    }}
                />
            ) : null}
        </div>
    );
}

function MiniRevenueBars({ days, wide }: { days: { label: string; revenueCents: number }[]; wide: boolean }) {
    const source = days.length === 7 ? days : Array.from({ length: 7 }, (_, i) => ({ label: `D${i + 1}`, revenueCents: 0 }));
    const max = Math.max(...source.map((d) => d.revenueCents), 1);
    const chartHeight = wide ? 48 : 42;
    return (
        <div className="fleet-kpi-visual flex items-end gap-1.5" data-visual="revenue-bars" aria-label="Last 7 days revenue">
            {source.map((day, index) => {
                const hasRev = day.revenueCents > 0;
                const height = hasRev ? Math.max(10, Math.round((day.revenueCents / max) * chartHeight)) : 6;
                const isLatest = index === source.length - 1;
                const dollars = `$${Math.round(day.revenueCents / 100).toLocaleString()}`;
                return (
                    <div key={`${day.label}-${index}`} className="flex flex-col items-center gap-1" title={`${day.label}: ${dollars}`}>
                        <span
                            className={`w-2.5 rounded-[3px] transition-all ${
                                hasRev
                                    ? isLatest
                                        ? 'bg-primary'
                                        : 'bg-primary/80 dark:bg-primary/85'
                                    : 'bg-[#e0e6ed] dark:bg-[#1b2e4b]'
                            }`}
                            style={{ height }}
                        />
                        <span className="text-[9px] font-semibold leading-none text-[#888ea8]">{day.label.slice(0, 1)}</span>
                    </div>
                );
            })}
        </div>
    );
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
    const isDark = useSelector((state: IRootState) => state.themeConfig.isDarkMode);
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
        revenue1099: {
            totalGrossCents: metrics.profitability.totalGrossCents,
            sparkline: metrics.profitability.weeklyDays.map((d) => Math.round(d.revenueCents / 100)),
        },
        ratePerMile: { avgRpm: null, series: [] },
        fuelCost: { totalCostCents: null, series: [] },
        costPerMile: { avgCpm: null, series: [] },
        totalLoads: metrics.totalLoads,
        deliveredLoads: metrics.deliveredLoads,
    };
    const loadsWindow: FleetKpiWindow = windows?.[loadsPeriod] ?? trucksWindow;
    const deliveredWindow: FleetKpiWindow = windows?.[deliveredPeriod] ?? trucksWindow;

    const trucks = trucksWindow.trucksInRoute;
    const ratePerMile = trucksWindow.ratePerMile ?? { avgRpm: null, series: [] };
    const rpmLabel = ratePerMile.avgRpm != null ? `$${ratePerMile.avgRpm.toFixed(2)}` : '—';
    const fuelCost = loadsWindow.fuelCost ?? { totalCostCents: null, series: [] };
    const costPerMile = deliveredWindow.costPerMile ?? { avgCpm: null, series: [] };
    const cpmLabel = costPerMile.avgCpm != null ? `$${costPerMile.avgCpm.toFixed(2)}` : '—';
    const revenue1099 = trucksWindow.revenue1099 ?? {
        totalGrossCents: metrics.profitability.totalGrossCents,
        sparkline: metrics.profitability.weeklyDays.map((d) => Math.round(d.revenueCents / 100)),
    };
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
            <div className={trucks.fleetSize <= 1 ? "fleet-kpi-solo-grid" : "fleet-kpi-grid"}>
                {trucks.fleetSize <= 1 ? (
                    <>
                        <article
                            className="panel relative flex h-full flex-col justify-between border border-[#e0e6ed] !p-0 shadow-[0_2px_6px_rgba(0,0,0,0.04)] dark:border-[#1b2e4b]"
                            data-kpi-card="rate-per-mile"
                        >
                            <div className="flex flex-wrap items-start justify-between gap-2 px-3 pt-3 lg:px-4 lg:pt-4">
                                <div className="flex min-w-0 flex-1 items-center gap-2">
                                    <MetricIconTile className="bg-primary/10 text-primary dark:bg-primary dark:text-white-light">
                                        <IconTrendingUp className="h-4 w-4" />
                                    </MetricIconTile>
                                    <div className="min-w-0">
                                        <p className="truncate text-base font-extrabold leading-tight tabular-nums text-primary dark:text-white-light md:text-lg lg:text-xl" data-kpi-figure>
                                            {rpmLabel}
                                            {ratePerMile.avgRpm != null ? <span className="ml-0.5 text-xs font-semibold text-[#888ea8]">/mi</span> : null}
                                        </p>
                                        <h5 className="truncate text-xs font-semibold text-[#506690] dark:text-[#888ea8]">Rate per Mile</h5>
                                    </div>
                                </div>
                                <div className="shrink-0">
                                    <PeriodMenu card="Rate per Mile" period={trucksPeriod} onChange={setTrucksPeriod} />
                                </div>
                            </div>
                            <FollowersAreaWave points={ratePerMile.series} color="#4361ee" gradientId="kpiWaveRpm" formatValue={(v) => `$${v.toFixed(2)}/mi`} />
                        </article>

                        <article
                            className="panel relative flex h-full flex-col justify-between border border-[#e0e6ed] !p-0 shadow-[0_2px_6px_rgba(0,0,0,0.04)] dark:border-[#1b2e4b]"
                            data-kpi-card="fuel-cost"
                        >
                            <div className="flex flex-wrap items-start justify-between gap-2 px-3 pt-3 lg:px-4 lg:pt-4">
                                <div className="flex min-w-0 flex-1 items-center gap-2">
                                    <MetricIconTile className="bg-danger/10 text-danger dark:bg-danger dark:text-white-light">
                                        <IconDroplet className="h-4 w-4" />
                                    </MetricIconTile>
                                    <div className="min-w-0">
                                        <p className="truncate text-base font-extrabold leading-tight tabular-nums text-danger dark:text-white-light md:text-lg lg:text-xl" data-kpi-figure>
                                            {formatCompactMoney(fuelCost.totalCostCents)}
                                        </p>
                                        <h5 className="truncate text-xs font-semibold text-[#506690] dark:text-[#888ea8]">Fuel Cost</h5>
                                    </div>
                                </div>
                                <div className="shrink-0">
                                    <PeriodMenu card="Fuel Cost" period={loadsPeriod} onChange={setLoadsPeriod} />
                                </div>
                            </div>
                            <FollowersAreaWave points={fuelCost.series} color="#e7515a" gradientId="kpiWaveFuel" formatValue={(v) => `$${Math.round(v).toLocaleString()}`} />
                        </article>

                        <article
                            className="fleet-kpi-solo-third panel relative flex h-full flex-col justify-between border border-[#e0e6ed] !p-0 shadow-[0_2px_6px_rgba(0,0,0,0.04)] dark:border-[#1b2e4b]"
                            data-kpi-card="cost-per-mile"
                        >
                            <div className="flex flex-wrap items-start justify-between gap-2 px-3 pt-3 lg:px-4 lg:pt-4">
                                <div className="flex min-w-0 flex-1 items-center gap-2">
                                    <MetricIconTile className="bg-success/10 text-success dark:bg-success dark:text-white-light">
                                        <IconDollarSign className="h-4 w-4" />
                                    </MetricIconTile>
                                    <div className="min-w-0">
                                        <p className="truncate text-base font-extrabold leading-tight tabular-nums text-success dark:text-white-light md:text-lg lg:text-xl" data-kpi-figure>
                                            {cpmLabel}
                                            {costPerMile.avgCpm != null ? <span className="ml-0.5 text-xs font-semibold text-[#888ea8]">/mi</span> : null}
                                        </p>
                                        <h5 className="truncate text-xs font-semibold text-[#506690] dark:text-[#888ea8]">Cost per Mile</h5>
                                    </div>
                                </div>
                                <div className="shrink-0">
                                    <PeriodMenu card="Cost per Mile" period={deliveredPeriod} onChange={setDeliveredPeriod} />
                                </div>
                            </div>
                            <FollowersAreaWave points={costPerMile.series} color="#00ab55" gradientId="kpiWaveCpm" formatValue={(v) => `$${v.toFixed(2)}/mi`} />
                        </article>
                    </>
                ) : (
                    <>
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

                        <article className={`${fleetCardClass} fleet-kpi-card`} data-kpi-card="total-loads">
                            <div className="fleet-kpi-head">
                                <MetricIconTile className="bg-primary/10 text-primary">
                                    <IconBox className="h-4 w-4" />
                                </MetricIconTile>
                                <div className="min-w-0">
                                    <h5 className="whitespace-nowrap text-[13px] font-semibold leading-5 text-black dark:text-white-light lg:text-sm">Total Loads</h5>
                                    <PeriodMenu card="Total Loads" period={loadsPeriod} onChange={setLoadsPeriod} />
                                </div>
                            </div>
                            <KpiValue tone="primary" badge={loadsDelta} figure={loads.count} />
                            <MiniColumns values={loads.sparkline} wide={wide} />
                        </article>

                        <article className={`${fleetCardClass} fleet-kpi-card`} data-kpi-card="delivered-loads">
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
                    </>
                )}
            </div>
        </div>
    );
}
