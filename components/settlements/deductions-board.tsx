'use client';

import { releaseEscrow, saveDeductionRule, toggleDeductionRule } from '@/app/(defaults)/settlements/actions';
import { formatCents } from '@/lib/ratecon-parser';
import {
    DEDUCTION_CATEGORIES,
    DEDUCTION_CATEGORY_LABELS,
    DEDUCTION_FREQUENCIES,
    DEDUCTION_FREQUENCY_LABELS,
    type DeductionCategory,
    type DeductionFrequency,
    type DeductionRuleRecord,
    type SettlementDriverOption,
} from '@/lib/settlements/types';
import { toast } from '@/lib/ui/toast';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

export function DeductionsBoard({ rules, drivers }: { rules: DeductionRuleRecord[]; drivers: SettlementDriverOption[] }) {
    const router = useRouter();
    const [name, setName] = useState('');
    const [category, setCategory] = useState<DeductionCategory>('insurance');
    const [frequency, setFrequency] = useState<DeductionFrequency>('per_settlement');
    const [amount, setAmount] = useState('0');
    const [driverUserId, setDriverUserId] = useState('');
    const [notice, setNotice] = useState<string | null>(null);

    async function onSave() {
        const driver = drivers.find((row) => row.userId === driverUserId);
        const result = await saveDeductionRule({
            name,
            category,
            frequency,
            amountCents: Math.round(Number(amount) * 100),
            driverUserId: driver?.userId ?? null,
            driverName: driver?.name ?? null,
            truckLabel: driver?.truckLabel ?? null,
            isEscrow: category === 'maintenance_escrow',
        });
        setNotice(result.ok ? 'Deduction rule saved.' : result.error);
        if (result.ok) {
            toast.success('Deduction rule saved');
        } else {
            toast.error(result.error);
        }
        if (result.ok) {
            setName('');
            router.refresh();
        }
    }

    return (
        <div className="settlements-stack">
            <h1 className="tevu-page-title">Deductions & Escrow</h1>
            <div className="panel settlements-builder-fields">
                <label className="settlements-field">
                    <span>Name</span>
                    <input className="form-input" value={name} onChange={(event) => setName(event.target.value)} />
                </label>
                <label className="settlements-field">
                    <span>Category</span>
                    <select className="form-select" value={category} onChange={(event) => setCategory(event.target.value as DeductionCategory)}>
                        {DEDUCTION_CATEGORIES.map((value) => (
                            <option key={value} value={value}>
                                {DEDUCTION_CATEGORY_LABELS[value]}
                            </option>
                        ))}
                    </select>
                </label>
                <label className="settlements-field">
                    <span>Frequency</span>
                    <select className="form-select" value={frequency} onChange={(event) => setFrequency(event.target.value as DeductionFrequency)}>
                        {DEDUCTION_FREQUENCIES.map((value) => (
                            <option key={value} value={value}>
                                {DEDUCTION_FREQUENCY_LABELS[value]}
                            </option>
                        ))}
                    </select>
                </label>
                <label className="settlements-field">
                    <span>Amount</span>
                    <input className="form-input" value={amount} onChange={(event) => setAmount(event.target.value)} />
                </label>
                <label className="settlements-field">
                    <span>Driver / Truck</span>
                    <select className="form-select" value={driverUserId} onChange={(event) => setDriverUserId(event.target.value)}>
                        <option value="">All assigned units</option>
                        {drivers.map((driver) => (
                            <option key={driver.userId} value={driver.userId}>
                                {driver.name}
                                {driver.truckLabel ? ` · ${driver.truckLabel}` : ''}
                            </option>
                        ))}
                    </select>
                </label>
                <button type="button" className="btn btn-primary" onClick={onSave}>
                    Save rule
                </button>
            </div>
            {notice ? <p className="text-sm text-white-dark">{notice}</p> : null}
            <div className="panel settlements-table-panel">
                <div className="settlements-table-wrap">
                    <table className="settlements-table">
                        <thead>
                            <tr>
                                <th>Rule</th>
                                <th>Category</th>
                                <th>Frequency</th>
                                <th>Assigned</th>
                                <th>Amount</th>
                                <th>Escrow</th>
                                <th>Active</th>
                            </tr>
                        </thead>
                        <tbody>
                            {rules.length === 0 ? (
                                <tr>
                                    <td colSpan={7} className="text-white-dark">
                                        No deduction rules yet.
                                    </td>
                                </tr>
                            ) : (
                                rules.map((rule) => (
                                    <tr key={rule.id}>
                                        <td className="font-semibold">{rule.name}</td>
                                        <td>{DEDUCTION_CATEGORY_LABELS[rule.category]}</td>
                                        <td>{DEDUCTION_FREQUENCY_LABELS[rule.frequency]}</td>
                                        <td>{rule.driverName || rule.truckLabel || 'All'}</td>
                                        <td className="tabular-nums">{formatCents(rule.amountCents)}</td>
                                        <td>
                                            {rule.isEscrow ? (
                                                <div>
                                                    <p className="tabular-nums">{formatCents(rule.escrowBalanceCents)}</p>
                                                    <button
                                                        type="button"
                                                        className="text-primary hover:underline"
                                                        onClick={async () => {
                                                            const raw = window.prompt('Release amount in dollars', '0');
                                                            if (!raw) return;
                                                            const result = await releaseEscrow(rule.id, Math.round(Number(raw) * 100), 'Escrow release');
                                                            setNotice(result.ok ? 'Escrow released.' : result.error);
                                                            if (result.ok) {
                                                                toast.success('Escrow released');
                                                            } else {
                                                                toast.error(result.error);
                                                            }
                                                            router.refresh();
                                                        }}
                                                    >
                                                        Release
                                                    </button>
                                                    {rule.escrowHistory.length > 0 ? (
                                                        <p className="text-xs text-white-dark">{rule.escrowHistory.length} history entries</p>
                                                    ) : null}
                                                </div>
                                            ) : (
                                                '—'
                                            )}
                                        </td>
                                        <td>
                                            <button
                                                type="button"
                                                className="text-primary hover:underline"
                                                onClick={async () => {
                                                    const result = await toggleDeductionRule(rule.id, !rule.isActive);
                                                    if (result.ok) {
                                                        toast.success(rule.isActive ? 'Rule deactivated' : 'Rule activated');
                                                    } else {
                                                        toast.error(result.error);
                                                    }
                                                    router.refresh();
                                                }}
                                            >
                                                {rule.isActive ? 'On' : 'Off'}
                                            </button>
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
