'use client';

import IconCamera from '@/components/icon/icon-camera';
import { RouteMapLoader } from '@/components/freight-intel/route-map-loader';
import { exitBaseline } from '@/lib/freight-intel/baselines';
import { calculateLoad, parseCalculatorNumber } from '@/lib/freight-intel/calculator';
import { formatMiles, formatMoney, formatRpm, parseCityState } from '@/lib/freight-intel/format';
import { freightIntelInOutHref } from '@/lib/freight-intel/navigation';
import type { FreightRoute } from '@/lib/freight-intel/routing';
import type { CalculatorInput, CalculatorResult, CostRates, FreightIntelLoad, InOutStateRow } from '@/lib/freight-intel/types';
import { toast } from '@/lib/ui/toast';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';

type CalculatorScreenProps = {
    rates: CostRates;
    loads: FreightIntelLoad[];
    inOutStates: InOutStateRow[];
    initialDeadheadFrom?: string | null;
};

const VERDICT_HERO: Record<CalculatorResult['verdict'], string> = {
    good: 'bg-gradient-to-br from-[#059669] to-[#047857]',
    borderline: 'bg-gradient-to-br from-[#D97706] to-[#B45309]',
    pass: 'bg-gradient-to-br from-[#B91C1C] to-[#7F1D1D]',
};

const WHY_BOX: Record<CalculatorResult['verdict'], string> = {
    good: 'border-[#bbf7d0] bg-[#f0fdf4] text-[#14532d] dark:border-[#14532d] dark:bg-[#052e16] dark:text-[#bbf7d0]',
    borderline: 'border-[#fde68a] bg-[#fffbeb] text-[#92400e] dark:border-[#92400e] dark:bg-[#451a03] dark:text-[#fde68a]',
    pass: 'border-[#fecaca] bg-[#fef2f2] text-[#7f1d1d] dark:border-[#7f1d1d] dark:bg-[#450a0a] dark:text-[#fecaca]',
};

function Field({
    label,
    value,
    onChange,
    inputMode,
    placeholder,
}: {
    label: string;
    value: string;
    onChange: (value: string) => void;
    inputMode?: 'decimal' | 'text';
    placeholder: string;
}) {
    return (
        <label className="block min-w-0">
            <span className="mb-0.5 block text-[10px] font-bold uppercase tracking-wide text-[#888ea8] lg:mb-1">{label}</span>
            <input
                value={value}
                placeholder={placeholder}
                inputMode={inputMode}
                onChange={(event) => onChange(event.target.value)}
                className="form-input h-9 w-full rounded-lg border-[#e0e6ed] bg-[#f8fafc] text-[13px] font-semibold text-[#0e1726] placeholder:font-medium placeholder:text-[#94a3b8] dark:border-[#1b2e4b] dark:bg-[#0e1726] dark:text-white-light"
            />
        </label>
    );
}

