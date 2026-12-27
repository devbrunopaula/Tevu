'use client';

import { ProfitMapTabs } from '@/components/profit-map/profit-map-tabs';
import { ProfitTrendChart } from '@/components/profit-map/profit-trend-chart';
import IconCalendar from '@/components/icon/icon-calendar';
import IconCaretDown from '@/components/icon/icon-caret-down';
import IconInfoCircle from '@/components/icon/icon-info-circle';
import IconMapPin from '@/components/icon/icon-map-pin';
import IconStar from '@/components/icon/icon-star';
import IconTrendingUp from '@/components/icon/icon-trending-up';
import IconTruck from '@/components/icon/icon-truck';
import IconUsers from '@/components/icon/icon-users';
import IconX from '@/components/icon/icon-x';
import { UsStateChoroplethMap } from '@/components/maps/UsStateChoroplethMap';
import type { CostProfileRecord } from '@/lib/cost-profile/types';
import { US_STATE_DISPLAY_NAMES } from '@/lib/maps/us-state-labels';
import { buildProfitMapSnapshot, loadsForStateHref } from '@/lib/profit-map/aggregate';
import { formatMarginPercent, formatMoneyCents, formatRpm, formatSignedPercent } from '@/lib/profit-map/format';
import { formatTierLegend, tiersFromCostProfile, toneFill } from '@/lib/profit-map/tiers';
import {
    PROFIT_MAP_METRIC_LABELS,
    PROFIT_MAP_RANGE_LABELS,
    PROFIT_MAP_RANGE_SHORT,
    PROFIT_MAP_RANGES,
    type ProfitMapContact,
    type ProfitMapLoad,
    type ProfitMapMetric,
    type ProfitMapMode,
    type ProfitMapQuery,
    type ProfitMapRange,
    type ProfitMapSnapshot,
    type ProfitMapTone,
} from '@/lib/profit-map/types';
import { toast } from '@/lib/ui/toast';
import Link from 'next/link';
import { useEffect, useMemo, useState, type MouseEvent, type ReactNode } from 'react';

type AgentProfitMapScreenProps = {
    initialSnapshot: ProfitMapSnapshot;
    loads: ProfitMapLoad[];
    contacts: ProfitMapContact[];
    costProfile: CostProfileRecord;
    costProfileSaved: boolean;
    intelNav?: boolean;
};

const PROFIT_MAP_METRIC_ORDER: ProfitMapMetric[] = ['net_profit', 'rpm', 'load_count'];
const AGENT_TABLE_PAGE_SIZE = 10;

const TONE_BADGE: Record<ProfitMapTone, string> = {
    strong: 'bg-[#00ab55]',
    average: 'bg-[#e2a03f]',
    weak: 'bg-[#e7515a]',
    empty: 'bg-[#94a3b8]',
};

