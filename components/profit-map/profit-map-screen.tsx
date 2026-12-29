'use client';

import { TruckPositionList } from '@/components/integrations/motive-live-panels';
import { ProfitMapTabs } from '@/components/profit-map/profit-map-tabs';
import { ProfitTrendChart } from '@/components/profit-map/profit-trend-chart';
import IconCalendar from '@/components/icon/icon-calendar';
import IconCaretDown from '@/components/icon/icon-caret-down';
import IconInfoCircle from '@/components/icon/icon-info-circle';
import IconMapPin from '@/components/icon/icon-map-pin';
import IconStar from '@/components/icon/icon-star';
import IconTrendingUp from '@/components/icon/icon-trending-up';
import IconTruck from '@/components/icon/icon-truck';
import IconX from '@/components/icon/icon-x';
import { UsStateChoroplethMap } from '@/components/maps/UsStateChoroplethMap';
import type { CostProfileRecord } from '@/lib/cost-profile/types';
import { US_STATE_DISPLAY_NAMES } from '@/lib/maps/us-state-labels';
import { buildProfitMapSnapshot, loadsForStateHref } from '@/lib/profit-map/aggregate';
import { formatMarginPercent, formatMoneyCents, formatRpm, formatSignedPercent } from '@/lib/profit-map/format';
import { formatTierLegend, toneFill } from '@/lib/profit-map/tiers';
import {
    PROFIT_MAP_METRIC_LABELS,
    PROFIT_MAP_RANGE_LABELS,
    PROFIT_MAP_RANGE_SHORT,
    PROFIT_MAP_RANGES,
    type ProfitMapMetric,
    type ProfitMapMode,
    type ProfitMapQuery,
    type ProfitMapRange,
    type ProfitMapSnapshot,
    type ProfitMapLoad,
    type ProfitMapTone,
} from '@/lib/profit-map/types';
import { tiersFromCostProfile } from '@/lib/profit-map/tiers';
import Link from 'next/link';
import { useEffect, useMemo, useState, type MouseEvent, type ReactNode } from 'react';

type ProfitMapScreenProps = {
    initialSnapshot: ProfitMapSnapshot;
    loads: ProfitMapLoad[];
    costProfile: CostProfileRecord;
    costProfileSaved: boolean;
    intelNav?: boolean;
    truckPositions?: import('@/lib/integrations/motive/live').TruckPosition[];
};

const PROFIT_MAP_METRIC_ORDER: ProfitMapMetric[] = ['net_profit', 'rpm', 'load_count'];

const TONE_BADGE: Record<ProfitMapTone, string> = {
    strong: 'bg-[#00ab55]',
    average: 'bg-[#e2a03f]',
    weak: 'bg-[#e7515a]',
    empty: 'bg-[#94a3b8]',
};