function CostBar({ result }: { result: CalculatorResult | null }) {
    if (!result) {
        return (
            <div>
                <div className="mb-1.5 flex items-center justify-between text-[12px] font-semibold">
                    <span className="text-[#0e1726] dark:text-white-light">Offer —</span>
                    <span className="text-[#64748b]">Total Cost —</span>
                </div>
                <div className="h-2.5 rounded-full bg-[#e2e8f0] dark:bg-[#1b2e4b]" />
                <div className="mt-1.5 grid grid-cols-3 gap-2 text-[11px]">
                    <div>
                        <p className="flex items-center gap-1 text-[#64748b]">
                            <span className="h-2 w-2 rounded-full bg-[#2563eb]" /> Fuel
                        </p>
                        <p className="font-bold text-[#94a3b8]">—</p>
                    </div>
                    <div>
                        <p className="flex items-center gap-1 text-[#64748b]">
                            <span className="h-2 w-2 rounded-full bg-[#0f172a]" /> Truck & Fixed
                        </p>
                        <p className="font-bold text-[#94a3b8]">—</p>
                    </div>
                    <div>
                        <p className="flex items-center gap-1 text-[#64748b]">
                            <span className="h-2 w-2 rounded-full bg-[#d97706]" /> IFTA
                        </p>
                        <p className="font-bold text-[#94a3b8]">—</p>
                    </div>
                </div>
            </div>
        );
    }
    const total = Math.max(result.totalCost, 1);
    const fuel = Math.max(4, Math.round((result.fuelCost / total) * 100));
    const truck = Math.max(4, Math.round((result.truckCost / total) * 100));
    const ifta = Math.max(3, 100 - fuel - truck);
    return (
        <div>
            <div className="mb-1.5 flex items-center justify-between text-[12px] font-semibold">
                <span className="text-[#0e1726] dark:text-white-light">Offer {formatMoney(result.offer)}</span>
                <span className="text-[#64748b]">
                    Total Cost {formatMoney(result.totalCost)}{' '}
                    <span className={result.netProfit >= 0 ? 'text-[#059669]' : 'text-[#b91c1c]'}>{formatMoney(result.netProfit, true)}</span>
                </span>
            </div>
            <div className="flex h-2.5 overflow-hidden rounded-full bg-[#e2e8f0] dark:bg-[#1b2e4b]">
                <svg viewBox="0 0 100 10" className="h-full w-full" preserveAspectRatio="none" aria-hidden>
                    <rect x="0" y="0" width={fuel} height="10" fill="#2563eb" />
                    <rect x={fuel} y="0" width={truck} height="10" fill="#0f172a" />
                    <rect x={fuel + truck} y="0" width={ifta} height="10" fill="#d97706" />
                </svg>
            </div>
            <div className="mt-1.5 grid grid-cols-3 gap-2 text-[11px]">
                <div>
                    <p className="flex items-center gap-1 text-[#64748b]">
                        <span className="h-2 w-2 rounded-full bg-[#2563eb]" /> Fuel
                    </p>
                    <p className="font-bold text-[#0e1726] dark:text-white-light">{formatMoney(result.fuelCost)}</p>
                </div>
                <div>
                    <p className="flex items-center gap-1 text-[#64748b]">
                        <span className="h-2 w-2 rounded-full bg-[#0f172a]" /> Truck & Fixed
                    </p>
                    <p className="font-bold text-[#0e1726] dark:text-white-light">{formatMoney(result.truckCost)}</p>
                </div>
                <div>
                    <p className="flex items-center gap-1 text-[#64748b]">
                        <span className="h-2 w-2 rounded-full bg-[#d97706]" /> IFTA
                    </p>
                    <p className="font-bold text-[#0e1726] dark:text-white-light">{formatMoney(result.iftaCost)}</p>
                </div>
            </div>
        </div>
    );
}

function agencyHistory(loads: FreightIntelLoad[]) {
    const counts = new Map<string, { loads: number; revenue: number; miles: number }>();
    for (const load of loads) {
        const name = load.brokerOrAgent?.trim();
        if (!name) continue;
        const row = counts.get(name) ?? { loads: 0, revenue: 0, miles: 0 };
        row.loads += 1;
        const revenueCents = load.bcoGrossCents ?? ((load.linehaulCents ?? 0) + (load.fscCents ?? 0) + (load.accessorialsCents ?? 0));
        row.revenue += revenueCents / 100;
        row.miles += load.loadedMiles ?? 0;
        counts.set(name, row);
    }
    const top = Array.from(counts.entries()).sort((left, right) => right[1].loads - left[1].loads)[0];
    if (!top) return { name: 'Your agencies', loads: 0, rpm: null as number | null };
    return { name: top[0], loads: top[1].loads, rpm: top[1].miles > 0 ? top[1].revenue / top[1].miles : null };
}