export function AgentProfitMapScreen({ initialSnapshot, loads, contacts, costProfile, costProfileSaved, intelNav = false }: AgentProfitMapScreenProps) {
    const [query, setQuery] = useState<ProfitMapQuery>({ ...initialSnapshot.query, view: 'agents' });
    const [hover, setHover] = useState<{ code: string; x: number; y: number } | null>(null);
    const [dark, setDark] = useState(false);
    const [equipmentOpen, setEquipmentOpen] = useState(false);
    const [agentOpen, setAgentOpen] = useState(false);
    const [rangeOpen, setRangeOpen] = useState(false);
    const [metricOpen, setMetricOpen] = useState(false);
    const [inspectorOpen, setInspectorOpen] = useState(true);
    const [showAllAgents, setShowAllAgents] = useState(false);
    const [agentPage, setAgentPage] = useState(1);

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
                query: { ...query, view: 'agents' },
                tiers: tiersFromCostProfile(costProfile, costProfileSaved),
                equipmentTypes: initialSnapshot.equipmentTypes,
                contacts,
            }),
        [contacts, costProfile, costProfileSaved, initialSnapshot.companyName, initialSnapshot.equipmentTypes, loads, query],
    );

    const stateByCode = useMemo(() => new Map(snapshot.states.map((state) => [state.code, state])), [snapshot.states]);
    const legend = formatTierLegend(snapshot.tiers);
    const selected = snapshot.inspector;
    const modeLabel = query.mode === 'delivery' ? 'Delivery State' : 'Pickup State';
    const selectedAgent = snapshot.selectedAgent;
    const rpmLabel = selectedAgent ? 'Agent Avg RPM' : 'Fleet Avg RPM';
    const mapCaption = selectedAgent
        ? `${selectedAgent.label} · ${PROFIT_MAP_METRIC_LABELS[query.metric]} · ${snapshot.rangeCaption}`
        : `${snapshot.companyName} · ${PROFIT_MAP_METRIC_LABELS[query.metric]} · ${snapshot.rangeCaption}`;

    function closeMenus() {
        setEquipmentOpen(false);
        setAgentOpen(false);
        setRangeOpen(false);
        setMetricOpen(false);
    }

    function patch(next: Partial<ProfitMapQuery>, notice?: string) {
        setQuery((current) => ({ ...current, ...next, view: 'agents' }));
        closeMenus();
        setShowAllAgents(false);
        setAgentPage(1);
        if (notice) toast.success(notice);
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
    const agentCount = snapshot.agents.length;
    const agentMenuLabel = selectedAgent ? selectedAgent.label : `All Agents (${agentCount})`;

    return (
        <div className="pb-16" data-testid="agent-profit-map-screen">
            <ProfitMapTabs view="agents" intelNav={intelNav} />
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
                        <h1 className="tevu-page-title">{intelNav ? 'Agent Profit' : 'Profit Map'}</h1>
                        <p className="mt-0.5 text-[12px] text-[#888ea8] dark:text-[#a0a8c0] lg:text-[13px]">
                            <span className="lg:hidden">Tap any state to see lanes & 6-month trend</span>
                            <span className="hidden lg:inline">See which states and lanes actually make you money</span>
                        </p>
                    </div>
                    <div className="hidden flex-col items-end gap-2 lg:flex">
                        <div className="flex flex-wrap items-center justify-end gap-2.5">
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
                                open={rangeOpen}
                                onToggle={() => {
                                    setRangeOpen((open) => !open);
                                    setEquipmentOpen(false);
                                    setAgentOpen(false);
                                }}
                                icon={<IconCalendar className="h-3.5 w-3.5" />}
                                label={PROFIT_MAP_RANGE_LABELS[query.range]}
                            >
                                {PROFIT_MAP_RANGES.map((range) => (
                                    <MenuButton key={range} active={query.range === range} onClick={() => patch({ range }, `Showing ${PROFIT_MAP_RANGE_LABELS[range]}`)}>
                                        {PROFIT_MAP_RANGE_LABELS[range]}
                                    </MenuButton>
                                ))}
                            </FilterMenu>
                        </div>
                        <div className="flex flex-wrap items-center justify-end gap-2.5">
                            {selectedAgent ? (
                                <button
                                    type="button"
                                    className="inline-flex items-center gap-1.5 rounded-full bg-[#eef2ff] px-2.5 py-1 text-[12px] font-bold text-primary dark:bg-primary/15"
                                    onClick={() => patch({ agent: null }, 'Showing all agents')}
                                >
                                    Agent: {selectedAgent.shortLabel}
                                    <IconX className="h-3 w-3" />
                                </button>
                            ) : null}
                            <FilterMenu
                                open={equipmentOpen}
                                onToggle={() => {
                                    setEquipmentOpen((open) => !open);
                                    setAgentOpen(false);
                                    setRangeOpen(false);
                                }}
                                icon={<IconTruck className="h-[15px] w-[15px]" />}
                                label={query.equipment ? query.equipment : `All Equipment (${snapshot.equipmentTypes.length})`}
                            >
                                <MenuButton active={!query.equipment} onClick={() => patch({ equipment: null }, 'Showing all equipment')}>
                                    All Equipment ({snapshot.equipmentTypes.length})
                                </MenuButton>
                                {snapshot.equipmentTypes.map((type) => (
                                    <MenuButton key={type} active={query.equipment === type} onClick={() => patch({ equipment: type }, `Showing ${type}`)}>
                                        {type}
                                    </MenuButton>
                                ))}
                            </FilterMenu>
                            <FilterMenu
                                open={agentOpen}
                                onToggle={() => {
                                    setAgentOpen((open) => !open);
                                    setEquipmentOpen(false);
                                    setRangeOpen(false);
                                }}
                                icon={<IconUsers className="h-[15px] w-[15px]" />}
                                label={agentMenuLabel}
                                active={Boolean(selectedAgent)}
                            >
                                <MenuButton active={!query.agent} onClick={() => patch({ agent: null }, 'Showing all agents')}>
                                    All Agents ({agentCount})
                                </MenuButton>
                                {snapshot.agents.map((agent) => (
                                    <MenuButton key={agent.key} active={query.agent === agent.key} onClick={() => patch({ agent: agent.key }, `Showing ${agent.label}`)}>
                                        {agent.label}
                                    </MenuButton>
                                ))}
                            </FilterMenu>
                        </div>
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
                <div className="flex flex-wrap items-center gap-1.5">
                    {selectedAgent ? (
                        <button
                            type="button"
                            className="inline-flex items-center gap-1 rounded-full bg-[#eef2ff] px-2 py-1 text-[11px] font-bold text-primary dark:bg-primary/15"
                            onClick={() => patch({ agent: null }, 'Showing all agents')}
                        >
                            Agent: {selectedAgent.shortLabel}
                            <IconX className="h-3 w-3" />
                        </button>
                    ) : null}
                    <FilterMenu
                        compact
                        open={equipmentOpen}
                        onToggle={() => setEquipmentOpen((open) => !open)}
                        icon={<IconTruck className="h-[13px] w-[13px]" />}
                        label={query.equipment ? query.equipment : `All Equipment (${snapshot.equipmentTypes.length})`}
                    >
                        <MenuButton active={!query.equipment} onClick={() => patch({ equipment: null }, 'Showing all equipment')}>
                            All Equipment ({snapshot.equipmentTypes.length})
                        </MenuButton>
                        {snapshot.equipmentTypes.map((type) => (
                            <MenuButton key={type} active={query.equipment === type} onClick={() => patch({ equipment: type }, `Showing ${type}`)}>
                                {type}
                            </MenuButton>
                        ))}
                    </FilterMenu>
                    <FilterMenu
                        compact
                        open={agentOpen}
                        onToggle={() => setAgentOpen((open) => !open)}
                        icon={<IconUsers className="h-[13px] w-[13px]" />}
                        label={selectedAgent ? selectedAgent.shortLabel : `All Agents (${agentCount})`}
                        active={Boolean(selectedAgent)}
                    >
                        <MenuButton active={!query.agent} onClick={() => patch({ agent: null }, 'Showing all agents')}>
                            All Agents ({agentCount})
                        </MenuButton>
                        {snapshot.agents.map((agent) => (
                            <MenuButton key={agent.key} active={query.agent === agent.key} onClick={() => patch({ agent: agent.key }, `Showing ${agent.label}`)}>
                                {agent.label}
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
                                    <MenuButton key={range} active={query.range === range} onClick={() => patch({ range }, `Showing ${PROFIT_MAP_RANGE_LABELS[range]}`)}>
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
                    label={rpmLabel}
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
                            <p className="mt-0.5 text-[12px] text-[#888ea8] dark:text-[#a0a8c0]">{mapCaption}</p>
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
                                    setShowAllAgents(false);
                                    patch({ state: code });
                                }}
                                onHoverState={onHoverState}
                                emptyFill={dark ? '#253554' : '#e0e6ed'}
                                showSelectedPin
                                ariaLabel="United States agent load profitability map"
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
                        <AgentInspectorPanel
                            snapshot={snapshot}
                            mode={query.mode}
                            onClose={() => setInspectorOpen(false)}
                            onSelectAgent={(key, label) => patch({ agent: key }, `Showing ${label}`)}
                            onClearAgent={() => patch({ agent: null }, 'Showing all agents')}
                            onViewAllAgents={() => {
                                setShowAllAgents(true);
                                setAgentPage(1);
                                toast.success(`Showing all agents in ${selected.name}`);
                            }}
                        />
                    ) : (
                        <EmptyInspector loadsEmpty={loads.length === 0} />
                    )}
                </aside>
            </div>

            {selected ? (
                <div className="mt-3 rounded-[18px] border border-[#e0e6ed] bg-white px-4 pb-5 pt-2.5 shadow-[0_2px_6px_rgba(0,0,0,0.04)] dark:border-[#1b2e4b] dark:bg-[#0e1726] lg:hidden">
                    <div className="mb-3 flex justify-center">
                        <span className="h-1 w-10 rounded-full bg-[#cbd5e1]" />
                    </div>
                    <AgentInspectorPanel
                        snapshot={snapshot}
                        mode={query.mode}
                        mobile
                        onSelectAgent={(key, label) => patch({ agent: key }, `Showing ${label}`)}
                        onClearAgent={() => patch({ agent: null }, 'Showing all agents')}
                        onViewAllAgents={() => {
                            setShowAllAgents(true);
                            setAgentPage(1);
                            toast.success(`Showing all agents in ${selected.name}`);
                        }}
                    />
                </div>
            ) : (
                <div className="mt-3 rounded-md border border-dashed border-[#e0e6ed] bg-white p-4 text-center text-[13px] text-[#888ea8] dark:border-[#1b2e4b] dark:bg-[#0e1726] lg:hidden">
                    {loads.length === 0 ? 'No loads yet. Add loads to see which agents make you money.' : 'Tap a state to inspect agents, trend, and loads.'}
                </div>
            )}

            {showAllAgents && selected ? (
                <AgentBreakdownTable
                    stateName={selected.name}
                    agents={selected.agents}
                    page={agentPage}
                    onPage={setAgentPage}
                    onSelectAgent={(key, label) => patch({ agent: key }, `Showing ${label}`)}
                    onClose={() => setShowAllAgents(false)}
                />
            ) : null}
        </div>
    );
}

