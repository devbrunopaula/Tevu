'use client';

import { UsStateChoroplethMap } from '@/components/maps/UsStateChoroplethMap';
import { formatRpm } from '@/lib/freight-intel/format';
import { buildMarketSnapshot, marketFill } from '@/lib/freight-intel/market';
import { FREIGHT_EQUIPMENT, type FreightEquipment, type FreightIntelLoad, type MarketSnapshot } from '@/lib/freight-intel/types';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';

type MarketScreenProps = {
    initial: MarketSnapshot;
    loads: FreightIntelLoad[];
    dieselByState: Record<string, number>;
};

export function MarketScreen({ initial, loads, dieselByState }: MarketScreenProps) {
    const [equipment, setEquipment] = useState<FreightEquipment>(initial.equipment);
    const [selected, setSelected] = useState<string | null>(initial.selected?.code ?? 'GA');
    const [dark, setDark] = useState(false);

    useEffect(() => {
        const sync = () => setDark(document.body.classList.contains('dark') || document.documentElement.classList.contains('dark'));
        sync();
        const observer = new MutationObserver(sync);
        observer.observe(document.body, { attributes: true, attributeFilter: ['class'] });
        observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
        return () => observer.disconnect();
    }, []);

    const snapshot = useMemo(
        () => buildMarketSnapshot({ loads, equipment, selectedState: selected, dieselByState }),
        [dieselByState, equipment, loads, selected],
    );

    const stateData = useMemo(() => {
        const next: Record<string, { value: number | null; fill?: string }> = {};
        for (const row of snapshot.states) {
            next[row.code] = { value: row.score, fill: marketFill(row.heat, dark) };
        }
        return next;
    }, [dark, snapshot.states]);

    const detail = snapshot.selected;
    const maxTrend = Math.max(...snapshot.trend.map((point) => point.rpm), 1);
    const hotStates = [...snapshot.states].sort((left, right) => right.score - left.score).slice(0, 3);
    const coldStates = [...snapshot.states].sort((left, right) => left.score - right.score).slice(0, 3);

    return (
        <div data-testid="freight-intel-market" className="pt-2.5">
            <div className="mb-2.5 hidden lg:block">
                <ul className="flex space-x-2 text-xs font-medium">
                    <li>
                        <Link href="/" className="text-primary hover:underline">
                            Dashboard
                        </Link>
                    </li>
                    <li className="text-[#888ea8] before:mr-2 before:content-['/']">Freight Intel</li>
                </ul>
            </div>
            <div className="mb-2.5 flex flex-col gap-2 lg:flex-row lg:items-end lg:justify-between">
                <div>
                    <h1 className="tevu-page-title">Market Heat Map</h1>
                    <p className="mt-1 text-[12px] text-[#888ea8]">Live US freight capacity, truck shortages, and spot market temperature by state.</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    {FREIGHT_EQUIPMENT.map((item) => (
                        <button
                            key={item}
                            type="button"
                            onClick={() => setEquipment(item)}
                            className={`rounded-full px-3 py-1 text-[12px] font-semibold ${
                                equipment === item ? 'bg-primary text-white' : 'bg-[#f1f5f9] text-[#475569] dark:bg-[#1b2e4b] dark:text-[#cbd5e1]'
                            }`}
                        >
                            {item}
                        </button>
                    ))}
                    <span className="text-[11px] text-[#64748b]">{snapshot.freshnessLabel}</span>
                    <span className="rounded-full bg-[#ecfdf5] px-2 py-0.5 text-[11px] font-semibold text-[#047857]">Free Public Feeds</span>
                </div>
            </div>

            <div className="mb-3 grid gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
                <Kpi label="Hottest Market" value={snapshot.kpis.hottest ? `${snapshot.kpis.hottest.name} (${snapshot.kpis.hottest.code})` : '—'} hint={snapshot.kpis.hottest ? `Shortage · ${snapshot.kpis.hottest.score.toFixed(1)}/5` : ''} tone="hot" />
                <Kpi label="Tightest Region" value={snapshot.kpis.tightestRegion?.name ?? '—'} hint={snapshot.kpis.tightestRegion ? `${snapshot.kpis.tightestRegion.wow >= 0 ? '+' : ''}${snapshot.kpis.tightestRegion.wow}% WoW` : ''} tone="tight" />
                <Kpi label="Loosest Market" value={snapshot.kpis.loosest ? `${snapshot.kpis.loosest.name} (${snapshot.kpis.loosest.code})` : '—'} hint={snapshot.kpis.loosest ? `Surplus · ${snapshot.kpis.loosest.score.toFixed(1)}/5` : ''} tone="loose" />
                <Kpi label="US Avg Spot Rate" value={formatRpm(snapshot.kpis.usAvgSpotRate)} hint={`${snapshot.equipment} · ${snapshot.kpis.wow != null ? `+$${snapshot.kpis.wow.toFixed(2)} WoW` : ''}`} tone="good" />
            </div>

            <div className="grid gap-3 xl:grid-cols-[minmax(0,1.4fr)_minmax(280px,0.7fr)]">
                <div className="rounded-2xl border border-[#e0e6ed] bg-white p-3 dark:border-[#1b2e4b] dark:bg-[#0e1726]">
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                        <p className="text-[13px] font-bold">U.S. Freight Market Temperature (Capacity & Spot Demand)</p>
                        <div className="flex flex-wrap gap-2 text-[11px] text-[#64748b]">
                            <Legend color="bg-[#e7515a]" label="Hot / Shortage (4.5–5.0)" />
                            <Legend color="bg-[#e2a03f]" label="Tight (3.5–4.4)" />
                            <Legend color="bg-[#00ab55]" label="Balanced (2.5–3.4)" />
                            <Legend color="bg-[#4361ee]" label="Loose / Surplus (<2.5)" />
                        </div>
                    </div>
                    <div className="relative h-[320px] lg:h-[420px]">
                        <UsStateChoroplethMap
                            stateData={stateData}
                            getFillColor={(code, metric) => metric?.fill ?? marketFill(undefined, dark)}
                            selectedState={selected}
                            onSelectState={setSelected}
                            showLabels
                            ariaLabel="Freight market heat map"
                            emptyFill={marketFill(undefined, dark)}
                        />
                        {detail ? (
                            <div className="pointer-events-none absolute bottom-3 left-1/2 z-10 -translate-x-1/2 rounded-lg border border-[#f3d2a2] bg-white px-3 py-1.5 text-center text-[11px] font-semibold text-[#0e1726] shadow-md dark:border-[#92400e] dark:bg-[#0e1726] dark:text-white-light">
                                {detail.code} · {detail.heatLabel} · {formatRpm(detail.avgRpm)}
                                <span className="mt-0.5 block font-medium text-[#64748b]">Selected state</span>
                            </div>
                        ) : null}
                    </div>
                    <p className="mt-2 text-[11px] text-[#94a3b8]">Click a state to inspect capacity, spot rate, and top outbound lanes.</p>
                </div>

                <div className="rounded-2xl border border-[#e0e6ed] bg-white p-3 dark:border-[#1b2e4b] dark:bg-[#0e1726]">
                    {detail ? (
                        <>
                            <p className="text-[11px] font-bold text-[#d97706]">{detail.code}</p>
                            <h2 className="text-[18px] font-bold text-[#0e1726] dark:text-white-light">
                                {detail.name} ({detail.code})
                            </h2>
                            <p className="text-[12px] text-[#d97706]">{detail.heatLabel}</p>
                            <div className="mt-3 grid grid-cols-3 gap-2">
                                <Stat label="Avg Spot" value={formatRpm(detail.avgRpm)} hint={snapshot.equipment} />
                                <Stat label="Freight Balance" value={`${detail.freightBalance ?? 0}%`} hint="Outbound" />
                                <Stat label="Avg Diesel" value={`$${(detail.avgDiesel ?? 0).toFixed(2)}/gal`} hint="EIA / public" />
                            </div>
                            <div className="mt-3">
                                <div className="mb-1 flex items-center justify-between text-[12px]">
                                    <p className="font-bold">4-Week Market Trend</p>
                                    <p className="text-[#059669]">rates vs last month</p>
                                </div>
                                <svg viewBox="0 0 220 64" className="h-16 w-full" aria-hidden>
                                    <polyline
                                        fill="none"
                                        stroke="#d97706"
                                        strokeWidth="2.5"
                                        points={snapshot.trend
                                            .map((point, index) => `${20 + index * 60},${56 - (point.rpm / maxTrend) * 44}`)
                                            .join(' ')}
                                    />
                                </svg>
                            </div>
                            <div className="mt-3">
                                <p className="mb-1 text-[12px] font-bold">Top Outbound Lanes from {detail.code}</p>
                                <ul className="space-y-1.5 text-[12px]">
                                    {snapshot.lanes.map((lane) => (
                                        <li key={`${lane.origin}-${lane.destination}`} className="flex items-center justify-between">
                                            <span>
                                                {lane.origin} → {lane.destination}
                                            </span>
                                            <span className="font-semibold">
                                                {formatRpm(lane.rpm)} · {lane.heatLabel}
                                            </span>
                                        </li>
                                    ))}
                                </ul>
                            </div>
                            <div className="mt-3 grid grid-cols-2 gap-2 text-[12px]">
                                <div>
                                    <p className="mb-1 font-bold">Hot states</p>
                                    <ul className="space-y-1 text-[#64748b]">
                                        {hotStates.map((row) => (
                                            <li key={`hot-${row.code}`}>
                                                {row.code} · {row.score.toFixed(1)}/5
                                            </li>
                                        ))}
                                    </ul>
                                </div>
                                <div>
                                    <p className="mb-1 font-bold">Cold states</p>
                                    <ul className="space-y-1 text-[#64748b]">
                                        {coldStates.map((row) => (
                                            <li key={`cold-${row.code}`}>
                                                {row.code} · {row.score.toFixed(1)}/5
                                            </li>
                                        ))}
                                    </ul>
                                </div>
                            </div>
                            <p className="mt-3 flex items-start gap-1.5 text-[11px] text-[#94a3b8]">
                                <span className="mt-0.5 inline-flex h-3.5 w-3.5 items-center justify-center rounded-full border border-[#cbd5e1] text-[9px]">!</span>
                                {snapshot.footnote}
                            </p>
                        </>
                    ) : null}
                </div>
            </div>
        </div>
    );
}

