'use client';

import { addManualFuelPurchase, saveFuelNotes } from '@/app/(defaults)/fuel/actions';
import { MotiveSyncBadge, MotiveSyncNote } from '@/components/integrations/motive-sync-badge';
import { toast } from '@/lib/ui/toast';
import Link from 'next/link';
import { useState } from 'react';

export type FuelLogRow = {
    id: string;
    purchasedAt: string;
    gallons: number;
    totalCents: number;
    jurisdiction: string | null;
    vendor: string | null;
    stationCity: string | null;
    odometer: number | null;
    source: string;
    notes: string | null;
};

export function FuelLogPanel({ rows, fuelLocked }: { rows: FuelLogRow[]; fuelLocked: boolean }) {
    const [notes, setNotes] = useState<Record<string, string>>({});

    async function addFuel(form: FormData) {
        const result = await addManualFuelPurchase({
            purchasedAt: String(form.get('purchasedAt') ?? ''),
            gallons: Number(form.get('gallons')),
            totalCents: Math.round(Number(form.get('price')) * 100),
            jurisdiction: String(form.get('state') ?? ''),
            vendor: String(form.get('location') ?? ''),
            odometer: form.get('odometer') ? Number(form.get('odometer')) : null,
            vehicleExternalId: String(form.get('truck') ?? ''),
        });
        if (!result.ok) {
            toast.error(result.error);
            return;
        }
        toast.success('Fuel entry saved');
    }

    async function saveNotes(id: string) {
        const result = await saveFuelNotes(id, notes[id] ?? '');
        if (!result.ok) {
            toast.error(result.error);
            return;
        }
        toast.success('Fuel notes saved');
    }

    return (
        <div className="panel space-y-4" data-fuel-log>
            <div className="rounded-md border border-primary/25 bg-primary/5 px-4 py-3">
                <h2 className="text-base font-semibold text-black dark:text-white-light">Compare direct vs multi-stop mileage</h2>
                <p className="mt-1 text-sm text-white-dark">Run heavy-truck routes on a saved trip and see state-by-state mileage for quarterly fuel tax reporting.</p>
                <div className="mt-3 flex flex-wrap gap-2">
                    <Link href="/fuel/route-compare" className="btn btn-primary btn-sm inline-flex text-white">
                        Open route comparison
                    </Link>
                    <Link href="/ifta" className="btn btn-outline-primary btn-sm inline-flex">
                        Open IFTA Report
                    </Link>
                    <Link href="/ifta/map-helper" className="btn btn-outline-primary btn-sm inline-flex">
                        Open Smart IFTA Map Helper
                    </Link>
                </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-semibold text-black dark:text-white-light">Fuel log</h2>
                {fuelLocked ? (
                    <button type="button" className="btn btn-primary btn-sm" disabled>
                        Add fuel
                    </button>
                ) : null}
            </div>
            <MotiveSyncNote locked={fuelLocked} />
            {fuelLocked ? null : (
                <form
                    className="grid gap-2 sm:grid-cols-3"
                    onSubmit={(event) => {
                        event.preventDefault();
                        void addFuel(new FormData(event.currentTarget));
                    }}
                >
                    <input className="form-input" type="datetime-local" name="purchasedAt" required />
                    <input className="form-input" name="gallons" placeholder="Gallons" required />
                    <input className="form-input" name="price" placeholder="Total price" required />
                    <input className="form-input" name="state" placeholder="State" maxLength={2} required />
                    <input className="form-input" name="location" placeholder="Location" />
                    <input className="form-input" name="odometer" placeholder="Odometer" />
                    <input className="form-input" name="truck" placeholder="Truck" />
                    <button type="submit" className="btn btn-primary btn-sm">
                        Add fuel
                    </button>
                </form>
            )}
            {rows.length === 0 ? (
                <p className="text-sm text-white-dark">No fuel entries yet.</p>
            ) : (
                <ul className="space-y-3">
                    {rows.map((row) => {
                        const locked = row.source === 'motive';
                        return (
                            <li key={row.id} className="rounded-md border border-[#eef1f6] px-3 py-3 dark:border-[#253b5c]">
                                <div className="flex flex-wrap items-center gap-2">
                                    <p className="text-sm font-semibold text-[#0e1726] dark:text-white-light">
                                        {row.purchasedAt.slice(0, 10)} · {row.gallons.toFixed(1)} gal · ${(row.totalCents / 100).toFixed(2)}
                                    </p>
                                    <MotiveSyncBadge source={row.source} />
                                </div>
                                <p className="mt-1 text-[12px] text-[#888ea8]">
                                    {row.jurisdiction ?? '—'} · {row.vendor ?? row.stationCity ?? '—'} · Odometer {row.odometer ?? '—'}
                                </p>
                                <div className="mt-2 flex flex-wrap gap-2">
                                    <input
                                        className="form-input"
                                        placeholder="Notes"
                                        value={notes[row.id] ?? row.notes ?? ''}
                                        onChange={(event) => setNotes((current) => ({ ...current, [row.id]: event.target.value }))}
                                    />
                                    <button type="button" className="btn btn-outline-primary btn-sm" onClick={() => void saveNotes(row.id)}>
                                        Save notes
                                    </button>
                                </div>
                                {locked ? <p className="mt-1 text-[11px] text-[#888ea8]">Gallons, price, state, location, and odometer stay as Motive recorded them.</p> : null}
                            </li>
                        );
                    })}
                </ul>
            )}
        </div>
    );
}
