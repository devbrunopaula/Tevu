'use client';

import { approveSettlement, markSettlementPaid, previewDraftAction, saveSettlementDraft } from '@/app/(defaults)/settlements/actions';
import { SettlementPdfDownloadLink } from '@/components/settlements/settlement-pdf-download-link';
import { SettlementStatusPill } from '@/components/settlements/status-pill';
import { formatCents } from '@/lib/ratecon-parser';
import { breakdownFromItems, statementsToCsv } from '@/lib/settlements/calc';
import type { PayPlanRecord, SettlementDriverOption, SettlementItemRecord, SettlementRecord, SettlementViewMode } from '@/lib/settlements/types';
import { toast } from '@/lib/ui/toast';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';

type DraftItem = {
    kind: SettlementItemRecord['kind'];
    loadId?: string | null;
    fuelPurchaseId?: string | null;
    deductionRuleId?: string | null;
    description: string;
    amountCents: number;
    included: boolean;
};

export function SettlementBuilder({
    drivers,
    plans,
    initial,
    readOnly = false,
    printMode = false,
}: {
    drivers: SettlementDriverOption[];
    plans: PayPlanRecord[];
    initial?: SettlementRecord | null;
    readOnly?: boolean;
    printMode?: boolean;
}) {
    const router = useRouter();
    const [viewMode, setViewMode] = useState<SettlementViewMode>('driver');
    const [driverUserId, setDriverUserId] = useState(initial?.driverUserId ?? drivers[0]?.userId ?? '');
    const selectedDriver = drivers.find((row) => row.userId === driverUserId) ?? drivers[0] ?? null;
    const [payPlanId, setPayPlanId] = useState(initial?.payPlanId ?? selectedDriver?.payPlanId ?? plans[0]?.id ?? '');
    const [periodStart, setPeriodStart] = useState(initial?.periodStart ?? defaultPeriod().start);
    const [periodEnd, setPeriodEnd] = useState(initial?.periodEnd ?? defaultPeriod().end);
    const [items, setItems] = useState<DraftItem[]>(
        initial?.items.map((item) => ({
            kind: item.kind,
            loadId: item.loadId,
            fuelPurchaseId: item.fuelPurchaseId,
            deductionRuleId: item.deductionRuleId,
            description: item.description,
            amountCents: item.amountCents,
            included: item.included,
        })) ?? [],
    );
    const [busy, setBusy] = useState(false);
    const [notice, setNotice] = useState<string | null>(null);
    const locked = readOnly || (initial != null && initial.status !== 'draft');

    useEffect(() => {
        if (printMode) {
            window.print();
        }
    }, [printMode]);

    useEffect(() => {
        if (selectedDriver?.payPlanId && !initial) {
            setPayPlanId(selectedDriver.payPlanId);
        }
    }, [initial, selectedDriver]);

    const totals = useMemo(() => breakdownFromItems(items), [items]);

    async function pullEligible() {
        if (!driverUserId || !payPlanId) {
            setNotice('Choose a driver and pay plan.');
            return;
        }
        setBusy(true);
        const result = await previewDraftAction({ driverUserId, payPlanId, viewMode, periodStart, periodEnd });
        setBusy(false);
        if (!result.ok) {
            setNotice(result.error);
            toast.error(result.error);
            return;
        }
        setItems(result.items);
        const loadCount = result.items.filter((item) => item.kind === 'load').length;
        const message = `Pulled ${loadCount} delivered loads.`;
        setNotice(message);
        toast.success(loadCount > 0 ? message : 'Loads pulled');
    }

    function toggleItem(index: number) {
        setItems((current) => current.map((item, itemIndex) => (itemIndex === index ? { ...item, included: !item.included } : item)));
    }

    function addLine(kind: DraftItem['kind'], description: string) {
        const raw = window.prompt(`${description} amount in dollars`, '0');
        if (raw == null) {
            return;
        }
        const amount = Math.round(Number(raw) * 100);
        if (!Number.isFinite(amount) || amount < 0) {
            setNotice('Enter a valid amount.');
            return;
        }
        setItems((current) => [...current, { kind, description, amountCents: amount, included: true }]);
    }

    async function saveDraft() {
        setBusy(true);
        const result = await saveSettlementDraft({
            id: initial?.id,
            driverUserId,
            payPlanId,
            viewMode,
            periodStart,
            periodEnd,
            items,
        });
        setBusy(false);
        if (!result.ok) {
            setNotice(result.error);
            toast.error(result.error);
            return;
        }
        toast.success('Settlement draft saved');
        router.push(`/settlements/${result.id}`);
        router.refresh();
    }

    async function approve() {
        if (!initial?.id) {
            await saveDraft();
            return;
        }
        setBusy(true);
        const saved = await saveSettlementDraft({ id: initial.id, driverUserId, payPlanId, viewMode, periodStart, periodEnd, items });
        if (!saved.ok) {
            setBusy(false);
            setNotice(saved.error);
            toast.error(saved.error);
            return;
        }
        const result = await approveSettlement(initial.id);
        setBusy(false);
        setNotice(result.ok ? 'Statement approved.' : result.error);
        if (result.ok) {
            toast.success('Statement approved');
        } else {
            toast.error(result.error);
        }
        router.refresh();
    }

    async function markPaid() {
        if (!initial?.id) {
            return;
        }
        const method = window.prompt('Payment method', 'ACH');
        const reference = window.prompt('Payment reference', '');
        if (!method || !reference) {
            return;
        }
        setBusy(true);
        const result = await markSettlementPaid(initial.id, method, reference);
        setBusy(false);
        setNotice(result.ok ? 'Statement marked paid.' : result.error);
        if (result.ok) {
            toast.success('Statement marked paid');
        } else {
            toast.error(result.error);
        }
        router.refresh();
    }

    function exportCsv() {
        const csv = statementsToCsv([
            {
                statementNumber: initial?.statementNumber ?? 'DRAFT',
                driverName: selectedDriver?.name ?? initial?.driverName ?? '',
                truckLabel: selectedDriver?.truckLabel ?? initial?.truckLabel ?? null,
                driverType: selectedDriver?.driverType ?? initial?.driverType ?? 'company_driver',
                periodStart,
                periodEnd,
                loadsCount: totals.loadsCount,
                grossPayCents: totals.grossPayCents,
                deductionsCents: totals.deductionsCents,
                netPayCents: totals.netPayCents,
                status: initial?.status ?? 'draft',
            },
        ]);
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `${initial?.statementNumber ?? 'settlement'}.csv`;
        link.click();
        URL.revokeObjectURL(url);
    }

    return (
        <div className={`settlements-stack ${printMode ? 'settlements-print' : ''}`}>
            <div className="flex min-w-0 flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
                <div>
                    <h1 className="tevu-page-title">{initial ? initial.statementNumber : 'Run Settlement'}</h1>
                    {initial ? (
                        <div className="mt-2">
                            <SettlementStatusPill status={initial.status} />
                        </div>
                    ) : null}
                </div>
                <div className="settlements-toolbar">
                    {initial?.id ? (
                        <SettlementPdfDownloadLink settlementId={initial.id} className="btn btn-outline-primary btn-sm" />
                    ) : null}
                    {initial ? (
                        <button type="button" className="btn btn-outline-primary btn-sm" onClick={() => window.print()}>
                            Print
                        </button>
                    ) : null}
                    <button type="button" className="btn btn-outline-primary btn-sm" onClick={exportCsv}>
                        CSV export
                    </button>
                </div>
            </div>

            <div className="panel settlements-builder-fields">
                <div className="settlements-view-switch" role="group" aria-label="Settle by driver or truck">
                    <button type="button" className={viewMode === 'driver' ? 'btn btn-primary btn-sm' : 'btn btn-outline-primary btn-sm'} disabled={locked} onClick={() => setViewMode('driver')}>
                        By Driver
                    </button>
                    <button type="button" className={viewMode === 'truck' ? 'btn btn-primary btn-sm' : 'btn btn-outline-primary btn-sm'} disabled={locked} onClick={() => setViewMode('truck')}>
                        By Truck
                    </button>
                </div>
                <label className="settlements-field">
                    <span>{viewMode === 'truck' ? 'Truck' : 'Driver'}</span>
                    <select className="form-select" value={driverUserId} disabled={locked} onChange={(event) => setDriverUserId(event.target.value)}>
                        {drivers.map((driver) => (
                            <option key={driver.userId} value={driver.userId}>
                                {viewMode === 'truck' ? `${driver.truckLabel || 'Truck'} · ${driver.name}` : driver.name}
                            </option>
                        ))}
                    </select>
                </label>
                <label className="settlements-field">
                    <span>Pay Plan</span>
                    <select className="form-select" value={payPlanId} disabled={locked} onChange={(event) => setPayPlanId(event.target.value)}>
                        {plans.map((plan) => (
                            <option key={plan.id} value={plan.id}>
                                {plan.name}
                            </option>
                        ))}
                    </select>
                </label>
                <label className="settlements-field">
                    <span>Period start</span>
                    <input className="form-input" type="date" value={periodStart} disabled={locked} onChange={(event) => setPeriodStart(event.target.value)} />
                </label>
                <label className="settlements-field">
                    <span>Period end</span>
                    <input className="form-input" type="date" value={periodEnd} disabled={locked} onChange={(event) => setPeriodEnd(event.target.value)} />
                </label>
                {!locked ? (
                    <button type="button" className="btn btn-outline-primary" disabled={busy} onClick={pullEligible}>
                        Pull eligible loads
                    </button>
                ) : null}
            </div>

            <div className="panel settlements-table-panel">
                <div className="mb-3 flex flex-wrap gap-2">
                    {!locked ? (
                        <>
                            <button type="button" className="btn btn-outline-primary btn-sm" onClick={() => addLine('addition', 'Detention')}>
                                + Detention
                            </button>
                            <button type="button" className="btn btn-outline-primary btn-sm" onClick={() => addLine('addition', 'Layover')}>
                                + Layover
                            </button>
                            <button type="button" className="btn btn-outline-primary btn-sm" onClick={() => addLine('addition', 'Bonus')}>
                                + Bonus
                            </button>
                            <button type="button" className="btn btn-outline-primary btn-sm" onClick={() => addLine('addition', 'Reimbursement')}>
                                + Reimbursement
                            </button>
                            <button type="button" className="btn btn-outline-danger btn-sm" onClick={() => addLine('one_time_deduction', 'Advance')}>
                                + Advance
                            </button>
                            <button type="button" className="btn btn-outline-danger btn-sm" onClick={() => addLine('one_time_deduction', 'Repair')}>
                                + Repair
                            </button>
                            <button type="button" className="btn btn-outline-danger btn-sm" onClick={() => addLine('escrow', 'Escrow')}>
                                + Escrow
                            </button>
                        </>
                    ) : null}
                </div>
                <div className="settlements-table-wrap">
                    <table className="settlements-table">
                        <thead>
                            <tr>
                                <th>Include</th>
                                <th>Line</th>
                                <th>Type</th>
                                <th>Amount</th>
                            </tr>
                        </thead>
                        <tbody>
                            {items.length === 0 ? (
                                <tr>
                                    <td colSpan={4} className="text-white-dark">
                                        Choose a driver, plan, and period, then pull eligible delivered loads, fuel, and deductions.
                                    </td>
                                </tr>
                            ) : (
                                items.map((item, index) => (
                                    <tr key={`${item.kind}-${index}`}>
                                        <td>
                                            <input type="checkbox" checked={item.included} disabled={locked} onChange={() => toggleItem(index)} />
                                        </td>
                                        <td>{item.description}</td>
                                        <td className="capitalize">{item.kind.replace(/_/g, ' ')}</td>
                                        <td className="tabular-nums">{formatCents(item.amountCents)}</td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>
            </div>

            <div className="settlements-kpi-grid">
                <TotalCard label="Gross Pay" value={totals.grossPayCents} />
                <TotalCard label="Additions" value={totals.additionsCents} />
                <TotalCard label="Fuel Deductions" value={totals.fuelDeductionsCents} />
                <TotalCard label="Recurring & Escrow" value={totals.recurringEscrowCents} />
                <TotalCard label="Net Pay" value={totals.netPayCents} />
            </div>

            {notice ? <p className="text-sm text-white-dark">{notice}</p> : null}

            {!readOnly ? (
                <div className="settlements-toolbar">
                    {(!initial || initial.status === 'draft') && (
                        <button type="button" className="btn btn-outline-primary" disabled={busy} onClick={saveDraft}>
                            Save Draft
                        </button>
                    )}
                    {(!initial || initial.status === 'draft') && (
                        <button type="button" className="btn btn-primary" disabled={busy} onClick={approve}>
                            Approve Statement
                        </button>
                    )}
                    {initial?.status === 'approved' && (
                        <button type="button" className="btn btn-success" disabled={busy} onClick={markPaid}>
                            Mark Paid
                        </button>
                    )}
                </div>
            ) : null}
        </div>
    );
}

function TotalCard({ label, value }: { label: string; value: number }) {
    return (
        <div className="panel settlements-kpi-card">
            <p className="text-xs font-semibold uppercase tracking-wide text-white-dark">{label}</p>
            <p className="mt-2 text-xl font-extrabold tabular-nums text-black dark:text-white-light">{formatCents(value)}</p>
        </div>
    );
}

function defaultPeriod() {
    const end = new Date();
    const start = new Date();
    start.setDate(end.getDate() - 6);
    return { start: iso(start), end: iso(end) };
}

function iso(date: Date) {
    return date.toISOString().slice(0, 10);
}