export function ProfitMapScreen({ initialSnapshot, loads, costProfile, costProfileSaved, intelNav = false, truckPositions = [] }: ProfitMapScreenProps) {
    const [query, setQuery] = useState<ProfitMapQuery>(initialSnapshot.query);
    const [hover, setHover] = useState<{ code: string; x: number; y: number } | null>(null);
    const [dark, setDark] = useState(false);
    const [equipmentOpen, setEquipmentOpen] = useState(false);
    const [rangeOpen, setRangeOpen] = useState(false);
    const [metricOpen, setMetricOpen] = useState(false);
    const [inspectorOpen, setInspectorOpen] = useState(true);

    useEffect(() => {
        const sync = () => setDark(document.body.classList.contains('dark') || document.documentElement.classList.contains('dark'));
        sync();
        const observer = new MutationObserver(sync);
        observer.observe(document.body, { attributes: true, attributeFilter: ['class'] });
        observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
        return () => observer.disconnect();
    }, []);

    const snapshot = useMemo(
        () =>
            buildProfitMapSnapshot({
                companyName: initialSnapshot.companyName,
                loads,
                query,
                tiers: tiersFromCostProfile(costProfile, costProfileSaved),
                equipmentTypes: initialSnapshot.equipmentTypes,
            }),
        [costProfile, costProfileSaved, initialSnapshot.companyName, initialSnapshot.equipmentTypes, loads, query],
    );

    const stateByCode = useMemo(() => new Map(snapshot.states.map((state) => [state.code, state])), [snapshot.states]);
    const legend = formatTierLegend(snapshot.tiers);
    const selected = snapshot.inspector;
    const modeLabel = query.mode === 'delivery' ? 'Delivery State' : 'Pickup State';

    function patch(next: Partial<ProfitMapQuery>) {
        setQuery((current) => ({ ...current, ...next }));
        setEquipmentOpen(false);
        setRangeOpen(false);
        setMetricOpen(false);
    }

    function onHoverState(code: string | null, event?: MouseEvent<SVGPathElement>) {
        if (!code || !event) {
            setHover(null);
            return;
        }
        const bounds = event.currentTarget.ownerSVGElement?.getBoundingClientRect();
        if (!bounds) return;
        setHover({ code, x: event.clientX - bounds.left, y: event.clientY - bounds.top });
    }

    const hoverState = hover ? stateByCode.get(hover.code) : null;
    const hoverName = hover ? US_STATE_DISPLAY_NAMES[hover.code] ?? hover.code : null;

    return (
        <div data-testid="profit-map-screen">
            <ProfitMapTabs view="loads" intelNav={intelNav} />
            <div className="tevu-page-header !mb-2.5">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                <div>
                    <div className="hidden lg:block">
                        <ul className="tevu-page-breadcrumb">
                            <li>
                                <Link href="/" className="text-primary hover:underline">
                                    Dashboard
                                </Link>
                            </li>
                            <li className="before:content-['/'] ltr:before:mr-2 rtl:before:ml-2">
                                <span className="text-white-dark">{intelNav ? 'Freight Intel' : 'Profit Map'}</span>
                            </li>
                        </ul>
                    </div>
                    <h1 className="tevu-page-title">{intelNav ? 'State Profit' : 'Profit Map'}</h1>
                    <p className="mt-0.5 text-[12px] text-[#888ea8] dark:text-[#a0a8c0] lg:text-[13px]">
                        <span className="lg:hidden">Tap any state to see lanes & 6-month trend</span>
                        <span className="hidden lg:inline">See which states and lanes actually make you money</span>
                    </p>
                </div>
                <div className="hidden flex-wrap items-center gap-2.5 lg:flex">
                    <Segmented
                        value={query.mode}
                        options={[
                            { id: 'pickup', label: 'Pickup State' },
                            { id: 'delivery', label: 'Delivery State' },
                        ]}
                        onChange={(mode) => patch({ mode })}
                    />
                    <MetricPills value={query.metric} onChange={(metric) => patch({ metric })} />
                    <FilterMenu
                        open={equipmentOpen}
                        onToggle={() => setEquipmentOpen((open) => !open)}
                        icon={<IconTruck className="h-[15px] w-[15px]" />}
                        label={query.equipment ? query.equipment : `All Equipment (${snapshot.equipmentTypes.length})`}
                    >
                        <MenuButton active={!query.equipment} onClick={() => patch({ equipment: null })}>
                            All Equipment ({snapshot.equipmentTypes.length})
                        </MenuButton>
                        {snapshot.equipmentTypes.map((type) => (
                            <MenuButton key={type} active={query.equipment === type} onClick={() => patch({ equipment: type })}>
                                {type}
                            </MenuButton>
                        ))}
                    </FilterMenu>
                    <FilterMenu
                        open={rangeOpen}
                        onToggle={() => setRangeOpen((open) => !open)}
                        icon={<IconCalendar className="h-3.5 w-3.5" />}
                        label={PROFIT_MAP_RANGE_LABELS[query.range]}
                    >
                        {PROFIT_MAP_RANGES.map((range) => (
                            <MenuButton key={range} active={query.range === range} onClick={() => patch({ range })}>
                                {PROFIT_MAP_RANGE_LABELS[range]}
                            </MenuButton>
                        ))}
                    </FilterMenu>
                </div>
            </div>
            </div>

            <div className="mb-2.5 flex flex-col items-start gap-1.5 lg:hidden">
                <div className="flex items-center gap-1.5">
                    <Segmented
                        compact
                        value={query.mode}
                        options={[
                            { id: 'pickup', label: 'Pickup' },
                            { id: 'delivery', label: 'Delivery' },
                        ]}
                        onChange={(mode) => patch({ mode })}
                    />
                    <div className="relative">
                        <button
                            type="button"
                            className="rounded-md border border-[#e0e6ed] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#0e1726] dark:border-[#1b2e4b] dark:bg-[#0e1726] dark:text-white-light"
                            onClick={() => setMetricOpen((open) => !open)}
                        >
                            {PROFIT_MAP_METRIC_LABELS[query.metric]} ▾
                        </button>
                        {metricOpen ? (
                            <MenuPanel>
                                {PROFIT_MAP_METRIC_ORDER.map((metric) => (
                                    <MenuButton key={metric} active={query.metric === metric} onClick={() => patch({ metric })}>
                                        {PROFIT_MAP_METRIC_LABELS[metric]}
                                    </MenuButton>
                                ))}
                            </MenuPanel>
                        ) : null}
                    </div>
                </div>
                <div className="flex items-center gap-1.5">
                    <FilterMenu
                        compact
                        open={equipmentOpen}
                        onToggle={() => setEquipmentOpen((open) => !open)}
                        icon={<IconTruck className="h-[13px] w-[13px]" />}
                        label={query.equipment ? query.equipment : `All Equipment (${snapshot.equipmentTypes.length})`}
                    >
                        <MenuButton active={!query.equipment} onClick={() => patch({ equipment: null })}>
                            All Equipment ({snapshot.equipmentTypes.length})
                        </MenuButton>
                        {snapshot.equipmentTypes.map((type) => (
                            <MenuButton key={type} active={query.equipment === type} onClick={() => patch({ equipment: type })}>
                                {type}
                            </MenuButton>
                        ))}
                    </FilterMenu>
                    <div className="relative">
                        <button
                            type="button"
                            className="rounded-md border border-[#e0e6ed] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#0e1726] dark:border-[#1b2e4b] dark:bg-[#0e1726] dark:text-white-light"
                            onClick={() => setRangeOpen((open) => !open)}
                        >
                            {PROFIT_MAP_RANGE_SHORT[query.range]} ▾
                        </button>
                        {rangeOpen ? (
                            <MenuPanel>
                                {PROFIT_MAP_RANGES.map((range) => (
                                    <MenuButton key={range} active={query.range === range} onClick={() => patch({ range })}>
                                        {PROFIT_MAP_RANGE_LABELS[range]}
                                    </MenuButton>
                                ))}
                            </MenuPanel>
                        ) : null}
                    </div>
                </div>
            </div>

            <div className="mb-4 hidden gap-4 md:grid md:grid-cols-2 xl:grid-cols-4">
                <KpiCard
                    label="Top Earning State"
                    value={snapshot.kpis.topEarningState ? `${snapshot.kpis.topEarningState.name} (${snapshot.kpis.topEarningState.code})` : '—'}
                    detail={snapshot.kpis.topEarningState ? `${formatRpm(snapshot.kpis.topEarningState.avgRpm)} avg` : 'No loads in this range'}
                    detailClass="text-[#00ab55]"
                    badgeClass="bg-[#e6f7ee] text-[#00ab55] dark:bg-success/15"
                    icon={<IconStar className="h-5 w-5" />}
                />
                <KpiCard
                    label="States Run"
                    value={`${snapshot.kpis.statesRun} States`}
                    detail={`${snapshot.kpis.loadsTotal} loads total`}
                    detailClass="text-[#888ea8]"
                    badgeClass="bg-[#eef2ff] text-primary dark:bg-primary/15"
                    icon={<IconMapPin className="h-5 w-5" />}
                />
                <KpiCard
                    label="Fleet Avg RPM"
                    value={formatRpm(snapshot.kpis.fleetAvgRpm)}
                    detail={
                        snapshot.kpis.fleetAvgRpmChangePercent == null
                            ? 'No prior period'
                            : `${formatSignedPercent(snapshot.kpis.fleetAvgRpmChangePercent)} vs prior`
                    }
                    detailClass={snapshot.kpis.fleetAvgRpmChangePercent != null && snapshot.kpis.fleetAvgRpmChangePercent < 0 ? 'text-[#e7515a]' : 'text-[#00ab55]'}
                    badgeClass="bg-[#e6f7ee] text-[#00ab55] dark:bg-success/15"
                    icon={<IconTrendingUp className="h-5 w-5" />}
                />
                <KpiCard
                    label="Lowest Margin State"
                    value={snapshot.kpis.lowestMarginState ? `${snapshot.kpis.lowestMarginState.name} (${snapshot.kpis.lowestMarginState.code})` : '—'}
                    detail={snapshot.kpis.lowestMarginState ? `${formatRpm(snapshot.kpis.lowestMarginState.avgRpm)} avg` : 'No loads in this range'}
                    detailClass="text-[#e7515a]"
                    badgeClass="bg-[#fdecee] text-[#e7515a] dark:bg-danger/15"
                    icon={<IconTrendingUp className="h-5 w-5 rotate-180" />}
                />
            </div>

            <div className="grid gap-4 lg:grid-cols-[minmax(0,1.84fr)_minmax(280px,400px)]">
                <section className="rounded-md border border-[#e0e6ed] bg-white p-3 shadow-[0_2px_6px_rgba(0,0,0,0.04)] dark:border-[#1b2e4b] dark:bg-[#0e1726] lg:p-5">
                    <div className="mb-3 hidden items-start justify-between gap-3 lg:flex">
                        <div>
                            <h2 className="text-[16px] font-bold text-[#0e1726] dark:text-white-light">U.S. Load Profitability by {modeLabel}</h2>
                            <p className="mt-0.5 text-[12px] text-[#888ea8] dark:text-[#a0a8c0]">
                                {snapshot.companyName} · {PROFIT_MAP_METRIC_LABELS[query.metric]} · {snapshot.rangeCaption}
                            </p>
                        </div>
                        {selected ? (
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#eef2ff] px-2.5 py-1 text-[11px] font-bold text-primary dark:bg-primary/15">
                                <span className="h-[7px] w-[7px] rounded-full bg-primary" />
                                Inspecting: {selected.name} ({selected.code})
                            </span>
                        ) : null}
                    </div>
                    <div className="mb-3 hidden flex-wrap gap-2 lg:flex">
                        <LegendPill className="bg-[#e6f7ee] text-[#007a3d] dark:bg-success/15 dark:text-[#00ab55]" dot="bg-[#00ab55]" label={legend.strong} />
                        <LegendPill className="bg-[#fef6e7] text-[#9a630c] dark:bg-warning/15 dark:text-[#e2a03f]" dot="bg-[#e2a03f]" label={legend.average} />
                        <LegendPill className="bg-[#fdecee] text-[#b82530] dark:bg-danger/15 dark:text-[#e7515a]" dot="bg-[#e7515a]" label={legend.weak} />
                        <LegendPill className="bg-[#f1f5f9] text-[#64748b] dark:bg-[#1b2e4b] dark:text-[#94a3b8]" dot="bg-[#cbd5e1]" label="No Loads" />
                    </div>

                    <TruckPositionList positions={truckPositions} title="Truck positions" />
                    <div
                        className="relative overflow-hidden rounded-md border border-[#eef2f6] bg-[#f8fafc] dark:border-[#1b2e4b] dark:bg-[#060818]"
                        onMouseLeave={() => setHover(null)}
                    >
                        <div className="h-[204px] lg:h-[520px]">
                            <UsStateChoroplethMap
                                stateData={Object.fromEntries(snapshot.states.map((state) => [state.code, { value: state.avgRpm }]))}
                                getFillColor={(code) => toneFill(stateByCode.get(code)?.tone ?? 'empty', dark)}
                                selectedState={snapshot.selectedState}
                                onSelectState={(code) => {
                                    if (!code) return;
                                    setInspectorOpen(true);
                                    patch({ state: code });
                                }}
                                onHoverState={onHoverState}
                                emptyFill={dark ? '#253554' : '#e0e6ed'}
                                showSelectedPin
                                ariaLabel="United States load profitability map"
                            />
                        </div>
                        {selected ? (
                            <div className="pointer-events-none absolute bottom-3 left-1/2 z-10 flex -translate-x-1/2 items-center gap-1 rounded-full border border-primary bg-white px-2 py-0.5 text-[10px] font-bold text-[#0e1726] shadow-sm dark:bg-[#0e1726] dark:text-white-light lg:hidden">
                                <span className="h-1.5 w-1.5 rounded-full bg-primary" />
                                {selected.code} · {formatRpm(selected.avgRpm)}
                            </div>
                        ) : null}
                        {hover && hoverName ? (
                            <div
                                className="pointer-events-none absolute left-[var(--tip-x)] top-[var(--tip-y)] z-20 hidden min-w-[220px] rounded-lg border-[1.5px] border-primary bg-white px-3 py-2.5 shadow-[0_6px_14px_rgba(13,23,38,0.12)] dark:bg-[#0e1726] lg:block"
                                style={{ ['--tip-x' as string]: `${Math.min(hover.x + 12, 420)}px`, ['--tip-y' as string]: `${Math.max(hover.y - 72, 8)}px` }}
                            >
                                <div className="flex items-center gap-1.5">
                                    <span className={`h-2 w-2 rounded-full ${hoverState ? TONE_BADGE[hoverState.tone] : TONE_BADGE.empty}`} />
                                    <p className="text-[12px] font-bold text-[#0e1726] dark:text-white-light">
                                        {hoverName} ({hover.code})
                                    </p>
                                    <p className={`text-[11px] font-bold ${toneText(hoverState?.tone ?? 'empty')}`}>· {toneWord(hoverState?.tone ?? 'empty')}</p>
                                </div>
                                <div className="mt-1 flex gap-2.5 text-[12px]">
                                    <span className="font-bold text-primary">{formatRpm(hoverState?.avgRpm ?? null)} avg</span>
                                    <span className="font-medium text-[#515365] dark:text-[#a0a8c0]">{hoverState?.loadCount ?? 0} loads</span>
                                    <span className="font-semibold text-[#00ab55]">{formatMoneyCents(hoverState?.netProfitCents ?? 0)} net</span>
                                </div>
                            </div>
                        ) : selected ? (
                            <div className="pointer-events-none absolute bottom-6 left-1/2 z-10 hidden min-w-[220px] -translate-x-1/2 rounded-lg border-[1.5px] border-primary bg-white px-3 py-2.5 shadow-[0_6px_14px_rgba(13,23,38,0.12)] dark:bg-[#0e1726] lg:block">
                                <div className="flex items-center gap-1.5">
                                    <span className={`h-2 w-2 rounded-full ${TONE_BADGE[selected.tone]}`} />
                                    <p className="text-[12px] font-bold text-[#0e1726] dark:text-white-light">
                                        {selected.name} ({selected.code})
                                    </p>
                                    <p className={`text-[11px] font-bold ${toneText(selected.tone)}`}>· {toneWord(selected.tone)}</p>
                                </div>
                                <div className="mt-1 flex gap-2.5 text-[12px]">
                                    <span className="font-bold text-primary">{formatRpm(selected.avgRpm)} avg</span>
                                    <span className="font-medium text-[#515365] dark:text-[#a0a8c0]">{selected.loadCount} loads</span>
                                    <span className="font-semibold text-[#00ab55]">{formatMoneyCents(selected.totalProfitCents)} net</span>
                                </div>
                            </div>
                        ) : null}
                    </div>

                    <div className="mt-2.5 flex items-center justify-between lg:hidden">
                        <LegendDot color="bg-[#00ab55]" label="Strong" />
                        <LegendDot color="bg-[#e2a03f]" label="Average" />
                        <LegendDot color="bg-[#e7515a]" label="Weak" />
                        <LegendDot color="bg-[#e0e6ed] dark:bg-[#253554]" label="No Loads" />
                    </div>

                    <p className="mt-3 hidden items-center gap-2 text-[11px] text-[#888ea8] dark:text-[#a0a8c0] lg:flex">
                        <IconInfoCircle className="h-3.5 w-3.5" />
                        Tap or click any state to inspect lanes, 6-month trend, and loads.
                    </p>
                </section>

                <aside className="hidden rounded-md border border-[#e0e6ed] bg-white px-5 py-[22px] shadow-[0_2px_6px_rgba(0,0,0,0.04)] dark:border-[#1b2e4b] dark:bg-[#0e1726] lg:flex lg:flex-col lg:gap-4">
                    {selected && inspectorOpen ? (
                        <InspectorPanel snapshot={snapshot} mode={query.mode} onClose={() => setInspectorOpen(false)} />
                    ) : (
                        <EmptyInspector />
                    )}
                </aside>
            </div>

            {selected ? (
                <div className="mt-3 rounded-[18px] border border-[#e0e6ed] bg-white px-4 pb-5 pt-2.5 shadow-[0_2px_6px_rgba(0,0,0,0.04)] dark:border-[#1b2e4b] dark:bg-[#0e1726] lg:hidden">
                    <div className="mb-3 flex justify-center">
                        <span className="h-1 w-10 rounded-full bg-[#cbd5e1]" />
                    </div>
                    <InspectorPanel snapshot={snapshot} mode={query.mode} mobile />
                </div>
            ) : (
                <div className="mt-3 rounded-md border border-dashed border-[#e0e6ed] bg-white p-4 text-center text-[13px] text-[#888ea8] dark:border-[#1b2e4b] dark:bg-[#0e1726] lg:hidden">
                    {loads.length === 0 ? 'No loads yet. Add loads to see which states make you money.' : 'Tap a state to inspect lanes, trend, and loads.'}
                </div>
            )}
        </div>
    );
}