function AgentInspectorPanel({
    snapshot,
    mode,
    mobile = false,
    onClose,
    onSelectAgent,
    onClearAgent,
    onViewAllAgents,
}: {
    snapshot: ProfitMapSnapshot;
    mode: ProfitMapMode;
    mobile?: boolean;
    onClose?: () => void;
    onSelectAgent: (key: string, label: string) => void;
    onClearAgent: () => void;
    onViewAllAgents: () => void;
}) {
    const selected = snapshot.inspector;
    if (!selected) return <EmptyInspector loadsEmpty={false} />;
    const trendPositive = (selected.trendChangePercent ?? 0) >= 0;
    const selectedAgent = snapshot.selectedAgent;
    const previewAgents = selected.agents.slice(0, 5);
    const previewLoads = selected.agentLoads.slice(0, 5);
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
                            <p className="whitespace-nowrap text-[11px] font-semibold text-[#515365] dark:text-[#a0a8c0]">
                                {selected.loadCount} Loads · {formatMarginPercent(selected.avgMarginPercent)} Margin · {formatMoneyCents(selected.totalProfitCents)} Profit
                            </p>
                        ) : (
                            <span className={`mt-0.5 inline-flex rounded-full px-2 py-0.5 text-[11px] font-bold ${statusPill(selected.tone)}`}>{selected.statusLabel}</span>
                        )}
                    </div>
                </div>
                {mobile ? (
                    <span className={`shrink-0 whitespace-nowrap rounded-full px-2 py-1 text-[10.5px] font-bold ${trendPositive ? 'bg-[#e6f7ee] text-[#00ab55]' : 'bg-[#fdecee] text-[#e7515a]'}`}>{selected.trendLabel}</span>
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
                    {selectedAgent ? (
                        <>
                            <button type="button" className="text-left text-[13px] font-bold text-primary hover:underline" onClick={onClearAgent}>
                                ← All Agents in {selected.name}
                            </button>
                            <div className="flex items-center justify-between">
                                <p className="text-[13px] font-bold text-[#0e1726] dark:text-white-light">
                                    {selectedAgent.label} · Loads in {selected.name}
                                </p>
                                <p className="text-[11px] font-semibold text-[#888ea8]">
                                    {selected.agentLoads.length} {selected.agentLoads.length === 1 ? 'load' : 'loads'}
                                </p>
                            </div>
                            <div>
                                {previewLoads.map((load, index) => (
                                    <div key={load.id}>
                                        {index > 0 ? <div className="h-px bg-[#e0e6ed] dark:bg-[#1b2e4b]" /> : null}
                                        <div className="flex items-center justify-between py-2.5">
                                            <div>
                                                <p className="text-[12.5px] font-bold text-primary">#{load.loadNumber}</p>
                                                <p className="text-[12.5px] font-bold text-[#0e1726] dark:text-white-light">{load.label}</p>
                                                <p className="text-[11px] text-[#888ea8]">
                                                    {load.dateLabel}
                                                    {load.miles == null ? '' : ` · ${load.miles.toLocaleString('en-US')} mi`}
                                                </p>
                                            </div>
                                            <div className="text-right">
                                                <p className="text-[13px] font-bold text-[#00ab55]">{formatRpm(load.avgRpm)}</p>
                                                <p className="text-[11px] font-semibold text-[#515365] dark:text-[#a0a8c0]">{formatMoneyCents(load.netProfitCents, true)}</p>
                                            </div>
                                        </div>
                                    </div>
                                ))}
                            </div>
                            <Link href={loadsForStateHref(selected.code, mode)} className="btn btn-primary w-full">
                                View {selectedAgent.shortLabel}&apos;s {selected.loadCount} {selected.name} Loads →
                            </Link>
                        </>
                    ) : (
                        <>
                            <div className="flex items-center justify-between">
                                <p className="text-[13px] font-bold text-[#0e1726] dark:text-white-light">Top Agents by Profit</p>
                                <p className="text-[11px] font-semibold text-[#888ea8]">{mobile ? 'RPM & Profit' : 'RPM & Profit'}</p>
                            </div>
                            <div>
                                {previewAgents.map((agent, index) => (
                                    <div key={agent.key}>
                                        {index > 0 ? <div className="h-px bg-[#e0e6ed] dark:bg-[#1b2e4b]" /> : null}
                                        <button type="button" className="flex w-full items-center justify-between py-2.5 text-left" onClick={() => onSelectAgent(agent.key, agent.label)}>
                                            <div className="flex items-center gap-2.5">
                                                <span className={`flex h-6 w-6 items-center justify-center rounded-md text-[11px] font-bold ${agent.rank === 1 ? 'bg-[#eef2ff] text-primary dark:bg-primary/15' : 'bg-[#f1f5f9] text-[#515365] dark:bg-[#1b2e4b] dark:text-[#a0a8c0]'}`}>
                                                    #{agent.rank}
                                                </span>
                                                <div>
                                                    <p className="text-[12.5px] font-bold text-[#0e1726] dark:text-white-light">{agent.label}</p>
                                                    <p className="text-[11px] text-[#888ea8]">
                                                        {agent.loadCount} {agent.loadCount === 1 ? 'load' : 'loads'} · Tap to see loads
                                                    </p>
                                                </div>
                                            </div>
                                            <div className="flex items-center gap-1.5">
                                                <div className="text-right">
                                                    <p className={`text-[13px] font-bold ${agent.netProfitCents < 0 ? 'text-[#e7515a]' : 'text-[#00ab55]'}`}>{formatRpm(agent.avgRpm)}</p>
                                                    <p className="text-[11px] font-semibold text-[#515365] dark:text-[#a0a8c0]">{formatMoneyCents(agent.netProfitCents, true)}</p>
                                                </div>
                                                <span className="text-[16px] text-[#888ea8]" aria-hidden>
                                                    ›
                                                </span>
                                            </div>
                                        </button>
                                    </div>
                                ))}
                            </div>
                            <button type="button" className="btn btn-primary w-full" onClick={onViewAllAgents}>
                                View All {selected.agents.length} Agents in {selected.name} →
                            </button>
                        </>
                    )}
                </>
            )}
        </>
    );
}

