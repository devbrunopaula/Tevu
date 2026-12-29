'use client';

import { RouteMapLoader } from '@/components/freight-intel/route-map-loader';
import { ScreenshotUploader } from '@/components/freight-intel/screenshot-uploader';
import { exitBaseline } from '@/lib/freight-intel/baselines';
import { calculateLoad, parseCalculatorNumber } from '@/lib/freight-intel/calculator';
import { autoTripDays, formatHosSummary } from '@/lib/freight-intel/hos';
import { formatMiles, formatMoney, formatRpm, parseCityState, stateFromLocationLabel } from '@/lib/freight-intel/format';
import type { ResolvedLocation } from '@/lib/freight-intel/location-resolve';
import { isUsZipCode } from '@/lib/freight-intel/location-resolve';
import { freightIntelInOutHref } from '@/lib/freight-intel/navigation';
import type { FreightRoute } from '@/lib/freight-intel/routing';
import { resolveScanTripDays, type ScanFields } from '@/lib/freight-intel/scan-merge';
import type { CalculatorInput, CalculatorResult, CostRates, FreightIntelLoad, InOutStateRow } from '@/lib/freight-intel/types';
import { toast } from '@/lib/ui/toast';
import Link from 'next/link';
import { useEffect, useMemo, useState, type ReactNode } from 'react';

type CalculatorScreenProps = {
    rates: CostRates;
    loads: FreightIntelLoad[];
    inOutStates: InOutStateRow[];
    initialDeadheadFrom?: string | null;
    remainingDriveHours?: number | null;
    /** Pre-filled result step for marketing screenshots (SSR-friendly). */
    marketingPreview?: {
        pickup: string;
        dropoff: string;
        offer: string;
        loadedMiles: string;
        deadhead: string;
        tripDays: string;
    };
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
    highlighted,
    resolvedHint,
    labelExtra,
}: {
    label: string;
    value: string;
    onChange: (value: string) => void;
    inputMode?: 'decimal' | 'text';
    placeholder: string;
    highlighted?: boolean;
    resolvedHint?: string | null;
    labelExtra?: ReactNode;
}) {
    return (
        <label className="block min-w-0">
            <span className="mb-0.5 flex min-h-[1.1rem] items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-[#888ea8] lg:mb-1">
                <span className="whitespace-nowrap">{label}</span>
                {labelExtra}
            </span>
            <input
                value={value}
                placeholder={placeholder}
                inputMode={inputMode}
                onChange={(event) => onChange(event.target.value)}
                className={`form-input h-8 w-full rounded-lg bg-[#f8fafc] text-[13px] font-semibold text-[#0e1726] placeholder:font-medium placeholder:text-[#94a3b8] dark:bg-[#0e1726] dark:text-white-light ${highlighted ? 'border-[#4361ee] ring-2 ring-[#4361ee]/30' : 'border-[#e0e6ed] dark:border-[#1b2e4b]'}`}
            />
            {resolvedHint ? <span className="mt-0.5 block truncate text-[10px] font-medium text-[#64748b]">{resolvedHint}</span> : null}
        </label>
    );
}

function useResolvedLocationHint(label: string): ResolvedLocation | null {
    const trimmed = label.trim();
    const [resolved, setResolved] = useState<ResolvedLocation | null>(null);

    useEffect(() => {
        if (!trimmed) {
            setResolved(null);
            return;
        }
        const needsLookup = isUsZipCode(trimmed) || !parseCityState(trimmed).state;
        if (!needsLookup) {
            setResolved(null);
            return;
        }
        const handle = window.setTimeout(() => {
            void fetch('/api/freight-intel/resolve-location', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ label: trimmed }),
            })
                .then((response) => (response.ok ? response.json() : null))
                .then((body: { data?: ResolvedLocation } | null) => {
                    if (body?.data?.label) setResolved(body.data);
                    else setResolved(null);
                })
                .catch(() => setResolved(null));
        }, 300);
        return () => window.clearTimeout(handle);
    }, [trimmed]);

    return resolved;
}

