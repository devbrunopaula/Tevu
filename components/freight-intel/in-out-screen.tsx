'use client';

import { UsStateChoroplethMap } from '@/components/maps/UsStateChoroplethMap';
import { formatRpm } from '@/lib/freight-intel/format';
import { buildInOutSnapshot, inOutFill } from '@/lib/freight-intel/in-out';
import type { FreightIntelLoad, InOutSnapshot } from '@/lib/freight-intel/types';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';

type InOutScreenProps = {
    initial: InOutSnapshot;
    loads: FreightIntelLoad[];
    cpm: number;
    targetRpm: number;
};

export function InOutScreen({ initial, loads, cpm, targetRpm }: InOutScreenProps) {
    const [selected, setSelected] = useState<string | null>(initial.selected?.code ?? null);
    const [dark, setDark] = useState(false);
    const [sortKey, setSortKey] = useState<'code' | 'inbound' | 'bail'>('bail');
    const [offeredRate, setOfferedRate] = useState('3.600');
    const [loadedMiles, setLoadedMiles] = useState('1000');

    useEffect(() => {
        const sync = () => setDark(document.body.classList.contains('dark') || document.documentElement.classList.contains('dark'));
        sync();
        const observer = new MutationObserver(sync);
        observer.observe(document.body, { attributes: true, attributeFilter: ['class'] });
        observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
        return () => observer.disconnect();
    }, []);

    const snapshot = useMemo(
        () => buildInOutSnapshot({ companyName: initial.companyName, loads, selectedState: selected, cpm, targetRpm }),
        [cpm, initial.companyName, loads, selected, targetRpm],
    );

    const stateData = useMemo(() => {
        const next: Record<string, { value: number | null; fill?: string }> = {};
        for (const row of snapshot.states) {
            next[row.code] = { value: row.trueInboundRpm, fill: inOutFill(row.tone, dark) };
        }
        return next;
    }, [dark, snapshot.states]);

    const table = [...snapshot.states].sort((left, right) => {
        if (sortKey === 'inbound') return (right.trueInboundRpm ?? 0) - (left.trueInboundRpm ?? 0);
        if (sortKey === 'bail') return right.bailOutRate - left.bailOutRate;
        return left.code.localeCompare(right.code);
    });

    const detail = snapshot.selected;
    const offered = Number(offeredRate.replace(/[^0-9.]/g, '')) || 0;
    const milesIn = Number(loadedMiles.replace(/[^0-9.]/g, '')) || 0;
    const exitDh = detail?.avgExitDeadhead ?? 0;
    const afterDh = milesIn + exitDh > 0 ? (offered * milesIn) / (milesIn + exitDh) : offered;

    return (
        <div data-testid="freight-intel-in-out" className="pt-2.5">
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
                    <h1 className="tevu-page-title">In & Out States</h1>
                    <p className="mt-1 text-[12px] text-[#888ea8]">See which states pay on the way in, and which ones trap you on the way out.</p>
                </div>
                <Link href="/settings/costs" className="text-[12px] font-semibold text-[#64748b] hover:text-primary">
                    CPM {formatRpm(cpm)} ›
                </Link>
            </div>

            {snapshot.empty ? (
                <div className="mb-3 rounded-xl border border-[#fde68a] bg-[#fffbeb] p-3 text-[13px] text-[#92400e] dark:border-[#92400e] dark:bg-[#451a03] dark:text-[#fde68a]">
                    {snapshot.emptyMessage}
                </div>
            ) : null}

            <div className="mb-3 grid gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
                <Kpi label="Best Round-Trip State" value={snapshot.kpis.bestInbound ? `${snapshot.kpis.bestInbound.name} (${snapshot.kpis.bestInbound.code})` : '—'} hint={snapshot.kpis.bestInbound ? `${formatRpm(snapshot.kpis.bestInbound.rpm)} blended` : 'Need more loads'} tone="good" />
                <Kpi label="Highest Bail-Out State" value={snapshot.kpis.highestBailOut ? `${snapshot.kpis.highestBailOut.name} (${snapshot.kpis.highestBailOut.code})` : '—'} hint={snapshot.kpis.highestBailOut ? `${snapshot.kpis.highestBailOut.rate}% bail-out · ${snapshot.kpis.highestBailOut.exitDh} mi DH` : 'Need more loads'} tone="warn" />
                <Kpi label="Fleet Avg Exit DH" value={`${snapshot.kpis.fleetAvgExitDh} mi`} hint={`Across ${snapshot.states.filter((row) => row.dropCount > 0).length} states`} tone="info" />
                <Kpi label="Trap States Flagged" value={`${snapshot.kpis.trapStates.length} States`} hint={snapshot.kpis.trapStates.join(', ') || 'None'} tone="bad" />
            </div>

            <div className="grid gap-3 xl:grid-cols-[minmax(0,1.4fr)_minmax(280px,0.7fr)]">
                <div className="rounded-2xl border border-[#e0e6ed] bg-white p-3 dark:border-[#1b2e4b] dark:bg-[#0e1726]">
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                        <p className="text-[13px] font-bold text-[#0e1726] dark:text-white-light">Inbound vs. Outbound State Score (With Exit Deadhead)</p>
                        <div className="flex flex-wrap gap-2 text-[11px] text-[#64748b]">
                            <Legend color="bg-[#00ab55]" label="Worth Entering" />
                            <Legend color="bg-[#e2a03f]" label="Trap Risk (Need Premium)" />
                            <Legend color="bg-[#e7515a]" label="Avoid / Dead Zone" />
                            <Legend color="bg-[#e0e6ed]" label="No Data" />
                        </div>
                    </div>
                    <div className="relative h-[320px] lg:h-[420px]">
                        <UsStateChoroplethMap
                            stateData={stateData}
                            getFillColor={(code, metric) => metric?.fill ?? inOutFill('empty', dark)}
                            selectedState={selected}
                            onSelectState={setSelected}
                            showLabels
                            ariaLabel="In and out state map"
                            emptyFill={inOutFill('empty', dark)}
                        />
                        {detail ? (
                            <div className="pointer-events-none absolute bottom-3 left-1/2 z-10 -translate-x-1/2 rounded-lg border border-[#f3d2a2] bg-white px-3 py-1.5 text-[11px] font-semibold text-[#0e1726] shadow-md dark:border-[#92400e] dark:bg-[#0e1726] dark:text-white-light">
                                {detail.code} · True Inbound {formatRpm(detail.trueInboundRpm)}
                                <span className="mt-0.5 block font-medium text-[#64748b]">
                                    {detail.bailOutRate}% Bail-Out · exit DH to {detail.code}
                                </span>
                            </div>
                        ) : null}
                    </div>
                    <p className="mt-2 text-[11px] text-[#94a3b8]">Click a state to inspect inbound rate, exit deadhead, and bail-out rate.</p>
                </div>

                <div className="rounded-2xl border border-[#e0e6ed] bg-white p-3 dark:border-[#1b2e4b] dark:bg-[#0e1726]">
                    {detail ? (
                        <>
                            <p className="text-[11px] font-bold text-primary">{detail.code}</p>
                            <h2 className="text-[18px] font-bold text-[#0e1726] dark:text-white-light">
                                {detail.name} ({detail.code})
                            </h2>
                            <p className="text-[12px] text-[#d97706]">{detail.trapLabel}</p>
                            <div className="mt-3 grid grid-cols-2 gap-2">
                                <Stat label="Paper Inbound" value={formatRpm(detail.paperInboundRpm)} hint="Loaded miles only" />
                                <Stat label="True Inbound (w/ DH)" value={formatRpm(detail.trueInboundRpm)} hint={`After ${detail.avgExitDeadhead} mi exit DH`} />
                                <Stat label="Bail-Out Rate" value={`${detail.bailOutRate}%`} hint="Mostly leave the state" />
                                <Stat label="Avg Exit DH" value={`${detail.avgExitDeadhead} mi`} hint="Charged to the drop state" />
                            </div>
                            {snapshot.minInboundRateNeeded != null ? (
                                <div className="mt-3 rounded-xl bg-[#fff7ed] p-3 text-[12px] text-[#9a3412] dark:bg-[#431407] dark:text-[#fdba74]">
                                    <p className="font-bold">Minimum Inbound Rate Needed</p>
                                    <p className="mt-1">
                                        Need at least {formatRpm(snapshot.minInboundRateNeeded)} inbound into {detail.code} to clear your {formatRpm(targetRpm)} target after {detail.avgExitDeadhead} mi exit DH.
                                    </p>
                                </div>
                            ) : null}
                            <div className="mt-3 rounded-xl border border-[#e0e6ed] p-3 dark:border-[#1b2e4b]">
                                <p className="text-[13px] font-bold text-[#0e1726] dark:text-white-light">Should I Take This Load In?</p>
                                <div className="mt-2 grid grid-cols-2 gap-2">
                                    <label className="block">
                                        <span className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-[#888ea8]">Offered Rate</span>
                                        <input
                                            value={offeredRate}
                                            inputMode="decimal"
                                            onChange={(event) => setOfferedRate(event.target.value)}
                                            className="form-input h-9 w-full rounded-lg text-[13px] font-semibold"
                                        />
                                    </label>
                                    <label className="block">
                                        <span className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-[#888ea8]">Loaded Mi</span>
                                        <input
                                            value={loadedMiles}
                                            inputMode="decimal"
                                            onChange={(event) => setLoadedMiles(event.target.value)}
                                            className="form-input h-9 w-full rounded-lg text-[13px] font-semibold"
                                        />
                                    </label>
                                </div>
                                <p className={`mt-2 text-[12px] font-semibold ${afterDh >= targetRpm ? 'text-[#059669]' : 'text-[#d97706]'}`}>
                                    Marginal · {formatRpm(afterDh)} after DH
                                </p>
                            </div>
                            <p className="mt-3 text-[11px] text-[#94a3b8]">
                                Exit deadhead is charged to the drop state, not the rescue pickup state. Keeping {detail.code}&apos;s outbound score clean.
                            </p>
                        </>
                    ) : (
                        <p className="text-[13px] text-[#64748b]">Select a state to inspect inbound and exit costs.</p>
                    )}
                </div>
            </div>

            <div className="mt-3 overflow-x-auto rounded-2xl border border-[#e0e6ed] bg-white dark:border-[#1b2e4b] dark:bg-[#0e1726]">
                <div className="flex items-center justify-between px-3 py-2">
                    <p className="text-[13px] font-bold">State In & Out</p>
                    <div className="flex gap-2 text-[11px]">
                        <button type="button" className="font-semibold text-primary" onClick={() => setSortKey('code')}>
                            State
                        </button>
                        <button type="button" className="font-semibold text-primary" onClick={() => setSortKey('inbound')}>
                            True inbound
                        </button>
                        <button type="button" className="font-semibold text-primary" onClick={() => setSortKey('bail')}>
                            Bail-out
                        </button>
                    </div>
                </div>
                <table className="min-w-full text-left text-[12px]">
                    <thead className="bg-[#f8fafc] text-[#64748b] dark:bg-[#111827]">
                        <tr>
                            <th className="px-3 py-2">State</th>
                            <th className="px-3 py-2">Paper inbound</th>
                            <th className="px-3 py-2">True inbound</th>
                            <th className="px-3 py-2">Outbound</th>
                            <th className="px-3 py-2">Exit DH</th>
                            <th className="px-3 py-2">Bail-out</th>
                        </tr>
                    </thead>
                    <tbody>
                        {table.map((row) => (
                            <tr key={row.code} className="cursor-pointer border-t border-[#e0e6ed] dark:border-[#1b2e4b]" onClick={() => setSelected(row.code)}>
                                <td className="px-3 py-2 font-semibold">
                                    {row.name} ({row.code})
                                </td>
                                <td className="px-3 py-2">{formatRpm(row.paperInboundRpm)}</td>
                                <td className="px-3 py-2">{formatRpm(row.trueInboundRpm)}</td>
                                <td className="px-3 py-2">{formatRpm(row.outboundRpm)}</td>
                                <td className="px-3 py-2">{row.avgExitDeadhead} mi</td>
                                <td className="px-3 py-2">{row.bailOutRate}%</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
    );
}

function Kpi({ label, value, hint, tone }: { label: string; value: string; hint: string; tone: 'good' | 'warn' | 'info' | 'bad' }) {
    const dot = tone === 'good' ? 'bg-[#00ab55]' : tone === 'warn' ? 'bg-[#e2a03f]' : tone === 'bad' ? 'bg-[#e7515a]' : 'bg-[#4361ee]';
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
        <div className="rounded-lg bg-[#f8fafc] p-2 dark:bg-[#111827]">
            <p className="text-[10px] font-bold uppercase tracking-wide text-[#888ea8]">{label}</p>
            <p className="text-[15px] font-bold text-[#0e1726] dark:text-white-light">{value}</p>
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