export function CalculatorScreen({ rates, loads, inOutStates, initialDeadheadFrom = null }: CalculatorScreenProps) {
    const autoDeadheadFrom = initialDeadheadFrom?.trim() || '';
    const [deadheadFrom, setDeadheadFrom] = useState(autoDeadheadFrom);
    const [pickup, setPickup] = useState('');
    const [dropoff, setDropoff] = useState('');
    const [offer, setOffer] = useState('');
    const [loadedMiles, setLoadedMiles] = useState('');
    const [deadhead, setDeadhead] = useState('');
    const [tripDays, setTripDays] = useState('');
    const [deadheadManual, setDeadheadManual] = useState(false);
    const [route, setRoute] = useState<FreightRoute | null>(null);
    const fileRef = useRef<HTMLInputElement | null>(null);
    const ready = Boolean(pickup.trim() && dropoff.trim() && offer.trim() && loadedMiles.trim());
    const fromLastLoad = Boolean(autoDeadheadFrom && deadheadFrom.trim() === autoDeadheadFrom);

    const input: CalculatorInput = useMemo(
        () => ({
            pickup,
            dropoff,
            offer: parseCalculatorNumber(offer),
            loadedMiles: parseCalculatorNumber(loadedMiles),
            deadheadMiles: parseCalculatorNumber(deadhead),
            tripDays: parseCalculatorNumber(tripDays) || 1,
        }),
        [deadhead, dropoff, loadedMiles, offer, pickup, tripDays],
    );

    const dropState = parseCityState(dropoff).state;
    const liveExit = inOutStates.find((row) => row.code === dropState);
    const baseline = exitBaseline(dropState);
    const result = useMemo(
        () =>
            ready
                ? calculateLoad(input, rates, {
                      bailOut: liveExit && liveExit.dropCount > 0 ? liveExit.bailOutRate : baseline.bailOut,
                      exitDh: liveExit && liveExit.avgExitDeadhead > 0 ? liveExit.avgExitDeadhead : baseline.exitDh,
                  })
                : null,
        [baseline.bailOut, baseline.exitDh, input, liveExit, rates, ready],
    );

    useEffect(() => {
        if (!pickup.trim() || (!dropoff.trim() && !deadheadFrom.trim())) {
            setRoute(null);
            return;
        }
        const handle = window.setTimeout(() => {
            void fetch('/api/freight-intel/route', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    pickup,
                    dropoff,
                    deadheadFrom,
                }),
            })
                .then((response) => (response.ok ? response.json() : null))
                .then((body: { data?: FreightRoute } | null) => {
                    if (!body?.data) return;
                    setRoute(body.data);
                    if (!deadheadManual && deadheadFrom.trim() && pickup.trim()) {
                        setDeadhead(String(body.data.deadheadMiles));
                    }
                })
                .catch(() => undefined);
        }, 250);
        return () => window.clearTimeout(handle);
    }, [deadheadFrom, deadheadManual, dropoff, pickup]);

    const agency = agencyHistory(loads);
    const nearby = liveExit?.outboundLoads || baseline.nearbyLoads;
    const outboundRpm = liveExit?.outboundRpm ?? baseline.outboundRpm;
    const destCity = parseCityState(dropoff).city || dropoff;

    async function onScan(file: File) {
        const buffer = await file.arrayBuffer();
        const bytes = new Uint8Array(buffer);
        let binary = '';
        bytes.forEach((value) => {
            binary += String.fromCharCode(value);
        });
        const imageBase64 = btoa(binary);
        const response = await fetch('/api/freight-intel/scan-screenshot', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ imageBase64, mimeType: file.type || 'image/jpeg' }),
        });
        const body = (await response.json()) as { data?: { pickup?: string | null; dropoff?: string | null; offer?: number | null; loadedMiles?: number | null; deadheadMiles?: number | null; tripDays?: number | null }; error?: string };
        if (!response.ok || !body.data) {
            toast.error(body.error ?? 'Could not read that screenshot.');
            return;
        }
        if (body.data.pickup) setPickup(body.data.pickup);
        if (body.data.dropoff) setDropoff(body.data.dropoff);
        if (body.data.offer != null) setOffer(formatMoney(body.data.offer));
        if (body.data.loadedMiles != null) setLoadedMiles(formatMiles(body.data.loadedMiles));
        if (body.data.deadheadMiles != null) {
            setDeadheadManual(true);
            setDeadhead(String(Math.round(body.data.deadheadMiles)));
        }
        if (body.data.tripDays != null) setTripDays(String(body.data.tripDays));
        toast.success('Screenshot scanned. Load details updated.');
    }

    const mapCard = (
        <div className="relative h-[220px] overflow-hidden rounded-2xl border border-[#e0e6ed] bg-white dark:border-[#1b2e4b] dark:bg-[#0e1726] lg:h-full lg:min-h-0">
            <div className="absolute inset-0">
                <RouteMapLoader route={route} pickupLabel={pickup} dropoffLabel={dropoff} />
            </div>
            <div className="pointer-events-none absolute left-1/2 top-3 z-[400] max-w-[92%] -translate-x-1/2 truncate rounded-full bg-white/95 px-3 py-1.5 text-[11px] font-semibold text-[#0e1726] shadow-md dark:bg-[#0e1726]/95 dark:text-white-light">
                {result
                    ? `${pickup} → ${dropoff} · ${formatMiles(result.loadedMiles)} mi loaded · ${formatMiles(result.deadheadMiles)} mi DH`
                    : deadheadFrom.trim() && pickup.trim()
                      ? `${deadheadFrom} → ${pickup}${deadhead ? ` · ${deadhead} mi DH` : ''}`
                      : 'Enter pickup and drop-off to plot the route'}
            </div>
            <div className="absolute inset-x-3 bottom-3 z-[400] hidden rounded-xl border border-[#e0e6ed] bg-white/95 p-3 shadow-lg dark:border-[#1b2e4b] dark:bg-[#0e1726]/95 lg:grid lg:grid-cols-3 lg:gap-3">
                {result ? (
                    <>
                        <div>
                            <p className="flex items-center gap-1.5 text-[12px] font-bold text-[#0e1726] dark:text-white-light">
                                <span className="h-2 w-2 rounded-full bg-[#d97706]" /> {dropoff}
                            </p>
                            <p className="mt-1 text-[11px] text-[#64748b]">
                                {nearby} loads nearby · ~{Math.round(result.destExitDeadhead)} mi exit DH · {formatRpm(outboundRpm)} out
                            </p>
                        </div>
                        <div>
                            <p className="flex items-center gap-1.5 text-[12px] font-bold text-[#0e1726] dark:text-white-light">
                                <span className="h-2 w-2 rounded-full bg-[#059669]" /> Agency {agency.name}
                            </p>
                            <p className="mt-1 text-[11px] text-[#64748b]">
                                {agency.loads} prior loads · {agency.rpm != null ? `${formatRpm(agency.rpm)} avg` : 'No history yet'}
                            </p>
                            <p className="text-[11px] text-[#64748b]">Reliable pay</p>
                        </div>
                        <div>
                            <p className="flex items-center gap-1.5 text-[12px] font-bold text-[#0e1726] dark:text-white-light">
                                <span className="h-2 w-2 rounded-full bg-[#059669]" /> Solo {result.tripDays} Days
                            </p>
                            <p className="mt-1 text-[11px] text-[#64748b]">
                                {formatMiles(result.totalMiles)} total mi (~{Math.round(result.totalMiles / 500)}d) · Easily double solo
                            </p>
                            <Link href={freightIntelInOutHref(dropState)} className="text-[11px] font-semibold text-primary hover:underline">
                                View {dropState ?? destCity} on In & Out Map →
                            </Link>
                        </div>
                    </>
                ) : (
                    <>
                        <div>
                            <p className="text-[12px] font-bold text-[#94a3b8]">Destination —</p>
                            <p className="mt-1 text-[11px] text-[#94a3b8]">Exit market appears after drop-off</p>
                        </div>
                        <div>
                            <p className="text-[12px] font-bold text-[#94a3b8]">Agency —</p>
                            <p className="mt-1 text-[11px] text-[#94a3b8]">History appears after a load is entered</p>
                        </div>
                        <div>
                            <p className="text-[12px] font-bold text-[#94a3b8]">Solo —</p>
                            <p className="mt-1 text-[11px] text-[#94a3b8]">Schedule appears after trip days</p>
                        </div>
                    </>
                )}
            </div>
        </div>
    );

    const verdictCard = result ? (
        <div className={`rounded-2xl p-3 text-white shadow-sm lg:p-3.5 ${VERDICT_HERO[result.verdict]}`}>
            <div className="flex flex-col gap-1.5 sm:flex-row sm:items-start sm:justify-between sm:gap-3">
                <p className="inline-flex w-fit items-center gap-1.5 whitespace-nowrap rounded-full bg-white/15 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide">
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-white" />
                    {result.badge}
                </p>
                <p className="hidden text-[12px] font-semibold text-white/90 sm:block">
                    {pickup} → {dropoff}
                </p>
            </div>
            <p className="mt-2 text-[30px] font-extrabold leading-none tracking-tight lg:text-[32px]">
                {formatMoney(result.netProfit, true)} <span className="text-[13px] font-semibold text-white/80">Est. Net Profit</span>
            </p>
            <div className="mt-2 grid grid-cols-3 gap-2">
                <div className="rounded-xl bg-white/15 px-2.5 py-1.5">
                    <p className="text-[10px] font-bold uppercase tracking-wide text-white/80">True RPM</p>
                    <p className="text-[15px] font-extrabold">{formatRpm(result.trueRpm)}</p>
                    <p className="text-[10px] text-white/75">Board {formatRpm(result.boardRpm)}</p>
                </div>
                <div className="rounded-xl bg-white/15 px-2.5 py-1.5">
                    <p className="text-[10px] font-bold uppercase tracking-wide text-white/80">Profit / Day</p>
                    <p className="text-[15px] font-extrabold">{formatMoney(result.profitPerDay, true)}</p>
                    <p className="text-[10px] text-white/75">{result.tripDays} days</p>
                </div>
                <div className="rounded-xl bg-white/15 px-2.5 py-1.5">
                    <p className="text-[10px] font-bold uppercase tracking-wide text-white/80">{dropState ?? 'Dest'} Exit</p>
                    <p className="whitespace-nowrap text-[12px] font-extrabold leading-tight lg:text-[15px]">{Math.round(result.destExitPercent)}% {result.destExitLabel}</p>
                    <p className="text-[10px] text-white/75">~{Math.round(result.destExitDeadhead)} DH</p>
                </div>
            </div>
        </div>
    ) : (
        <div className="rounded-2xl bg-gradient-to-br from-[#334155] to-[#0f172a] p-3 text-white shadow-sm lg:p-3.5">
            <p className="inline-flex w-fit items-center gap-1.5 whitespace-nowrap rounded-full bg-white/15 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide">
                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-white" />
                READY TO CALCULATE
            </p>
            <p className="mt-2 text-[30px] font-extrabold leading-none tracking-tight lg:text-[32px]">—</p>
            <p className="mt-2 text-[12px] leading-5 text-white/80">Enter load details or scan a screenshot to see if it&apos;s worth booking</p>
            <div className="mt-2 grid grid-cols-3 gap-2">
                <div className="rounded-xl bg-white/15 px-2.5 py-1.5">
                    <p className="text-[10px] font-bold uppercase tracking-wide text-white/80">True RPM</p>
                    <p className="text-[15px] font-extrabold">—</p>
                </div>
                <div className="rounded-xl bg-white/15 px-2.5 py-1.5">
                    <p className="text-[10px] font-bold uppercase tracking-wide text-white/80">Profit / Day</p>
                    <p className="text-[15px] font-extrabold">—</p>
                </div>
                <div className="rounded-xl bg-white/15 px-2.5 py-1.5">
                    <p className="text-[10px] font-bold uppercase tracking-wide text-white/80">Exit Risk</p>
                    <p className="text-[15px] font-extrabold">—</p>
                </div>
            </div>
        </div>
    );

    const inputs = (
        <div className="rounded-2xl border border-[#e0e6ed] bg-white p-2.5 dark:border-[#1b2e4b] dark:bg-[#0e1726] lg:p-3">
            <div className="mb-1.5 flex items-center justify-between">
                <p className="text-[13px] font-bold text-[#0e1726] dark:text-white-light">Load details</p>
                <p className="text-[11px] text-[#888ea8]">7 fields</p>
            </div>
            <div className="grid grid-cols-2 items-end gap-2 lg:grid-cols-3">
                <label className="block min-w-0">
                    <span className="mb-0.5 flex flex-wrap items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide text-[#888ea8] lg:mb-1">
                        <span className="whitespace-nowrap">Deadhead From</span>
                        {fromLastLoad ? <span className="rounded-full bg-[#eef2ff] px-1.5 py-0.5 text-[9px] font-semibold normal-case tracking-normal text-[#4361ee] dark:bg-[#1b2e4b]">From last load</span> : null}
                    </span>
                    <input
                        value={deadheadFrom}
                        placeholder="Last drop-off or current city"
                        onChange={(event) => {
                            setDeadheadManual(false);
                            setDeadheadFrom(event.target.value);
                        }}
                        className="form-input h-9 w-full rounded-lg border-[#e0e6ed] bg-[#f8fafc] text-[13px] font-semibold text-[#0e1726] placeholder:font-medium placeholder:text-[#94a3b8] dark:border-[#1b2e4b] dark:bg-[#0e1726] dark:text-white-light"
                    />
                </label>
                <Field
                    label="Pickup"
                    value={pickup}
                    onChange={(value) => {
                        setDeadheadManual(false);
                        setPickup(value);
                    }}
                    placeholder="City, ST"
                />
                <Field label="Drop-off" value={dropoff} onChange={setDropoff} placeholder="City, ST" />
                <Field label="Offer" value={offer} onChange={setOffer} inputMode="decimal" placeholder="$0" />
                <Field label="Loaded Mi" value={loadedMiles} onChange={setLoadedMiles} inputMode="decimal" placeholder="0" />
                <Field
                    label="Deadhead"
                    value={deadhead}
                    onChange={(value) => {
                        setDeadheadManual(true);
                        setDeadhead(value);
                    }}
                    inputMode="decimal"
                    placeholder="0"
                />
                <Field label="Trip Days" value={tripDays} onChange={setTripDays} inputMode="decimal" placeholder="0" />
            </div>
            <div className="mt-3 lg:hidden">
                <Link href="/settings/costs" className="text-[12px] font-semibold text-primary">
                    CPM {formatRpm(rates.cpm)} ›
                </Link>
            </div>
        </div>
    );

    return (
        <div data-testid="freight-intel-calculator" className="flex min-h-0 flex-col pt-2 lg:h-[calc(100dvh-7.2rem)] lg:overflow-hidden">
            <div className="mb-2.5">
                <ul className="flex space-x-2 text-xs font-medium rtl:space-x-reverse">
                    <li>
                        <Link href="/" className="text-primary hover:underline">
                            Dashboard
                        </Link>
                    </li>
                    <li className="text-[#888ea8] before:mr-2 before:content-['/']">Freight Intel</li>
                </ul>
            </div>
            <div className="mb-2.5 flex items-start justify-between gap-3">
                <h1 className="tevu-page-title">Load Calculator</h1>
                <div className="flex items-center gap-2">
                    <button type="button" className="btn btn-primary btn-sm gap-1.5" onClick={() => fileRef.current?.click()}>
                        <IconCamera className="h-4 w-4" />
                        <span className="lg:hidden">Scan</span>
                        <span className="hidden lg:inline">Scan Screenshot</span>
                    </button>
                    <Link
                        href="/settings/costs"
                        className="hidden rounded-full border border-[#dbe4f0] bg-white px-2.5 py-1 text-[12px] font-semibold text-[#4361ee] hover:border-primary dark:border-[#1b2e4b] dark:bg-[#0e1726] lg:inline"
                    >
                        CPM {formatRpm(rates.cpm)} ›
                    </Link>
                    <input
                        ref={fileRef}
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="hidden"
                        onChange={(event) => {
                            const file = event.target.files?.[0];
                            if (file) void onScan(file);
                            event.target.value = '';
                        }}
                    />
                </div>
            </div>

            <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[minmax(320px,0.92fr)_minmax(0,1.2fr)] lg:overflow-hidden">
                <div className="flex min-h-0 flex-col gap-1">
                    <div className="lg:hidden">{mapCard}</div>
                    {verdictCard}
                    {inputs}
                    <div className="rounded-2xl border border-[#e0e6ed] bg-white p-2.5 dark:border-[#1b2e4b] dark:bg-[#0e1726] lg:p-3">
                        <CostBar result={result} />
                    </div>
                    <div className={`hidden rounded-2xl border p-2 lg:block ${result ? WHY_BOX[result.verdict] : 'border-[#e2e8f0] bg-[#f8fafc] text-[#334155] dark:border-[#1b2e4b] dark:bg-[#0e1726] dark:text-[#cbd5e1]'}`}>
                        <p className="text-[13px] font-bold">{result ? result.whyTitle : 'Ready to calculate'}</p>
                        <p className="mt-0.5 text-[12px] leading-4">{result ? result.whyBody : 'Enter load details or scan a screenshot to see if it is worth booking.'}</p>
                    </div>
                    <div className="rounded-2xl border border-[#e0e6ed] bg-white p-3 dark:border-[#1b2e4b] dark:bg-[#0e1726] lg:hidden">
                        <p className="mb-2 text-[13px] font-bold text-[#0e1726] dark:text-white-light">Market & Trip</p>
                        <div className="space-y-2 text-[12px]">
                            {result ? (
                                <>
                                    <div>
                                        <p className="font-bold text-[#0e1726] dark:text-white-light">{dropoff}</p>
                                        <p className="text-[#64748b]">
                                            {nearby} loads nearby · ~{Math.round(result.destExitDeadhead)} mi exit DH · {formatRpm(outboundRpm)} out
                                        </p>
                                    </div>
                                    <div>
                                        <p className="font-bold text-[#0e1726] dark:text-white-light">Agency {agency.name}</p>
                                        <p className="text-[#64748b]">
                                            {agency.loads} prior loads · {agency.rpm != null ? `${formatRpm(agency.rpm)} avg` : 'No history yet'} · Reliable pay
                                        </p>
                                    </div>
                                    <div>
                                        <p className="font-bold text-[#0e1726] dark:text-white-light">Solo {result.tripDays} Days</p>
                                        <p className="text-[#64748b]">
                                            {formatMiles(result.totalMiles)} total mi · Easily double solo
                                        </p>
                                        <Link href={freightIntelInOutHref(dropState)} className="font-semibold text-primary">
                                            View {dropState ?? destCity} on In & Out Map →
                                        </Link>
                                    </div>
                                </>
                            ) : (
                                <>
                                    <div>
                                        <p className="font-bold text-[#94a3b8]">Destination —</p>
                                        <p className="text-[#94a3b8]">Exit market appears after drop-off</p>
                                    </div>
                                    <div>
                                        <p className="font-bold text-[#94a3b8]">Agency —</p>
                                        <p className="text-[#94a3b8]">History appears after a load is entered</p>
                                    </div>
                                    <div>
                                        <p className="font-bold text-[#94a3b8]">Solo —</p>
                                        <p className="text-[#94a3b8]">Schedule appears after trip days</p>
                                    </div>
                                </>
                            )}
                        </div>
                    </div>
                    <p className="flex items-start gap-1.5 text-[10px] leading-4 text-[#94a3b8] lg:text-[10px] lg:leading-4">
                        <span className="mt-0.5 inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border border-[#cbd5e1] text-[9px]">!</span>
                        Calculated from your Settings · Costs (${rates.cpm.toFixed(2)}/mi CPM), live EIA diesel prices, In & Out exit deadhead, and Agent Profit history.
                    </p>
                </div>
                <div className="hidden min-h-0 lg:flex lg:h-full lg:flex-col">{mapCard}</div>
            </div>
        </div>
    );
}