function HosDockStatus({ result, compact }: { result: CalculatorResult; compact?: boolean }) {
    const detail = compact ? 'text-[10px] leading-4 text-[#64748b]' : 'text-[12px] text-[#64748b]';
    const status = compact ? 'text-[10px] font-semibold leading-4' : 'text-[12px] font-semibold';
    return (
        <>
            <p className={compact ? 'mt-1 text-[10px] leading-4 text-[#64748b]' : 'text-[#64748b]'}>{formatHosSummary(result.hos)}</p>
            <p className={`${status} ${result.hos.feasibleSolo ? 'text-[#059669]' : 'text-[#d97706]'}`}>
                {result.hos.feasibleSolo ? 'Solo HOS OK' : 'Tight / Team needed'}
            </p>
            <p className={detail}>
                {result.hos.feasibleSolo
                    ? `~${Math.round(result.totalMiles / Math.max(result.tripDays, 0.5))} mi/day · doable solo`
                    : `Needs ≥ ${result.hos.minDaysSolo.toFixed(1)} days solo @ 650 mi/shift`}
            </p>
        </>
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
                        <p className="flex items-center gap-1 text-[#64748b] dark:text-[#cbd5e1]">
                            <span className="h-2 w-2 rounded-full bg-[#2563eb]" /> Fuel
                        </p>
                        <p className="font-bold text-[#94a3b8]">—</p>
                    </div>
                    <div>
                        <p className="flex items-center gap-1 text-[#64748b] dark:text-[#cbd5e1]">
                            <span className="h-2 w-2 rounded-full bg-[#0f172a] dark:bg-[#94a3b8]" /> Truck & Fixed
                        </p>
                        <p className="font-bold text-[#94a3b8]">—</p>
                    </div>
                    <div>
                        <p className="flex items-center gap-1 text-[#64748b] dark:text-[#cbd5e1]">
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
                    <rect x="0" y="0" width={fuel} height="10" className="fill-[#2563eb]" />
                    <rect x={fuel} y="0" width={truck} height="10" className="fill-[#0f172a] dark:fill-[#94a3b8]" />
                    <rect x={fuel + truck} y="0" width={ifta} height="10" className="fill-[#d97706]" />
                </svg>
            </div>
            <div className="mt-1.5 grid grid-cols-3 gap-2 text-[11px]">
                <div>
                    <p className="flex items-center gap-1 text-[#64748b] dark:text-[#cbd5e1]">
                        <span className="h-2 w-2 rounded-full bg-[#2563eb]" /> Fuel
                    </p>
                    <p className="font-bold text-[#0e1726] dark:text-white-light">{formatMoney(result.fuelCost)}</p>
                </div>
                <div>
                    <p className="flex items-center gap-1 text-[#64748b] dark:text-[#cbd5e1]">
                        <span className="h-2 w-2 rounded-full bg-[#0f172a] dark:bg-[#94a3b8]" /> Truck & Fixed
                    </p>
                    <p className="font-bold text-[#0e1726] dark:text-white-light">{formatMoney(result.truckCost)}</p>
                </div>
                <div>
                    <p className="flex items-center gap-1 text-[#64748b] dark:text-[#cbd5e1]">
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

export function CalculatorScreen({ rates, loads, inOutStates, initialDeadheadFrom = null, remainingDriveHours = null, marketingPreview }: CalculatorScreenProps) {
    const autoDeadheadFrom = initialDeadheadFrom?.trim() || '';
    const [deadheadFrom, setDeadheadFrom] = useState(autoDeadheadFrom);
    const [pickup, setPickup] = useState(marketingPreview?.pickup ?? '');
    const [dropoff, setDropoff] = useState(marketingPreview?.dropoff ?? '');
    const [offer, setOffer] = useState(marketingPreview?.offer ?? '');
    const [loadedMiles, setLoadedMiles] = useState(marketingPreview?.loadedMiles ?? '');
    const [deadhead, setDeadhead] = useState(marketingPreview?.deadhead ?? '');
    const [tripDays, setTripDays] = useState(marketingPreview?.tripDays ?? '');
    const [tripDaysManual, setTripDaysManual] = useState(Boolean(marketingPreview));
    const [tripDaysFromScan, setTripDaysFromScan] = useState(false);
    const [deadheadManual, setDeadheadManual] = useState(Boolean(marketingPreview));
    const [route, setRoute] = useState<FreightRoute | null>(null);
    const [highlighted, setHighlighted] = useState<string[]>([]);
    const [scannedAgency, setScannedAgency] = useState('');
    const [scannedWeight, setScannedWeight] = useState('');
    const [step, setStep] = useState<'start' | 'result'>(marketingPreview ? 'result' : 'start');
    const [uploaderReset, setUploaderReset] = useState(0);
    const deadheadFromResolved = useResolvedLocationHint(deadheadFrom);
    const pickupResolved = useResolvedLocationHint(pickup);
    const dropoffResolved = useResolvedLocationHint(dropoff);
    const ready = Boolean(pickup.trim() && dropoff.trim() && offer.trim() && loadedMiles.trim());
    const canCalculate = Boolean(offer.trim() && loadedMiles.trim());
    const fromLastLoad = Boolean(autoDeadheadFrom && deadheadFrom.trim() === autoDeadheadFrom);
    const autoHos = !tripDaysManual && !tripDaysFromScan && Boolean(tripDays.trim());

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

    const dropState = stateFromLocationLabel(dropoff, dropoffResolved);
    const liveExit = dropState ? inOutStates.find((row) => row.code === dropState) : undefined;
    const baseline = exitBaseline(dropState);
    const result = useMemo(
        () =>
            ready
                ? calculateLoad(
                      input,
                      rates,
                      {
                          bailOut: liveExit && liveExit.dropCount > 0 ? liveExit.bailOutRate : baseline.bailOut,
                          exitDh: liveExit && liveExit.avgExitDeadhead > 0 ? liveExit.avgExitDeadhead : baseline.exitDh,
                      },
                      {
                          pickupState: stateFromLocationLabel(pickup, pickupResolved),
                          dropoffState: dropState,
                      },
                      remainingDriveHours,
                  )
                : null,
        [baseline.bailOut, baseline.exitDh, dropState, input, liveExit, pickup, pickupResolved, rates, ready],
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

    useEffect(() => {
        const nextDays = autoTripDays(parseCalculatorNumber(loadedMiles) + parseCalculatorNumber(deadhead), {
            manual: tripDaysManual,
            scanned: tripDaysFromScan,
        });
        if (nextDays == null) {
            if (!tripDaysManual && !tripDaysFromScan && !loadedMiles.trim() && !deadhead.trim()) setTripDays('');
            return;
        }
        setTripDays(String(nextDays));
    }, [deadhead, loadedMiles, tripDaysFromScan, tripDaysManual]);

    const agency = agencyHistory(loads);
    const nearby = liveExit?.outboundLoads || baseline.nearbyLoads;
    const outboundRpm = liveExit?.outboundRpm ?? baseline.outboundRpm;
    const destCity = dropoffResolved?.city || parseCityState(dropoff).city || dropoff;

    function applyScan(result: ScanFields, filledCount: number, screenshotCount: number) {
        const next: string[] = [];
        if (result.pickup) {
            setPickup(result.pickup);
            next.push('pickup');
        }
        if (result.dropoff) {
            setDropoff(result.dropoff);
            next.push('dropoff');
        }
        if (result.offer != null) {
            setOffer(formatMoney(result.offer));
            next.push('offer');
        }
        if (result.loadedMiles != null) {
            setLoadedMiles(formatMiles(result.loadedMiles));
            next.push('loadedMiles');
        }
        if (result.deadheadMiles != null) {
            setDeadheadManual(true);
            setDeadhead(String(Math.round(result.deadheadMiles)));
            next.push('deadhead');
        }
        const scannedTripDays = resolveScanTripDays({
            ...result,
            loadedMiles: result.loadedMiles ?? parseCalculatorNumber(loadedMiles),
            deadheadMiles: result.deadheadMiles ?? parseCalculatorNumber(deadhead),
        });
        if (scannedTripDays != null) {
            setTripDaysFromScan(true);
            setTripDaysManual(false);
            setTripDays(String(scannedTripDays));
            next.push('tripDays');
        } else {
            setTripDaysFromScan(false);
        }
        if (result.agency) {
            setScannedAgency(result.agency);
            next.push('agency');
        }
        if (result.weightLbs != null) {
            setScannedWeight(String(Math.round(result.weightLbs)));
            next.push('weight');
        }
        const nextPickup = result.pickup?.trim() || pickup.trim();
        const nextDropoff = result.dropoff?.trim() || dropoff.trim();
        const nextOffer = result.offer != null ? String(result.offer) : offer.trim();
        const nextLoaded = result.loadedMiles != null ? String(result.loadedMiles) : loadedMiles.trim();
        const complete = Boolean(nextPickup && nextDropoff && nextOffer && nextLoaded);
        if (!complete) {
            if (!nextPickup) next.push('pickup');
            if (!nextDropoff) next.push('dropoff');
            if (!nextOffer) next.push('offer');
            if (!nextLoaded) next.push('loadedMiles');
        }
        setHighlighted(next);
        toast.success(`Scanned ${screenshotCount} screenshot${screenshotCount === 1 ? '' : 's'} · Filled ${filledCount} fields`);
        if (complete) setStep('result');
    }

    function calculateNow() {
        if (!canCalculate) return;
        if (!ready) {
            const missing: string[] = [];
            if (!pickup.trim()) missing.push('pickup');
            if (!dropoff.trim()) missing.push('dropoff');
            setHighlighted(missing);
            return;
        }
        setStep('result');
    }

    function startNewLoad() {
        setPickup('');
        setDropoff('');
        setOffer('');
        setLoadedMiles('');
        setDeadhead('');
        setTripDays('');
        setTripDaysManual(false);
        setTripDaysFromScan(false);
        setDeadheadManual(false);
        setDeadheadFrom(autoDeadheadFrom);
        setRoute(null);
        setHighlighted([]);
        setScannedAgency('');
        setScannedWeight('');
        setStep('start');
        setUploaderReset((value) => value + 1);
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
            <div className="absolute inset-x-3 bottom-3 z-[400] hidden rounded-xl border border-[#e0e6ed] bg-white/95 p-2.5 shadow-lg dark:border-[#1b2e4b] dark:bg-[#0e1726]/95 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,0.92fr)_minmax(0,1.2fr)] lg:gap-2.5">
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
                                <span className={`h-2 w-2 rounded-full ${result.hos.feasibleSolo ? 'bg-[#059669]' : 'bg-[#d97706]'}`} /> Solo {result.tripDays} Days
                            </p>
                            <HosDockStatus result={result} compact />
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
        <div className={`rounded-2xl p-2.5 text-white shadow-sm lg:p-2.5 ${VERDICT_HERO[result.verdict]}`}>
            <div className="flex flex-col gap-1.5 sm:flex-row sm:items-start sm:justify-between sm:gap-3">
                <p className="inline-flex w-fit items-center gap-1.5 whitespace-nowrap rounded-full bg-white/15 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide">
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-white" />
                    {result.badge}
                </p>
                <p className="hidden text-[12px] font-semibold text-white/90 sm:block">
                    {pickup} → {dropoff}
                </p>
            </div>
            <p className="mt-1.5 text-[28px] font-extrabold leading-none tracking-tight lg:text-[28px]">
                {formatMoney(result.netProfit, true)} <span className="text-[13px] font-semibold text-white/80">Est. Net Profit</span>
            </p>
            <div className="mt-1.5 grid grid-cols-3 gap-2">
                <div className="rounded-xl bg-white/15 px-2 py-1">
                    <p className="text-[10px] font-bold uppercase tracking-wide text-white/80">True RPM</p>
                    <p className="text-[15px] font-extrabold">{formatRpm(result.trueRpm)}</p>
                    <p className="text-[10px] text-white/75">Board {formatRpm(result.boardRpm)}</p>
                </div>
                <div className="rounded-xl bg-white/15 px-2 py-1">
                    <p className="text-[10px] font-bold uppercase tracking-wide text-white/80">Profit / Day</p>
                    <p className="text-[15px] font-extrabold">{formatMoney(result.profitPerDay, true)}</p>
                    <p className="text-[10px] text-white/75">{result.tripDays} days</p>
                </div>
                <div className="rounded-xl bg-white/15 px-2 py-1">
                    <p className="text-[10px] font-bold uppercase tracking-wide text-white/80">{dropState ?? 'Dest'} Exit</p>
                    <p className="whitespace-nowrap text-[12px] font-extrabold leading-tight lg:text-[15px]">{Math.round(result.destExitPercent)}% {result.destExitLabel}</p>
                    <p className="text-[10px] text-white/75">~{Math.round(result.destExitDeadhead)} DH</p>
                </div>
            </div>
        </div>
    ) : null;

    const summaryPill = (
        <div className="rounded-full border border-[#e0e6ed] bg-white px-3 py-1.5 text-[12px] font-semibold text-[#0e1726] dark:border-[#1b2e4b] dark:bg-[#0e1726] dark:text-white-light">
            {pickup} → {dropoff}
            {scannedAgency ? ` · Agency ${scannedAgency}` : ''}
            {scannedWeight ? ` · ${Number(scannedWeight).toLocaleString('en-US')} lbs` : ''}
        </div>
    );

    const inputs = (
        <div>
            <div className="mb-2 flex items-center justify-between gap-2">
                <p className="text-[13px] font-bold text-[#0e1726] dark:text-white-light">Enter load details</p>
                {scannedAgency || scannedWeight ? (
                    <p className="truncate text-[11px] font-semibold text-[#4361ee]">
                        {scannedAgency ? `Agency ${scannedAgency}` : ''}
                        {scannedAgency && scannedWeight ? ' · ' : ''}
                        {scannedWeight ? `${Number(scannedWeight).toLocaleString('en-US')} lbs` : ''}
                    </p>
                ) : null}
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <Field
                    label="Deadhead From"
                    value={deadheadFrom}
                    placeholder="Last drop-off, city, or ZIP"
                    resolvedHint={isUsZipCode(deadheadFrom.trim()) ? deadheadFromResolved?.label : null}
                    labelExtra={
                        fromLastLoad ? (
                            <span className="shrink-0 whitespace-nowrap rounded-full bg-[#eef2ff] px-1.5 py-0.5 text-[8px] font-semibold normal-case tracking-normal text-[#4361ee] dark:bg-[#1b2e4b]">
                                From last load
                            </span>
                        ) : null
                    }
                    onChange={(value) => {
                        setDeadheadManual(false);
                        setDeadheadFrom(value);
                    }}
                />
                <Field
                    label="Pickup"
                    value={pickup}
                    highlighted={highlighted.includes('pickup')}
                    onChange={(value) => {
                        setDeadheadManual(false);
                        setPickup(value);
                    }}
                    placeholder="City, ST or ZIP"
                    resolvedHint={isUsZipCode(pickup.trim()) ? pickupResolved?.label : null}
                />
                <Field
                    label="Drop-off"
                    value={dropoff}
                    highlighted={highlighted.includes('dropoff')}
                    onChange={setDropoff}
                    placeholder="City, ST or ZIP"
                    resolvedHint={isUsZipCode(dropoff.trim()) ? dropoffResolved?.label : null}
                />
            </div>
            <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                <Field label="Offer ($)" value={offer} highlighted={highlighted.includes('offer')} onChange={setOffer} inputMode="decimal" placeholder="$0" />
                <Field label="Loaded Mi" value={loadedMiles} highlighted={highlighted.includes('loadedMiles')} onChange={setLoadedMiles} inputMode="decimal" placeholder="0" />
                <Field
                    label="Deadhead Mi"
                    value={deadhead}
                    highlighted={highlighted.includes('deadhead')}
                    onChange={(value) => {
                        setDeadheadManual(true);
                        setDeadhead(value);
                    }}
                    inputMode="decimal"
                    placeholder="0"
                />
                <label className="block min-w-0">
                    <span className="mb-0.5 flex min-h-[1.1rem] items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-[#888ea8] lg:mb-1">
                        <span className="whitespace-nowrap">Trip Days</span>
                        {autoHos ? <span className="shrink-0 whitespace-nowrap rounded-full bg-[#eef2ff] px-1.5 py-0.5 text-[8px] font-semibold normal-case tracking-normal text-[#4361ee] dark:bg-[#1b2e4b]">Auto HOS</span> : null}
                    </span>
                    <input
                        value={tripDays}
                        placeholder="0"
                        inputMode="decimal"
                        onChange={(event) => {
                            setTripDaysManual(true);
                            setTripDaysFromScan(false);
                            setTripDays(event.target.value);
                        }}
                        className={`form-input h-8 w-full rounded-lg bg-[#f8fafc] text-[13px] font-semibold text-[#0e1726] placeholder:font-medium placeholder:text-[#94a3b8] dark:bg-[#0e1726] dark:text-white-light ${highlighted.includes('tripDays') ? 'border-[#4361ee] ring-2 ring-[#4361ee]/30' : 'border-[#e0e6ed] dark:border-[#1b2e4b]'}`}
                    />
                </label>
            </div>
        </div>
    );

    const startCard = (
        <div data-testid="freight-intel-start" className="mx-auto w-full max-w-2xl rounded-2xl border border-[#e0e6ed] bg-white p-4 pb-16 shadow-sm dark:border-[#1b2e4b] dark:bg-[#0e1726] sm:p-5">
            <ScreenshotUploader onMerged={applyScan} prominent resetKey={uploaderReset} />
            <div className="my-4 flex items-center gap-3 text-[12px] font-semibold uppercase tracking-wide text-[#94a3b8]">
                <span className="h-px flex-1 bg-[#e2e8f0] dark:bg-[#1b2e4b]" />
                — or enter manually —
                <span className="h-px flex-1 bg-[#e2e8f0] dark:bg-[#1b2e4b]" />
            </div>
            {inputs}
            <button
                type="button"
                className="btn btn-primary mt-4 w-full disabled:cursor-not-allowed disabled:opacity-50"
                disabled={!canCalculate}
                onClick={calculateNow}
            >
                Calculate Load
            </button>
        </div>
    );

    const whyBox = result ? (
        <div className={`rounded-2xl border px-2 py-1.5 ${WHY_BOX[result.verdict]}`}>
            <p className="text-[12px] font-bold">{result.whyTitle}</p>
            <p className="mt-0.5 text-[11px] leading-4">{result.whyBody}</p>
        </div>
    ) : null;

    const mobileMarket = result ? (
        <div className="rounded-2xl border border-[#e0e6ed] bg-white p-3 dark:border-[#1b2e4b] dark:bg-[#0e1726] lg:hidden">
            <p className="mb-2 text-[13px] font-bold text-[#0e1726] dark:text-white-light">Market & Trip</p>
            <div className="space-y-2 text-[12px]">
                <div>
                    <p className="font-bold text-[#0e1726] dark:text-white-light">{dropoff}</p>
                    <p className="text-[#64748b]">
                        {nearby} loads nearby · ~{Math.round(result.destExitDeadhead)} mi exit DH · {formatRpm(outboundRpm)} out
                    </p>
                </div>
                <div>
                    <p className="font-bold text-[#0e1726] dark:text-white-light">Agency {scannedAgency || agency.name}</p>
                    <p className="text-[#64748b]">
                        {agency.loads} prior loads · {agency.rpm != null ? `${formatRpm(agency.rpm)} avg` : 'No history yet'} · Reliable pay
                    </p>
                </div>
                <div>
                    <p className="font-bold text-[#0e1726] dark:text-white-light">Solo {result.tripDays} Days</p>
                    <HosDockStatus result={result} />
                    <Link href={freightIntelInOutHref(dropState)} className="font-semibold text-primary">
                        View {dropState ?? destCity} on In & Out Map →
                    </Link>
                </div>
            </div>
        </div>
    ) : null;

    return (
        <div
            data-testid="freight-intel-calculator"
            className={`flex min-h-0 flex-col pt-1.5 ${step === 'result' ? 'lg:h-[calc(100dvh-9.4rem)] lg:overflow-hidden' : ''}`}
        >
            <div className="mb-1.5">
                <ul className="flex space-x-2 text-xs font-medium rtl:space-x-reverse">
                    <li>
                        <Link href="/" className="text-primary hover:underline">
                            Dashboard
                        </Link>
                    </li>
                    <li className="text-[#888ea8] before:mr-2 before:content-['/']">Freight Intel</li>
                </ul>
            </div>
            <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
                <h1 className="tevu-page-title">Load Calculator</h1>
                <div className="flex flex-wrap items-center justify-end gap-2">
                    {step === 'result' ? (
                        <>
                            <button
                                type="button"
                                className="rounded-full border border-[#dbe4f0] bg-white px-2.5 py-1 text-[12px] font-semibold text-[#0e1726] hover:border-primary dark:border-[#1b2e4b] dark:bg-[#0e1726] dark:text-white-light"
                                onClick={() => setStep('start')}
                            >
                                Edit Load
                            </button>
                            <button
                                type="button"
                                className="rounded-full border border-[#dbe4f0] bg-white px-2.5 py-1 text-[12px] font-semibold text-[#4361ee] hover:border-primary dark:border-[#1b2e4b] dark:bg-[#0e1726]"
                                onClick={startNewLoad}
                            >
                                New Load
                            </button>
                        </>
                    ) : null}
                    <Link
                        href="/settings/costs"
                        className="rounded-full border border-[#dbe4f0] bg-white px-2.5 py-1 text-[12px] font-semibold text-[#4361ee] hover:border-primary dark:border-[#1b2e4b] dark:bg-[#0e1726]"
                    >
                        CPM {formatRpm(rates.cpm)} ›
                    </Link>
                </div>
            </div>

            <div className={step === 'start' ? 'pb-16 lg:pb-0' : 'hidden'}>{startCard}</div>

            {step === 'result' && result ? (
                <div data-testid="freight-intel-result" className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[minmax(420px,1.08fr)_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)_auto] lg:overflow-hidden">
                    <div className="flex min-h-0 flex-col gap-2 lg:col-start-1 lg:row-start-1">
                        {verdictCard}
                        <div className="rounded-2xl border border-[#e0e6ed] bg-white p-2 dark:border-[#1b2e4b] dark:bg-[#0e1726]">
                            <CostBar result={result} />
                        </div>
                        {whyBox}
                        {summaryPill}
                    </div>
                    <div className="min-h-[220px] lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:h-full lg:min-h-0">{mapCard}</div>
                    <div className="flex min-h-0 flex-col gap-2 lg:col-start-1 lg:row-start-2">
                        {mobileMarket}
                        <p className="flex items-start gap-1.5 text-[10px] leading-4 text-[#94a3b8] lg:text-[10px] lg:leading-4">
                            <span className="mt-0.5 inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border border-[#cbd5e1] text-[9px]">!</span>
                            Calculated from your Settings · Costs (${rates.cpm.toFixed(2)}/mi CPM), live EIA diesel prices, In & Out exit deadhead, and Agent Profit history.
                        </p>
                    </div>
                </div>
            ) : null}
        </div>
    );
}