function Kpi({ label, value, hint, tone }: { label: string; value: string; hint: string; tone: 'hot' | 'tight' | 'loose' | 'good' }) {
    const dot = tone === 'hot' ? 'bg-[#e7515a]' : tone === 'tight' ? 'bg-[#e2a03f]' : tone === 'loose' ? 'bg-[#4361ee]' : 'bg-[#00ab55]';
    return (
        <div className="rounded-xl border border-[#e0e6ed] bg-white p-3 dark:border-[#1b2e4b] dark:bg-[#0e1726]">
            <div className="flex items-start justify-between gap-2">
                <p className="text-[11px] font-semibold text-[#888ea8]">{label}</p>
                <span className={`mt-0.5 h-2.5 w-2.5 rounded-full ${dot}`} />
            </div>
            <p className="mt-1 text-[16px] font-bold text-[#0e1726] dark:text-white-light">{value}</p>
            <p className="text-[11px] text-[#64748b]">{hint}</p>
        </div>
    );
}

function Stat({ label, value, hint }: { label: string; value: string; hint: string }) {
    return (
        <div>
            <p className="text-[10px] font-bold uppercase tracking-wide text-[#888ea8]">{label}</p>
            <p className="text-[14px] font-bold">{value}</p>
            <p className="text-[10px] text-[#64748b]">{hint}</p>
        </div>
    );
}

function Legend({ color, label }: { color: string; label: string }) {
    return (
        <span className="inline-flex items-center gap-1">
            <span className={`h-2 w-2 rounded-full ${color}`} />
            {label}
        </span>
    );
}