function InspectorPanel({
    snapshot,
    mode,
    mobile = false,
    onClose,
}: {
    snapshot: ProfitMapSnapshot;
    mode: ProfitMapMode;
    mobile?: boolean;
    onClose?: () => void;
}) {
    const selected = snapshot.inspector;
    if (!selected) return <EmptyInspector />;
    const trendPositive = (selected.trendChangePercent ?? 0) >= 0;
    return (
        <>
            <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5">
                    <span className={`flex items-center justify-center rounded-lg font-extrabold text-white ${TONE_BADGE[selected.tone]} ${mobile ? 'h-[34px] w-[34px] text-[13px]' : 'h-[38px] w-[38px] text-[15px]'}`}>
                        {selected.code}
                    </span>
                    <div>
                        <p className={`font-bold text-[#0e1726] dark:text-white-light ${mobile ? 'text-[16px]' : 'text-[17px]'}`}>
                            {selected.name} ({selected.code})
                        </p>
                        {mobile ? (
                            <p className="text-[11px] font-semibold text-[#515365] dark:text-[#a0a8c0]">
                                {selected.loadCount} Loads · {formatMarginPercent(selected.avgMarginPercent)} Margin · {formatMoneyCents(selected.totalProfitCents)} Profit
                            </p>
                        ) : (
                            <span className={`mt-0.5 inline-flex rounded-full px-2 py-0.5 text-[11px] font-bold ${statusPill(selected.tone)}`}>{selected.statusLabel}</span>
                        )}
                    </div>
                </div>
                {mobile ? (
                    <span className={`rounded-full px-2 py-1 text-[10.5px] font-bold ${trendPositive ? 'bg-[#e6f7ee] text-[#00ab55]' : 'bg-[#fdecee] text-[#e7515a]'}`}>{selected.trendLabel}</span>
                ) : (
                    <button type="button" className="flex h-7 w-7 items-center justify-center rounded-md bg-[#f1f2f3] text-[#515365] dark:bg-[#1b2e4b] dark:text-white-light" aria-label="Close state inspector" onClick={onClose}>
                        <IconX className="h-3.5 w-3.5" />
                    </button>
                )}
            </div>

            {selected.loadCount === 0 ? (
                <div className="rounded-md border border-dashed border-[#e0e6ed] p-4 text-[13px] text-[#888ea8] dark:border-[#1b2e4b]">
                    No loads in {selected.name} for this filter. Try another state or widen the date range.
                </div>
            ) : (
                <>
                    {mobile ? null : (
                        <div className="grid grid-cols-3 gap-2">
                            <StatTile label="Loads" value={String(selected.loadCount)} />
                            <StatTile label="Avg Margin" value={formatMarginPercent(selected.avgMarginPercent)} valueClass="text-[#00ab55]" />
                            <StatTile label="Total Profit" value={formatMoneyCents(selected.totalProfitCents)} />
                        </div>
                    )}
                    <div className={`rounded-md border border-[#e0e6ed] dark:border-[#1b2e4b] ${mobile ? 'bg-[#f8fafc] px-3 py-2.5 dark:bg-[#060818]' : 'px-3.5 py-3'}`}>
                        <div className="mb-2 flex items-center justify-between">
                            <p className={`font-bold text-[#0e1726] dark:text-white-light ${mobile ? 'text-[12px]' : 'text-[13px]'}`}>6-Month Profit Trend</p>
                            {mobile ? (
                                <p className={`text-[11px] font-bold ${trendPositive ? 'text-[#00ab55]' : 'text-[#e7515a]'}`}>
                                    {formatSignedPercent(selected.trendChangePercent)} vs {selected.trend[0]?.label ?? 'prior'}
                                </p>
                            ) : (
                                <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${trendPositive ? 'bg-[#e6f7ee] text-[#00ab55]' : 'bg-[#fdecee] text-[#e7515a]'}`}>
                                    {formatSignedPercent(selected.trendChangePercent)} {selected.trendLabel}
                                </span>
                            )}
                        </div>
                        <ProfitTrendChart points={selected.trend} compact={mobile} />
                        <div className="mt-1 flex justify-between text-[11px] text-[#888ea8]">
                            {selected.trend.map((point, index) => (
                                <span key={point.key} className={index === selected.trend.length - 1 ? 'font-bold text-[#0e1726] dark:text-white-light' : ''}>
                                    {point.label}
                                </span>
                            ))}
                        </div>
                    </div>
                    <div className="flex items-center justify-between">
                        <p className={`font-bold text-[#0e1726] dark:text-white-light ${mobile ? 'text-[13px]' : 'text-[13px]'}`}>
                            {mobile ? `Top Lanes in ${selected.name}` : `Top Lanes & Cities in ${selected.name}`}
                        </p>
                        <p className="text-[11px] font-semibold text-[#888ea8]">{mobile ? 'RPM & Profit' : 'Ranked by RPM'}</p>
                    </div>
                    <div>
                        {selected.lanes.map((lane, index) => (
                            <div key={`${lane.label}-${lane.rank}`}>
                                {index > 0 ? <div className="h-px bg-[#e0e6ed] dark:bg-[#1b2e4b]" /> : null}
                                <div className="flex items-center justify-between py-2.5">
                                    <div className="flex items-center gap-2.5">
                                        <span className={`flex h-6 w-6 items-center justify-center rounded-md text-[11px] font-bold ${lane.rank === 1 ? 'bg-[#eef2ff] text-primary' : 'bg-[#f1f5f9] text-[#515365] dark:bg-[#1b2e4b] dark:text-[#a0a8c0]'}`}>
                                            #{lane.rank}
                                        </span>
                                        <div>
                                            <p className="text-[12.5px] font-bold text-[#0e1726] dark:text-white-light">{lane.label}</p>
                                            <p className="text-[11px] text-[#888ea8]">
                                                {lane.loadCount} {lane.loadCount === 1 ? 'load' : 'loads'}
                                                {mobile || lane.avgMiles == null ? '' : ` · ${lane.avgMiles.toLocaleString('en-US')} mi avg`}
                                            </p>
                                        </div>
                                    </div>
                                    <div className="text-right">
                                        <p className="text-[13px] font-bold text-[#00ab55]">{formatRpm(lane.avgRpm)}</p>
                                        <p className="text-[11px] font-semibold text-[#515365] dark:text-[#a0a8c0]">{formatMoneyCents(lane.netProfitCents, true)}</p>
                                    </div>
                                </div>
                            </div>
                        ))}
                    </div>
                    <Link href={loadsForStateHref(selected.code, mode)} className="btn btn-primary w-full">
                        {mobile ? `View All ${selected.loadCount} Loads →` : `View All ${selected.loadCount} ${selected.name} Loads →`}
                    </Link>
                </>
            )}
        </>
    );
}

function EmptyInspector() {
    return (
        <div className="flex h-full min-h-[240px] flex-col items-center justify-center text-center">
            <p className="text-[15px] font-bold text-[#0e1726] dark:text-white-light">No loads to inspect</p>
            <p className="mt-1 text-[13px] text-[#888ea8]">Add loads or pick another date range to see state profit.</p>
        </div>
    );
}

function KpiCard({
    label,
    value,
    detail,
    detailClass,
    badgeClass,
    icon,
}: {
    label: string;
    value: string;
    detail: string;
    detailClass: string;
    badgeClass: string;
    icon: ReactNode;
}) {
    return (
        <div className="flex items-center justify-between rounded-md border border-[#e0e6ed] bg-white px-[18px] py-4 shadow-[0_2px_6px_rgba(0,0,0,0.04)] dark:border-[#1b2e4b] dark:bg-[#0e1726]">
            <div>
                <p className="text-[12px] font-semibold text-[#888ea8]">{label}</p>
                <p className="mt-0.5 text-[20px] font-bold text-[#0e1726] dark:text-white-light">{value}</p>
                <p className={`mt-0.5 text-[12px] font-semibold ${detailClass}`}>{detail}</p>
            </div>
            <span className={`flex h-[42px] w-[42px] items-center justify-center rounded-lg ${badgeClass}`}>{icon}</span>
        </div>
    );
}

function Segmented<T extends string>({
    value,
    options,
    onChange,
    compact = false,
}: {
    value: T;
    options: Array<{ id: T; label: string }>;
    onChange: (value: T) => void;
    compact?: boolean;
}) {
    return (
        <div className="inline-flex items-center gap-0.5 rounded-md border border-[#e0e6ed] bg-white p-[3px] dark:border-[#1b2e4b] dark:bg-[#0e1726]">
            {options.map((option) => {
                const active = option.id === value;
                return (
                    <button
                        key={option.id}
                        type="button"
                        className={`rounded-[5px] font-semibold ${compact ? 'px-2.5 py-[5px] text-[11px]' : 'px-3 py-1.5 text-[12px]'} ${
                            active ? 'bg-primary text-white' : 'text-[#515365] dark:text-[#a0a8c0]'
                        }`}
                        onClick={() => onChange(option.id)}
                    >
                        {option.label}
                    </button>
                );
            })}
        </div>
    );
}

function MetricPills({ value, onChange }: { value: ProfitMapMetric; onChange: (metric: ProfitMapMetric) => void }) {
    return (
        <div className="inline-flex items-center gap-0.5 rounded-md border border-[#e0e6ed] bg-white p-[3px] dark:border-[#1b2e4b] dark:bg-[#0e1726]">
            {PROFIT_MAP_METRIC_ORDER.map((metric) => {
                const active = metric === value;
                return (
                    <button
                        key={metric}
                        type="button"
                        className={`rounded-[5px] px-[11px] py-1.5 text-[12px] ${active ? 'bg-[#eef2ff] font-bold text-primary dark:bg-primary/15' : 'font-medium text-[#515365] dark:text-[#a0a8c0]'}`}
                        onClick={() => onChange(metric)}
                    >
                        {PROFIT_MAP_METRIC_LABELS[metric]}
                    </button>
                );
            })}
        </div>
    );
}

function FilterMenu({
    open,
    onToggle,
    icon,
    label,
    children,
    compact = false,
}: {
    open: boolean;
    onToggle: () => void;
    icon: ReactNode;
    label: string;
    children: ReactNode;
    compact?: boolean;
}) {
    return (
        <div className="relative">
            <button
                type="button"
                className={`inline-flex items-center gap-2 rounded-md border border-[#e0e6ed] bg-white font-semibold text-[#0e1726] dark:border-[#1b2e4b] dark:bg-[#0e1726] dark:text-white-light ${
                    compact ? 'px-2 py-1.5 text-[11px]' : 'px-3 py-2 text-[12px]'
                }`}
                onClick={onToggle}
            >
                {icon}
                {label}
                <IconCaretDown className="h-3.5 w-3.5" />
            </button>
            {open ? <MenuPanel>{children}</MenuPanel> : null}
        </div>
    );
}

function MenuPanel({ children }: { children: ReactNode }) {
    return <div className="absolute right-0 z-20 mt-1 min-w-[180px] rounded-md border border-[#e0e6ed] bg-white py-1 shadow-lg dark:border-[#1b2e4b] dark:bg-[#0e1726]">{children}</div>;
}

function MenuButton({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
    return (
        <button type="button" className={`block w-full px-3 py-1.5 text-left text-[12px] ${active ? 'font-bold text-primary' : 'text-[#0e1726] dark:text-white-light'}`} onClick={onClick}>
            {children}
        </button>
    );
}

function LegendPill({ className, dot, label }: { className: string; dot: string; label: string }) {
    return (
        <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold ${className}`}>
            <span className={`h-2 w-2 rounded-full ${dot}`} />
            {label}
        </span>
    );
}

function LegendDot({ color, label }: { color: string; label: string }) {
    return (
        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#515365] dark:text-[#a0a8c0]">
            <span className={`h-2 w-2 rounded-full ${color}`} />
            {label}
        </span>
    );
}

function StatTile({ label, value, valueClass = 'text-[#0e1726] dark:text-white-light' }: { label: string; value: string; valueClass?: string }) {
    return (
        <div className="rounded-md border border-[#e0e6ed] bg-[#f8fafc] p-2.5 dark:border-[#1b2e4b] dark:bg-[#060818]">
            <p className="text-[11px] font-semibold text-[#888ea8]">{label}</p>
            <p className={`text-[18px] font-bold ${valueClass}`}>{value}</p>
        </div>
    );
}

function toneText(tone: ProfitMapTone): string {
    if (tone === 'strong') return 'text-[#00ab55]';
    if (tone === 'average') return 'text-[#e2a03f]';
    if (tone === 'weak') return 'text-[#e7515a]';
    return 'text-[#64748b]';
}

function toneWord(tone: ProfitMapTone): string {
    if (tone === 'strong') return 'Strong';
    if (tone === 'average') return 'Average';
    if (tone === 'weak') return 'Weak';
    return 'No Loads';
}

function statusPill(tone: ProfitMapTone): string {
    if (tone === 'strong') return 'bg-[#e6f7ee] text-[#00ab55]';
    if (tone === 'average') return 'bg-[#fef6e7] text-[#9a630c]';
    if (tone === 'weak') return 'bg-[#fdecee] text-[#e7515a]';
    return 'bg-[#f1f5f9] text-[#64748b]';
}
