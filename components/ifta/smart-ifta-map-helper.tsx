'use client';

import { SmartIftaRouteMap } from '@/components/ifta/smart-ifta-route-map';
import { TevuLoader } from '@/components/elements/tevu-loader';
import { DEFAULT_RESERVE_PERCENT, DEFAULT_TANK_CAPACITY_GAL, DEFAULT_TRUCK_MPG } from '@/lib/ifta/smart-ifta-defaults';
import type { SmartOptimizeResult } from '@/lib/ifta/smart-optimize';
import type { SavedTripSummary } from '@/lib/ifta/types';
import { MotiveSyncNote } from '@/components/integrations/motive-sync-badge';
import { toast } from '@/lib/ui/toast';
import { useMemo, useState } from 'react';

type Preview = {
    days: Array<{
        header: {
            logDate: string | null;
            distanceMiles: number | null;
            startOdometer: number | null;
            endOdometer: number | null;
            shippingDocs: string | null;
        };
        hourlyLocations: Array<{ timestamp: string | null; location: string | null; odometer: number | null }>;
        fuelStops: Array<{ timestamp: string | null; location: string | null; odometer: number | null }>;
    }>;
    matches: Array<{
        timestamp: string | null;
        city: string | null;
        state: string | null;
        location: string | null;
        odometer: number | null;
        matchedLoadNumber: string | null;
        matchReason: string | null;
    }>;
    startOdometer: number | null;
    endOdometer: number | null;
    totalDistanceMiles: number | null;
    shippingDocs: string[];
};

type Props = {
    trips: SavedTripSummary[];
    orsConfigured: boolean;
    iftaLocked?: boolean;
};