function AgentBreakdownTable({
    stateName,
    agents,
    page,
    onPage,
    onSelectAgent,
    onClose,
}: {
    stateName: string;
    agents: ProfitMapSnapshot['inspector'] extends infer T ? (T extends { agents: infer A } ? A : never) : never;
    page: number;
    onPage: (page: number) => void;
    onSelectAgent: (key: string, label: string) => void;
    onClose: () => void;
}) {
    const pageCount = Math.max(1, Math.ceil(agents.length / AGENT_TABLE_PAGE_SIZE));
    const currentPage = Math.min(page, pageCount);
    const rows = agents.slice((currentPage - 1) * AGENT_TABLE_PAGE_SIZE, currentPage * AGENT_TABLE_PAGE_SIZE);
    return (
        <section className="mt-4 rounded-md border border-[#e0e6ed] bg-white p-4 shadow-[0_2px_6px_rgba(0,0,0,0.04)] dark:border-[#1b2e4b] dark:bg-[#0e1726]" data-testid="agent-profit-table">
            <div className="mb-3 flex items-center justify-between gap-3">
                <div>
                    <h2 className="text-[16px] font-bold text-[#0e1726] dark:text-white-light">Agents in {stateName}</h2>
                    <p className="text-[12px] text-[#888ea8]">Loads, revenue, RPM, net profit, and margin for each booking agent.</p>
                </div>
                <button type="button" className="btn btn-outline-primary btn-sm" onClick={onClose}>
                    Close
                </button>
            </div>
            <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] text-left text-[13px]">
                    <thead>
                        <tr className="border-b border-[#e0e6ed] text-[11px] font-bold uppercase tracking-wide text-[#888ea8] dark:border-[#1b2e4b]">
                            <th className="px-2 py-2">Rank</th>
                            <th className="px-2 py-2">Agent</th>
                            <th className="px-2 py-2">Loads</th>
                            <th className="px-2 py-2">Revenue</th>
                            <th className="px-2 py-2">RPM</th>
                            <th className="px-2 py-2">Net Profit</th>
                            <th className="px-2 py-2">Margin</th>
                        </tr>
                    </thead>
                    <tbody>
                        {rows.map((agent) => (
                            <tr key={agent.key} className="border-b border-[#e0e6ed] dark:border-[#1b2e4b]">
                                <td className="px-2 py-2 font-bold text-[#515365] dark:text-[#a0a8c0]">#{agent.rank}</td>
                                <td className="px-2 py-2">
                                    <button type="button" className="font-bold text-primary hover:underline" onClick={() => onSelectAgent(agent.key, agent.label)}>
                                        {agent.label}
                                    </button>
                                </td>
                                <td className="px-2 py-2">{agent.loadCount}</td>
                                <td className="px-2 py-2">{formatMoneyCents(agent.revenueCents)}</td>
                                <td className="px-2 py-2 font-semibold text-[#00ab55]">{formatRpm(agent.avgRpm)}</td>
                                <td className={`px-2 py-2 font-semibold ${agent.netProfitCents < 0 ? 'text-[#e7515a]' : 'text-[#0e1726] dark:text-white-light'}`}>{formatMoneyCents(agent.netProfitCents)}</td>
                                <td className="px-2 py-2">{formatMarginPercent(agent.avgMarginPercent)}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
            <div className="mt-3 flex items-center justify-between text-sm text-[#888ea8]">
                <span>
                    {agents.length} agents · Page {currentPage} of {pageCount}
                </span>
                <div className="flex gap-2">
                    <button type="button" className="btn btn-outline-primary btn-sm" disabled={currentPage <= 1} onClick={() => onPage(Math.max(1, currentPage - 1))}>
                        Previous
                    </button>
                    <button type="button" className="btn btn-outline-primary btn-sm" disabled={currentPage >= pageCount} onClick={() => onPage(Math.min(pageCount, currentPage + 1))}>
                        Next
                    </button>
                </div>
            </div>
        </section>
    );
}

function EmptyInspector({ loadsEmpty }: { loadsEmpty: boolean }) {
    return (
        <div className="flex h-full min-h-[240px] flex-col items-center justify-center text-center">
            <p className="text-[15px] font-bold text-[#0e1726] dark:text-white-light">No loads to inspect</p>
            <p className="mt-1 text-[13px] text-[#888ea8]">{loadsEmpty ? 'Add loads to see which agents make you money.' : 'Add loads or pick another date range to see agent profit.'}</p>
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
    active = false,
}: {
    open: boolean;
    onToggle: () => void;
    icon: ReactNode;
    label: string;
    children: ReactNode;
    compact?: boolean;
    active?: boolean;
}) {
    return (
        <div className="relative">
            <button
                type="button"
                className={`inline-flex items-center gap-2 rounded-md border bg-white font-semibold dark:bg-[#0e1726] ${
                    active ? 'border-primary text-primary' : 'border-[#e0e6ed] text-[#0e1726] dark:border-[#1b2e4b] dark:text-white-light'
                } ${compact ? 'px-2 py-1.5 text-[11px]' : 'px-3 py-2 text-[12px]'}`}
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
    return <div className="absolute right-0 z-20 mt-1 max-h-64 min-w-[180px] overflow-y-auto rounded-md border border-[#e0e6ed] bg-white py-1 shadow-lg dark:border-[#1b2e4b] dark:bg-[#0e1726]">{children}</div>;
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
