'use client';

import { UsStateChoroplethMap } from '@/components/maps/UsStateChoroplethMap';
import { formatDieselDollars, formatDieselPerGal, formatSignedDiesel, metricForMode, type DieselPriceMode } from '@/lib/fuel/diesel-price-math';
import {
    fillForState,
    formatAsOfDate,
    legendItems,
    rankedStates,
    type RankedDieselState,
} from '@/lib/fuel/diesel-price-view';
import type { DieselPriceSnapshot, StateDieselPriceRow } from '@/lib/fuel/state-diesel-types';
import { US_STATE_DISPLAY_NAMES } from '@/lib/maps/us-state-labels';
import Link from 'next/link';
import { useEffect, useMemo, useState, type MouseEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

type DieselPriceMapTabProps = {
    snapshot: DieselPriceSnapshot;
};

type HoverState = {
    code: string;
    x: number;
    y: number;
};

export function DieselPriceMapTab({ snapshot }: DieselPriceMapTabProps) {
    const [mode, setMode] = useState<DieselPriceMode>('pump');
    const [selected, setSelected] = useState<string | null>(null);
    const [hover, setHover] = useState<HoverState | null>(null);
    const [narrow, setNarrow] = useState(false);

    useEffect(() => {
        const media = window.matchMedia('(max-width: 1023px)');
        const listener = () => setNarrow(media.matches);
        listener();
        media.addEventListener('change', listener);
        return () => media.removeEventListener('change', listener);
    }, []);

    const legend = useMemo(() => legendItems(snapshot, mode), [snapshot, mode]);
    const lowest = useMemo(() => rankedStates(snapshot, mode, 'low'), [snapshot, mode]);
    const highest = useMemo(() => rankedStates(snapshot, mode, 'high'), [snapshot, mode]);
    const selectedRow = snapshot.states.find((row) => row.stateCode === selected) ?? null;
    const nationalMetric = metricForMode(snapshot.national.pumpPrice, snapshot.national.netAfterIfta, mode);
    const cheapest = lowest[0];
    const dearest = highest[0];

    function onHoverState(code: string | null, event?: MouseEvent<SVGPathElement>) {
        if (narrow || !code || !event) {
            setHover(null);
            return;
        }
        const bounds = event.currentTarget.ownerSVGElement?.getBoundingClientRect();
        if (!bounds) {
            return;
        }
        setHover({ code, x: event.clientX - bounds.left, y: event.clientY - bounds.top });
    }

    return (
        <div data-testid="diesel-price-map">
            <div className="hidden gap-4 lg:grid lg:grid-cols-3">
                <KpiCard accent="#4361ee" label="US National Average" value={formatDieselPerGal(nationalMetric)} detail={nationalDetail(snapshot)} />
                {cheapest ? (
                    <KpiCard
                        accent="#00ab55"
                        label="Cheapest State (Today)"
                        value={`${cheapest.name} (${cheapest.stateCode}) · ${formatDieselPerGal(cheapest.price, kpiDigits(cheapest.price))}`}
                        detail={deltaDetail(cheapest.vsNational, 'below')}
                    />
                ) : null}
                {dearest ? (
                    <KpiCard
                        accent="#e7515a"
                        label="Highest State (Today)"
                        value={`${dearest.name} (${dearest.stateCode}) · ${formatDieselPerGal(dearest.price, 3)}`}
                        detail={deltaDetail(dearest.vsNational, 'above')}
                    />
                ) : null}
            </div>

            <div className="lg:hidden">
                <div className="relative flex h-11 items-center overflow-hidden rounded-lg bg-white px-4 shadow-[0_1px_3px_rgba(14,23,38,0.06)] dark:bg-black">
                    <span className="absolute bottom-0 left-0 top-0 w-1 rounded-[2px] bg-primary" />
                    <p className="text-[13px] font-semibold text-[#888ea8]">US National Avg:</p>
                    <p className="ml-2 text-[15px] font-bold text-[#0e1726] dark:text-white-light">{`$${nationalMetric.toFixed(3)}/gal`}</p>
                    <p className={`ml-auto text-[12px] font-bold ${weekTone(snapshot.nationalWeekChange)}`}>{weekCompact(snapshot.nationalWeekChange)}</p>
                </div>
                <ModeToggle mode={mode} onChange={setMode} compact className="mt-2.5" />
            </div>

            <section className="mt-2.5 overflow-hidden rounded-lg bg-white shadow-[0_1px_3px_rgba(14,23,38,0.06)] dark:bg-black lg:mt-5 lg:rounded-md lg:shadow-[0_4px_6px_rgba(14,23,38,0.05),0_1px_1.5px_rgba(14,23,38,0.06)] xl:h-[740px]">
                <div className="hidden min-h-[60px] flex-wrap items-center gap-x-[46px] gap-y-2 border-b border-[#e0e6ed] px-5 py-3 dark:border-[#1b2e4b] lg:flex xl:h-[60px] xl:flex-nowrap xl:py-0">
                    <h2 className="shrink-0 whitespace-nowrap text-[16px] font-bold leading-[22px] text-[#0e1726] dark:text-white-light">US Average Diesel Prices by State</h2>
                    <ModeToggle mode={mode} onChange={setMode} />
                    <DesktopLegend legend={legend} />
                </div>
                <div className="grid gap-4 p-2 pb-[15px] lg:p-5 xl:grid-cols-[minmax(0,1fr)_260px] xl:gap-[17px]">
                    <div className="relative overflow-hidden rounded-md bg-white dark:bg-[#0e1726]/40 lg:h-auto lg:rounded-lg lg:border lg:border-[#eef2f6] lg:bg-[#f8fafc] xl:h-[600px] xl:bg-[#f8fafc]">
                        <div className="h-[206px] rounded-md bg-[#f8fafc] p-1 dark:bg-[#0e1726]/40 lg:h-[280px] lg:rounded-none lg:bg-transparent lg:p-0 xl:absolute xl:left-[13.4px] xl:top-[51.8px] xl:h-[483.6px] xl:w-[calc(100%-28.6px)] xl:p-0">
                            <UsStateChoroplethMap
                                stateData={stateData(snapshot, mode)}
                                getFillColor={(code) => fillForState(snapshot, code, mode)}
                                selectedState={selected}
                                onSelectState={setSelected}
                                onHoverState={onHoverState}
                                showLabels={!narrow}
                                ariaLabel="United States diesel price map"
                            />
                        </div>
                        {!narrow && hover ? <DesktopTooltip snapshot={snapshot} mode={mode} hover={hover} /> : null}
                        <div className="mt-[15px] flex flex-wrap items-center justify-center gap-x-3 gap-y-1 px-2 lg:hidden">
                            <LegendSwatch color="#00ab55" label={legend.cheap} compact />
                            <LegendSwatch color="#a3d977" label={legend.belowMobile} compact />
                            <LegendSwatch color="#e2a03f" label={legend.midMobile} compact />
                            <LegendSwatch color="#e7515a" label={legend.high} compact />
                        </div>
                        <p className="mt-2 text-center text-[11px] font-normal leading-[15px] text-[#888ea8] lg:hidden">Tap any state to see price details</p>
                    </div>
                    <div className="hidden gap-4 lg:grid lg:grid-cols-2 xl:grid-cols-1">
                        <RankList title="Top 5 Lowest Diesel Prices" tone="low" rows={lowest} selected={selected} onSelect={setSelected} />
                        <RankList title="Top 5 Highest Diesel Prices" tone="high" rows={highest} selected={selected} onSelect={setSelected} />
                    </div>
                </div>
            </section>

            <p className="mt-[14px] flex items-start gap-1.5 text-[11px] font-normal leading-snug text-[#888ea8] dark:text-[#a0a8c0]">
                <NoteIcon />
                Daily state retail diesel averages via OilPriceAPI (AAA state data); US national average via EIA weekly survey. Actual fuel-card discounts vary by station.
            </p>

            {narrow && selectedRow ? (
                <StateBottomSheet row={selectedRow} snapshot={snapshot} mode={mode} onClose={() => setSelected(null)} />
            ) : null}
        </div>
    );
}

function kpiDigits(price: number) {
    return Math.round(price * 1000) % 10 === 0 ? 2 : 3;
}

function stateData(snapshot: DieselPriceSnapshot, mode: DieselPriceMode) {
    return Object.fromEntries(
        snapshot.states.map((row) => [row.stateCode, { value: metricForMode(row.pumpPrice, row.netAfterIfta, mode) }]),
    );
}

function nationalDetail(snapshot: DieselPriceSnapshot) {
    const change = snapshot.nationalWeekChange;
    return (
        <span>
            EIA Weekly · <span className={`font-bold ${weekTone(change)}`}>{change == null ? '—' : formatSignedDiesel(change, 3)}</span> vs last week
        </span>
    );
}

function deltaDetail(delta: number, word: 'below' | 'above') {
    const positive = delta >= 0;
    return (
        <span>
            <span className={`font-bold ${positive ? 'text-[#e7515a]' : 'text-[#00ab55]'}`}>{formatSignedDiesel(delta, 3)}</span>{' '}
            {word === 'below' && delta < 0 ? 'below national avg' : 'above national avg'}
        </span>
    );
}

function weekTone(change: number | null) {
    if (change == null || change === 0) {
        return 'text-[#888ea8]';
    }
    return change < 0 ? 'text-[#00ab55]' : 'text-[#e7515a]';
}

function weekCompact(change: number | null) {
    if (change == null) {
        return '—';
    }
    return `${formatSignedDiesel(change, 2)} wk`;
}

function KpiCard({ accent, label, value, detail }: { accent: string; label: string; value: string; detail: ReactNode }) {
    return (
        <article className="relative min-h-[104px] overflow-hidden rounded-md bg-white px-5 py-4 shadow-[0_4px_6px_rgba(14,23,38,0.05),0_1px_1.5px_rgba(14,23,38,0.06)] dark:bg-black xl:h-[104px]">
            <span className="absolute bottom-0 left-0 top-0 w-1 rounded-[2px]" style={{ backgroundColor: accent }} />
            <p className="text-[13px] font-semibold text-[#888ea8]">{label}</p>
            <p className="mt-1 text-[16px] font-bold leading-tight text-[#0e1726] dark:text-white-light xl:truncate xl:text-[24px] xl:leading-[33px]">{value}</p>
            <p className="mt-3 text-[12px] text-[#888ea8]">{detail}</p>
        </article>
    );
}

function ModeToggle({ mode, onChange, compact = false, className = '' }: { mode: DieselPriceMode; onChange: (mode: DieselPriceMode) => void; compact?: boolean; className?: string }) {
    return (
        <div className={`${compact ? 'grid h-[38px] grid-cols-2 rounded-lg bg-[#e9ecef] p-[3px] dark:bg-[#1b2e4b]' : 'flex h-8 w-[236px] rounded-md bg-[#f1f2f3] p-[3px] dark:bg-[#1b2e4b]'} ${className}`}>
            <button
                type="button"
                className={`rounded-[5px] text-center font-bold ${compact ? 'rounded-[6px] text-[13px]' : 'w-[96px] text-[12px]'} ${mode === 'pump' ? 'border border-[#e0e6ed] bg-white text-primary dark:border-[#253b5c] dark:bg-[#0e1726]' : 'font-semibold text-[#888ea8]'}`}
                aria-pressed={mode === 'pump'}
                onClick={() => onChange('pump')}
            >
                {compact ? 'Pump' : 'Pump Price'}
            </button>
            <button
                type="button"
                className={`rounded-[5px] text-center ${compact ? 'rounded-[6px] text-[13px]' : 'flex-1 text-[12px]'} ${mode === 'net' ? 'border border-[#e0e6ed] bg-white font-bold text-primary dark:border-[#253b5c] dark:bg-[#0e1726]' : 'font-semibold text-[#888ea8]'}`}
                aria-pressed={mode === 'net'}
                onClick={() => onChange('net')}
            >
                {compact ? 'Net After IFTA' : 'Net After IFTA Tax'}
            </button>
        </div>
    );
}

function DesktopLegend({ legend }: { legend: ReturnType<typeof legendItems> }) {
    return (
        <div className="ml-auto flex items-center gap-[14px] text-[12px] font-semibold text-[#515365] dark:text-[#a0a8c0]">
            <LegendSwatch color="#00ab55" label={legend.cheap} />
            <LegendSwatch color="#a3d977" label={legend.below} />
            <LegendSwatch color="#e2a03f" label={legend.mid} />
            <LegendSwatch color="#e7515a" label={legend.high} />
            <span className="inline-flex items-center gap-1.5">
                <img src="/assets/images/fuel/diesel-national-avg-marker.svg" alt="" width={12} height={12} className="h-3 w-3 dark:invert" />
                {legend.national}
            </span>
        </div>
    );
}

function LegendSwatch({ color, label, compact = false }: { color: string; label: string; compact?: boolean }) {
    return (
        <span className={`inline-flex items-center gap-1.5 font-semibold text-[#515365] dark:text-[#a0a8c0] ${compact ? 'text-[11px]' : 'text-[12px]'}`}>
            <span className={`inline-block rounded-[3px] ${compact ? 'h-2.5 w-2.5' : 'h-3 w-3'}`} style={{ backgroundColor: color }} />
            {label}
        </span>
    );
}

function RankList({
    title,
    tone,
    rows,
    selected,
    onSelect,
}: {
    title: string;
    tone: 'low' | 'high';
    rows: RankedDieselState[];
    selected: string | null;
    onSelect: (code: string) => void;
}) {
    const color = tone === 'low' ? '#00ab55' : '#e7515a';
    return (
        <div className="h-[280px] rounded-lg border border-[#eef2f6] bg-[#f8fafc] px-[13px] py-2.5 dark:border-[#1b2e4b] dark:bg-[#0e1726]/40">
            <p className="flex items-center gap-2 text-[13px] font-bold text-[#0e1726] dark:text-white-light">
                <span className="h-2 w-2 rounded" style={{ backgroundColor: color }} />
                {title}
            </p>
            <ol className="mt-2">
                {rows.map((row, index) => (
                    <li key={row.stateCode} className={index === 0 ? '' : 'mt-2 border-t border-[#eef2f6] pt-2 dark:border-[#1b2e4b]'}>
                        <button type="button" className="grid w-full grid-cols-[24px_1fr_auto] items-start gap-2 text-left" onClick={() => onSelect(row.stateCode)}>
                            <span className="grid h-6 w-6 place-items-center rounded-full text-[11px] font-bold" style={{ backgroundColor: `${color}26`, color }}>
                                {row.rank}
                            </span>
                            <span>
                                <span className={`block text-[13px] font-semibold ${selected === row.stateCode ? 'text-primary' : 'text-[#0e1726] dark:text-white-light'}`}>
                                    {row.name} ({row.stateCode})
                                </span>
                                <span className="block text-[11px] font-semibold" style={{ color }}>
                                    {formatSignedDiesel(row.vsNational, 3)} vs US avg
                                </span>
                            </span>
                            <span className="text-[13px] font-bold text-[#0e1726] dark:text-white-light">{formatDieselDollars(row.price, 3)}</span>
                        </button>
                    </li>
                ))}
            </ol>
        </div>
    );
}

function DesktopTooltip({ snapshot, mode, hover }: { snapshot: DieselPriceSnapshot; mode: DieselPriceMode; hover: HoverState }) {
    const row = snapshot.states.find((item) => item.stateCode === hover.code);
    if (!row) {
        return null;
    }
    const fill = fillForState(snapshot, row.stateCode, mode);
    const national = metricForMode(snapshot.national.pumpPrice, snapshot.national.netAfterIfta, mode);
    const price = metricForMode(row.pumpPrice, row.netAfterIfta, mode);
    const delta = price - national;
    return (
        <div
            className="pointer-events-none absolute z-20 h-[176px] w-[262px] rounded-lg border border-primary bg-white px-[13px] py-2.5 shadow-[0_6px_18px_rgba(14,23,38,0.14)] dark:bg-[#0e1726]"
            style={{ left: Math.min(Math.max(hover.x + 12, 8), 540), top: Math.min(Math.max(hover.y - 40, 8), 400) }}
            role="tooltip"
        >
            <div className="flex items-center justify-between">
                <p className="flex items-center gap-2 text-[14px] font-bold text-[#0e1726] dark:text-white-light">
                    <span className="h-2.5 w-2.5 rounded-[3px]" style={{ backgroundColor: fill }} />
                    {US_STATE_DISPLAY_NAMES[row.stateCode]} ({row.stateCode})
                </p>
                <p className="text-[11px] font-semibold text-[#888ea8]">{formatAsOfDate(row.asOfDate)}</p>
            </div>
            <div className="my-2 h-px bg-[#eef2f6]" />
            <TooltipRow label="Avg Diesel" value={formatDieselPerGal(row.pumpPrice, 2)} emphasis />
            <TooltipRow label="vs US Avg" value={`${formatSignedDiesel(delta, 3)} vs US avg`} tone={delta < 0 ? 'good' : 'bad'} />
            <TooltipRow label="7-Day Change" value={row.change7d == null ? '—' : formatSignedDiesel(row.change7d, 2)} tone={(row.change7d ?? 0) < 0 ? 'good' : 'bad'} />
            <TooltipRow label="IFTA Diesel Tax" value={formatDieselPerGal(row.iftaTaxRate, 3)} />
            <TooltipRow label="Est. Net After Tax" value={formatDieselPerGal(row.netAfterIfta, 3)} tone="primary" emphasis />
        </div>
    );
}

function TooltipRow({ label, value, tone, emphasis = false }: { label: string; value: string; tone?: 'good' | 'bad' | 'primary'; emphasis?: boolean }) {
    const color = tone === 'good' ? 'text-[#00ab55]' : tone === 'bad' ? 'text-[#e7515a]' : tone === 'primary' ? 'text-primary' : 'text-[#0e1726] dark:text-white-light';
    return (
        <div className="mt-1.5 flex items-center justify-between gap-3 text-[12px]">
            <span className="font-normal text-[#888ea8]">{label}</span>
            <span className={`${emphasis ? 'text-[13px] font-bold' : 'font-semibold'} ${color}`}>{value}</span>
        </div>
    );
}

function StateBottomSheet({
    row,
    snapshot,
    mode,
    onClose,
}: {
    row: StateDieselPriceRow;
    snapshot: DieselPriceSnapshot;
    mode: DieselPriceMode;
    onClose: () => void;
}) {
    const national = metricForMode(snapshot.national.pumpPrice, snapshot.national.netAfterIfta, mode);
    const price = metricForMode(row.pumpPrice, row.netAfterIfta, mode);
    const delta = price - national;
    const fill = fillForState(snapshot, row.stateCode, mode);
    const [mounted, setMounted] = useState(false);
    useEffect(() => {
        setMounted(true);
    }, []);
    if (!mounted) {
        return null;
    }
    return createPortal(
        <div className="fixed inset-x-0 bottom-0 z-[80] rounded-t-[20px] bg-white px-5 pb-10 pt-2.5 shadow-[0_-4px_9px_rgba(14,23,38,0.12)] dark:bg-[#0e1726]" role="dialog" aria-label={`${US_STATE_DISPLAY_NAMES[row.stateCode]} diesel prices`}>
            <button type="button" className="mx-auto mb-3 block h-[5px] w-12 rounded-[3px] bg-[#d1d5db]" aria-label="Close state details" onClick={onClose} />
            <div className="flex items-start gap-3">
                <span className="grid h-10 w-10 place-items-center rounded-lg text-[14px] font-extrabold text-[#1e293b]" style={{ backgroundColor: fill }}>
                    {row.stateCode}
                </span>
                <div className="min-w-0 flex-1">
                    <p className="text-[17px] font-bold text-[#0e1726] dark:text-white-light">
                        {US_STATE_DISPLAY_NAMES[row.stateCode]} ({row.stateCode})
                    </p>
                    <p className="text-[12px] text-[#888ea8]">Data: {formatAsOfDate(row.asOfDate)}</p>
                </div>
                <span className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${delta < 0 ? 'bg-[#00ab5524] text-[#00ab55]' : 'bg-[#e7515a24] text-[#e7515a]'}`}>
                    {formatSignedDiesel(delta, 2)} vs US Avg
                </span>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3">
                <MetricTile label="State Avg Diesel" value={formatDieselPerGal(row.pumpPrice, 2)} />
                <MetricTile label="7-Day Change" value={row.change7d == null ? '—' : `${formatSignedDiesel(row.change7d, 2)} / gal`} tone={(row.change7d ?? 0) < 0 ? 'good' : 'bad'} />
                <MetricTile label="IFTA Tax Rate" value={formatDieselPerGal(row.iftaTaxRate, 3)} />
                <MetricTile label="Net After IFTA" value={formatDieselPerGal(row.netAfterIfta, 3)} tone="primary" />
            </div>
            <Link href="/ifta/map-helper" className="mt-5 block text-center text-[13px] font-bold text-primary">
                Open Smart IFTA Map Helper
            </Link>
            <Link href="/fuel/route-compare" className="mt-2 block text-center text-[13px] font-bold text-primary">
                Use in Pre-Trip Fuel Optimizer →
            </Link>
        </div>,
        document.body,
    );
}

function MetricTile({ label, value, tone }: { label: string; value: string; tone?: 'good' | 'bad' | 'primary' }) {
    const color = tone === 'good' ? 'text-[#00ab55]' : tone === 'bad' ? 'text-[#e7515a]' : tone === 'primary' ? 'text-primary' : 'text-[#0e1726] dark:text-white-light';
    return (
        <div className="h-16 rounded-lg border border-[#eef2f6] bg-[#f8fafc] px-3 py-2 dark:border-[#1b2e4b] dark:bg-[#060818]">
            <p className="text-[12px] font-semibold text-[#888ea8]">{label}</p>
            <p className={`mt-1 text-[17px] font-bold ${color}`}>{value}</p>
        </div>
    );
}

function NoteIcon() {
    return (
        <span className="relative mt-px inline-flex h-[14px] w-[14px] shrink-0 items-center justify-center">
            <img src="/assets/images/fuel/diesel-note.svg" alt="" width={14} height={14} className="absolute inset-0 h-[14px] w-[14px]" />
            <span className="relative text-[10px] font-bold leading-none text-[#888ea8]">!</span>
        </span>
    );
}