export function SmartIftaMapHelper({ trips, orsConfigured, iftaLocked = false }: Props) {
    const [tab, setTab] = useState<'optimizer' | 'eld'>('optimizer');
    const [loadId, setLoadId] = useState(trips[0]?.loadId ?? '');
    const [origin, setOrigin] = useState('Dallas, TX');
    const [destination, setDestination] = useState('Atlanta, GA');
    const [waypoints, setWaypoints] = useState('');
    const [mpg, setMpg] = useState(String(DEFAULT_TRUCK_MPG));
    const [tank, setTank] = useState(String(DEFAULT_TANK_CAPACITY_GAL));
    const [currentFuel, setCurrentFuel] = useState('80');
    const [reserve, setReserve] = useState(String(DEFAULT_RESERVE_PERCENT));
    const [pumpPrices, setPumpPrices] = useState<Record<string, string>>({});
    const [result, setResult] = useState<SmartOptimizeResult | null>(null);
    const [busy, setBusy] = useState(false);
    const [preview, setPreview] = useState<Preview | null>(null);

    const selectedTrip = useMemo(() => trips.find((trip) => trip.loadId === loadId) ?? null, [trips, loadId]);

    async function optimize(sample = false) {
        setBusy(true);
        try {
            const prices = Object.fromEntries(
                Object.entries(pumpPrices)
                    .map(([code, value]) => [code, Number(value)])
                    .filter(([, value]) => Number.isFinite(value) && (value as number) > 0),
            );
            const response = await fetch('/api/ifta/smart-optimize', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    sample,
                    loadId: sample ? null : loadId || null,
                    origin,
                    destination,
                    waypoints: waypoints
                        .split('\n')
                        .map((line) => line.trim())
                        .filter(Boolean),
                    mpg: Number(mpg),
                    tankCapacityGal: Number(tank),
                    currentFuelGal: Number(currentFuel),
                    reservePercent: Number(reserve),
                    pumpPrices: prices,
                }),
            });
            const payload = await response.json();
            if (!response.ok) {
                const message = typeof payload?.error === 'string' ? payload.error : 'Could not optimize this route.';
                toast.error(message);
                return;
            }
            const next = payload as SmartOptimizeResult;
            setResult(next);
            const nextPrices: Record<string, string> = {};
            for (const row of next.plan.states) {
                nextPrices[row.stateCode] = String(row.pumpPrice);
            }
            setPumpPrices(nextPrices);
            toast.success(sample || next.usedSampleRoute ? 'Sample route loaded' : 'Smart fuel plan ready');
        } catch {
            toast.error('Could not optimize this route. Check your connection and try again.');
        } finally {
            setBusy(false);
        }
    }

    async function importPdf(file: File | null, sample = false) {
        setBusy(true);
        try {
            let response: Response;
            if (sample) {
                response = await fetch('/api/ifta/import-eld-pdf', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ sample: true }),
                });
            } else if (file) {
                const form = new FormData();
                form.set('file', file);
                response = await fetch('/api/ifta/import-eld-pdf', { method: 'POST', body: form });
            } else {
                toast.error('Choose an ELD PDF to import.');
                return;
            }
            const payload = await response.json();
            if (!response.ok) {
                toast.error(typeof payload?.error === 'string' ? payload.error : 'Could not read that ELD PDF.');
                return;
            }
            setPreview(payload as Preview);
            toast.success('ELD preview ready');
        } catch {
            toast.error('Could not read that ELD PDF.');
        } finally {
            setBusy(false);
        }
    }

    async function applyPreview() {
        if (!preview) {
            return;
        }
        setBusy(true);
        try {
            const response = await fetch('/api/ifta/import-eld-pdf', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ apply: true, preview }),
            });
            const payload = await response.json();
            if (!response.ok) {
                toast.error(typeof payload?.error === 'string' ? payload.error : 'Could not save the ELD import.');
                return;
            }
            toast.success('Fuel stops and trip odometers saved');
        } catch {
            toast.error('Could not save the ELD import.');
        } finally {
            setBusy(false);
        }
    }

    return (
        <div className="space-y-5">
            <div className="flex gap-2 overflow-x-auto" role="tablist" aria-label="Smart IFTA Map Helper sections">
                <button
                    type="button"
                    role="tab"
                    aria-selected={tab === 'optimizer'}
                    className={`h-9 shrink-0 rounded-[18px] px-4 text-[14px] ${tab === 'optimizer' ? 'bg-primary font-bold text-white' : 'border border-[#e0e6ed] bg-white font-semibold text-[#888ea8] dark:border-[#1b2e4b] dark:bg-black'}`}
                    onClick={() => setTab('optimizer')}
                >
                    Fuel Optimizer
                </button>
                <button
                    type="button"
                    role="tab"
                    aria-selected={tab === 'eld'}
                    className={`h-9 shrink-0 rounded-[18px] px-4 text-[14px] ${tab === 'eld' ? 'bg-primary font-bold text-white' : 'border border-[#e0e6ed] bg-white font-semibold text-[#888ea8] dark:border-[#1b2e4b] dark:bg-black'}`}
                    onClick={() => setTab('eld')}
                >
                    Motive ELD Import
                </button>
            </div>

            {tab === 'optimizer' ? (
                <>
                    {!orsConfigured ? (
                        <div className="rounded-md border border-warning/40 bg-warning/10 px-4 py-3 text-sm text-warning dark:border-warning/50">
                            Live truck routing is not configured on this server. Load Sample Route still draws the map and runs the optimizer.
                        </div>
                    ) : null}

                    <div className="panel space-y-4">
                        <div className="grid gap-4 md:grid-cols-2">
                            <label className="block text-sm font-semibold text-black dark:text-white-light">
                                Saved Tevu load
                                <select className="form-select mt-1 w-full" value={loadId} onChange={(event) => setLoadId(event.target.value)}>
                                    <option value="">Custom origin and destination</option>
                                    {trips.map((trip) => (
                                        <option key={trip.loadId} value={trip.loadId}>
                                            {trip.label}
                                        </option>
                                    ))}
                                </select>
                            </label>
                            <div className="flex flex-wrap items-end gap-2">
                                <button type="button" className="btn btn-primary text-white" disabled={busy} onClick={() => void optimize(false)}>
                                    Optimize fuel plan
                                </button>
                                <button type="button" className="btn btn-outline-primary" disabled={busy} onClick={() => void optimize(true)}>
                                    Load Sample Route
                                </button>
                                {result ? (
                                    <button type="button" className="btn btn-outline-primary" disabled={busy} onClick={() => void optimize(result.usedSampleRoute)}>
                                        Recalculate with these prices
                                    </button>
                                ) : null}
                            </div>
                        </div>
                        {selectedTrip ? <p className="text-sm text-white-dark">Using {selectedTrip.label} for origin, destination, stops, and dates.</p> : null}
                        <div className="grid gap-4 md:grid-cols-2">
                            <label className="block text-sm font-semibold text-black dark:text-white-light">
                                Origin
                                <input className="form-input mt-1 w-full" value={origin} onChange={(event) => setOrigin(event.target.value)} />
                            </label>
                            <label className="block text-sm font-semibold text-black dark:text-white-light">
                                Destination
                                <input className="form-input mt-1 w-full" value={destination} onChange={(event) => setDestination(event.target.value)} />
                            </label>
                        </div>
                        <label className="block text-sm font-semibold text-black dark:text-white-light">
                            Optional waypoints (one per line)
                            <textarea className="form-textarea mt-1 w-full" rows={2} value={waypoints} onChange={(event) => setWaypoints(event.target.value)} />
                        </label>
                        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                            <label className="block text-sm font-semibold text-black dark:text-white-light">
                                Truck MPG
                                <input className="form-input mt-1 w-full" value={mpg} onChange={(event) => setMpg(event.target.value)} />
                            </label>
                            <label className="block text-sm font-semibold text-black dark:text-white-light">
                                Tank capacity (gal)
                                <input className="form-input mt-1 w-full" value={tank} onChange={(event) => setTank(event.target.value)} />
                            </label>
                            <label className="block text-sm font-semibold text-black dark:text-white-light">
                                Current fuel (gal)
                                <input className="form-input mt-1 w-full" value={currentFuel} onChange={(event) => setCurrentFuel(event.target.value)} />
                            </label>
                            <label className="block text-sm font-semibold text-black dark:text-white-light">
                                Reserve buffer (%)
                                <input className="form-input mt-1 w-full" value={reserve} onChange={(event) => setReserve(event.target.value)} />
                            </label>
                        </div>
                    </div>

                    {busy ? <TevuLoader label="Building smart IFTA plan" /> : null}

                    <SmartIftaRouteMap result={result} />

                    {result ? (
                        <>
                            <div className="grid gap-4 md:grid-cols-3">
                                <div className="panel">
                                    <p className="text-xs font-semibold uppercase tracking-wide text-white-dark">Trip miles</p>
                                    <p className="mt-2 text-3xl font-bold text-primary">{result.plan.totalMiles.toFixed(1)}</p>
                                    <p className="mt-1 text-sm text-white-dark">
                                        {result.origin} → {result.destination}
                                    </p>
                                </div>
                                <div className="panel">
                                    <p className="text-xs font-semibold uppercase tracking-wide text-white-dark">Estimated savings</p>
                                    <p className="mt-2 text-3xl font-bold text-success">${result.plan.comparison.estimatedSavings.toFixed(2)}</p>
                                    <p className="mt-1 text-sm text-white-dark">Versus fueling evenly or buying as you burn.</p>
                                </div>
                                <div className="panel">
                                    <p className="text-xs font-semibold uppercase tracking-wide text-white-dark">IFTA net {result.plan.ifta.status}</p>
                                    <p className="mt-2 text-3xl font-bold text-primary">${Math.abs(result.plan.ifta.netCreditOrDue).toFixed(2)}</p>
                                    <p className="mt-1 text-sm text-white-dark">
                                        Tax owed ${result.plan.ifta.taxOwed.toFixed(2)} − tax paid ${result.plan.ifta.taxPaidAtPump.toFixed(2)}
                                    </p>
                                </div>
                            </div>

                            <div className="panel">
                                <h2 className="mb-4 text-lg font-semibold text-black dark:text-white-light">State mileage, burn, and net price</h2>
                                <div className="space-y-3 md:hidden">
                                    {result.plan.states.map((row) => (
                                        <div key={row.stateCode} className="rounded-md border border-white-dark/20 px-3 py-3 dark:border-dark/50">
                                            <p className="font-semibold text-black dark:text-white-light">
                                                {row.stateName} ({row.stateCode})
                                                {row.surcharge ? <span className="ml-2 text-xs text-warning">surcharge</span> : null}
                                                {row.taxPaused ? <span className="ml-2 text-xs text-info">tax paused</span> : null}
                                            </p>
                                            <p className="mt-1 text-sm text-white-dark">
                                                {row.miles.toFixed(1)} mi · {row.percentOfTotal.toFixed(1)}% · {row.gallonsBurned.toFixed(2)} gal
                                            </p>
                                            <label className="mt-2 block text-sm font-semibold text-black dark:text-white-light">
                                                Pump price
                                                <input
                                                    className="form-input mt-1 w-full"
                                                    value={pumpPrices[row.stateCode] ?? String(row.pumpPrice)}
                                                    onChange={(event) => setPumpPrices((current) => ({ ...current, [row.stateCode]: event.target.value }))}
                                                />
                                            </label>
                                            <p className="mt-2 text-sm text-white-dark">
                                                IFTA tax ${row.iftaTaxRate.toFixed(3)} · net ${row.netPricePerGallon.toFixed(3)} / gal
                                            </p>
                                        </div>
                                    ))}
                                </div>
                                <div className="hidden overflow-x-auto md:block">
                                    <table className="w-full min-w-[720px] text-left text-sm">
                                        <thead>
                                            <tr className="border-b border-white-dark/20 text-white-dark dark:border-dark/50">
                                                <th className="pb-2 pr-3 font-semibold">State</th>
                                                <th className="pb-2 pr-3 font-semibold">Miles</th>
                                                <th className="pb-2 pr-3 font-semibold">Share</th>
                                                <th className="pb-2 pr-3 font-semibold">Gallons</th>
                                                <th className="pb-2 pr-3 font-semibold">Pump</th>
                                                <th className="pb-2 pr-3 font-semibold">IFTA tax</th>
                                                <th className="pb-2 font-semibold">Net / gal</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {result.plan.states.map((row) => (
                                                <tr key={row.stateCode} className="border-b border-white-dark/10 dark:border-dark/30">
                                                    <td className="py-3 pr-3 font-medium text-black dark:text-white-light">
                                                        {row.stateName} ({row.stateCode})
                                                        {row.surcharge ? <span className="ml-2 text-xs text-warning">surcharge</span> : null}
                                                        {row.taxPaused ? <span className="ml-2 text-xs text-info">tax paused</span> : null}
                                                    </td>
                                                    <td className="py-3 pr-3">{row.miles.toFixed(1)}</td>
                                                    <td className="py-3 pr-3">{row.percentOfTotal.toFixed(1)}%</td>
                                                    <td className="py-3 pr-3">{row.gallonsBurned.toFixed(2)}</td>
                                                    <td className="py-3 pr-3">
                                                        <input
                                                            className="form-input w-24"
                                                            value={pumpPrices[row.stateCode] ?? String(row.pumpPrice)}
                                                            onChange={(event) => setPumpPrices((current) => ({ ...current, [row.stateCode]: event.target.value }))}
                                                        />
                                                    </td>
                                                    <td className="py-3 pr-3">${row.iftaTaxRate.toFixed(3)}</td>
                                                    <td className="py-3 font-semibold text-primary">${row.netPricePerGallon.toFixed(3)}</td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            </div>

                            <div className="panel">
                                <h2 className="text-lg font-semibold text-black dark:text-white-light">Smart recommended fuel plan</h2>
                                <p className="mt-1 text-sm text-white-dark">Keep at least {result.plan.reserveGallons.toFixed(1)} gallons in the tank. Buy where net-of-tax diesel is cheapest.</p>
                                <ul className="mt-4 space-y-2">
                                    {result.plan.recommendedPlan.length === 0 ? <li className="text-sm text-white-dark">Current fuel covers this trip above the reserve buffer.</li> : null}
                                    {result.plan.recommendedPlan.map((row) => (
                                        <li key={row.stateCode} className="rounded-md border border-white-dark/20 px-3 py-2 dark:border-dark/50">
                                            <p className="font-semibold text-black dark:text-white-light">
                                                Buy {row.gallons.toFixed(1)} gal in {row.stateName}
                                            </p>
                                            <p className="text-sm text-white-dark">
                                                Net ${row.netPricePerGallon.toFixed(3)} / gal · cash ${row.cashCost.toFixed(2)}
                                            </p>
                                        </li>
                                    ))}
                                </ul>
                                <ul className="mt-4 list-disc space-y-1 pl-5 text-sm text-white-dark">
                                    {result.plan.notes.map((note) => (
                                        <li key={note}>{note}</li>
                                    ))}
                                </ul>
                            </div>
                        </>
                    ) : (
                        <div className="panel">
                            <p className="text-sm text-white-dark">Pick a load or enter a route, then optimize. Load Sample Route to try the map immediately.</p>
                        </div>
                    )}
                </>
            ) : (
                <div className="space-y-4">
                    <div className="panel space-y-3">
                        <h2 className="text-lg font-semibold text-black dark:text-white-light">Motive ELD PDF import</h2>
                        <p className="text-sm text-white-dark">Upload a multi-day Driver App PDF. Tevu reads daily odometers, hourly locations, fuel stops, and shipping docs.</p>
                        {iftaLocked ? (
                            <button type="button" className="btn btn-outline-primary" disabled>
                                Import ELD file
                            </button>
                        ) : (
                            <input
                                type="file"
                                accept="application/pdf"
                                className="form-input w-full"
                                onChange={(event) => void importPdf(event.target.files?.[0] ?? null)}
                            />
                        )}
                        <MotiveSyncNote locked={iftaLocked} />
                        {iftaLocked ? null : (
                            <button type="button" className="btn btn-outline-primary" disabled={busy} onClick={() => void importPdf(null, true)}>
                                Load sample ELD preview
                            </button>
                        )}
                    </div>
                    {busy ? <TevuLoader label="Reading ELD PDF" /> : null}
                    {preview ? (
                        <div className="panel space-y-4">
                            <div className="grid gap-3 sm:grid-cols-3">
                                <p className="text-sm">
                                    Start odo <span className="font-semibold text-black dark:text-white-light">{preview.startOdometer ?? '—'}</span>
                                </p>
                                <p className="text-sm">
                                    End odo <span className="font-semibold text-black dark:text-white-light">{preview.endOdometer ?? '—'}</span>
                                </p>
                                <p className="text-sm">
                                    Distance <span className="font-semibold text-black dark:text-white-light">{preview.totalDistanceMiles ?? '—'} mi</span>
                                </p>
                            </div>
                            <p className="text-sm text-white-dark">Shipping docs: {preview.shippingDocs.join(', ') || 'None found'}</p>
                            <div className="space-y-3 md:hidden">
                                {preview.matches.map((stop, index) => (
                                    <div key={`${stop.timestamp}-${index}`} className="rounded-md border border-white-dark/20 px-3 py-3 dark:border-dark/50">
                                        <p className="font-semibold text-black dark:text-white-light">{stop.location ?? `${stop.city ?? ''} ${stop.state ?? ''}`}</p>
                                        <p className="mt-1 text-sm text-white-dark">{stop.timestamp ?? '—'}</p>
                                        <p className="text-sm text-white-dark">Odometer {stop.odometer ?? '—'}</p>
                                        <p className="text-sm text-white-dark">Matched load: {stop.matchedLoadNumber ?? stop.matchReason ?? 'Unmatched'}</p>
                                    </div>
                                ))}
                            </div>
                            <div className="hidden overflow-x-auto md:block">
                                <table className="w-full min-w-[640px] text-left text-sm">
                                    <thead>
                                        <tr className="border-b border-white-dark/20 text-white-dark">
                                            <th className="pb-2 pr-3">When</th>
                                            <th className="pb-2 pr-3">Location</th>
                                            <th className="pb-2 pr-3">Odometer</th>
                                            <th className="pb-2">Matched load</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {preview.matches.map((stop, index) => (
                                            <tr key={`${stop.timestamp}-${index}`} className="border-b border-white-dark/10">
                                                <td className="py-2 pr-3">{stop.timestamp ?? '—'}</td>
                                                <td className="py-2 pr-3">{stop.location ?? `${stop.city ?? ''} ${stop.state ?? ''}`}</td>
                                                <td className="py-2 pr-3">{stop.odometer ?? '—'}</td>
                                                <td className="py-2">{stop.matchedLoadNumber ?? stop.matchReason ?? 'Unmatched'}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                            <button type="button" className="btn btn-primary text-white" disabled={busy} onClick={() => void applyPreview()}>
                                Save matched fuel stops and odometers
                            </button>
                        </div>
                    ) : null}
                </div>
            )}
        </div>
    );
}
