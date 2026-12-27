'use client';

import { formatCents } from '@/lib/ratecon-parser';
import type { EligibleFuelStop } from '@/lib/settlements/types';
import Link from 'next/link';
import { useMemo, useState } from 'react';

export function FuelDeductionsBoard({ stops }: { stops: EligibleFuelStop[] }) {
    const [from, setFrom] = useState('');
    const [to, setTo] = useState('');
    const [unit, setUnit] = useState('');

    const filtered = useMemo(() => {
        return stops.filter((stop) => {
            const day = stop.purchasedAt.slice(0, 10);
            if (from && day < from) return false;
            if (to && day > to) return false;
            if (unit && !(stop.vehicleExternalId ?? '').toLowerCase().includes(unit.toLowerCase())) return false;
            return true;
        });
    }, [from, stops, to, unit]);

    return (
        <div className="settlements-stack">
            <h1 className="tevu-page-title">Fuel Deductions</h1>
            <div className="panel settlements-builder-fields">
                <label className="settlements-field">
                    <span>From</span>
                    <input className="form-input" type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
                </label>
                <label className="settlements-field">
                    <span>To</span>
                    <input className="form-input" type="date" value={to} onChange={(event) => setTo(event.target.value)} />
                </label>
                <label className="settlements-field">
                    <span>Driver / Truck</span>
                    <input className="form-input" value={unit} onChange={(event) => setUnit(event.target.value)} placeholder="Truck or card unit" />
                </label>
            </div>
            <div className="panel settlements-table-panel">
                <div className="settlements-table-wrap">
                    <table className="settlements-table">
                        <thead>
                            <tr>
                                <th>Date</th>
                                <th>Truck</th>
                                <th>Gallons</th>
                                <th>Price/gal</th>
                                <th>Total</th>
                                <th>Card / Vendor</th>
                                <th>Deducted</th>
                            </tr>
                        </thead>
                        <tbody>
                            {filtered.length === 0 ? (
                                <tr>
                                    <td colSpan={7} className="text-white-dark">
                                        No fuel purchases in this range.
                                    </td>
                                </tr>
                            ) : (
                                filtered.map((stop) => (
                                    <tr key={stop.id}>
                                        <td>{stop.purchasedAt.slice(0, 10)}</td>
                                        <td>{stop.vehicleExternalId || '—'}</td>
                                        <td className="tabular-nums">{stop.gallons.toFixed(2)}</td>
                                        <td className="tabular-nums">{stop.pricePerGallon != null ? `$${stop.pricePerGallon.toFixed(3)}` : '—'}</td>
                                        <td className="tabular-nums">{formatCents(stop.totalCents)}</td>
                                        <td>{stop.vendor || stop.paymentMethod || '—'}</td>
                                        <td>
                                            {stop.deductedSettlementId ? (
                                                <Link href={`/settlements/${stop.deductedSettlementId}`} className="text-primary hover:underline">
                                                    {stop.deductedStatementNumber}
                                                </Link>
                                            ) : (
                                                <Link href="/settlements/new" className="text-primary hover:underline">
                                                    Include in next settlement
                                                </Link>
                                            )}
                                        </td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    );
}
