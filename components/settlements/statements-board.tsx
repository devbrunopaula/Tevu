'use client';

import { approveSettlement, markSettlementPaid } from '@/app/(defaults)/settlements/actions';
import { SettlementStatusPill } from '@/components/settlements/status-pill';
import { formatCents } from '@/lib/ratecon-parser';
import { DRIVER_TYPE_LABELS, SETTLEMENT_STATUSES, type DriverType, type SettlementRecord, type SettlementStatus, type SettlementViewMode } from '@/lib/settlements/types';
import Link from 'next/link';
import { toast } from '@/lib/ui/toast';
import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';

type StatusFilter = 'all' | SettlementStatus;
type TypeFilter = 'all' | DriverType;

export function StatementsBoard({
    settlements,
    error,
    hasCarrier,
}: {
    settlements: SettlementRecord[];
    error: string | null;
    hasCarrier: boolean;
}) {
    const router = useRouter();
    const [view, setView] = useState<SettlementViewMode>('driver');
    const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
    const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
    const [busyId, setBusyId] = useState<string | null>(null);
    const [notice, setNotice] = useState<string | null>(null);

    const filtered = useMemo(() => {
        return settlements.filter((row) => {
            if (typeFilter !== 'all' && row.driverType !== typeFilter) {
                return false;
            }
            if (statusFilter !== 'all' && row.status !== statusFilter) {
                return false;
            }
            return true;
        });
    }, [settlements, statusFilter, typeFilter]);

    const kpis = useMemo(() => {
        const pending = settlements.filter((row) => row.status !== 'paid').reduce((sum, row) => sum + row.netPayCents, 0);
        const paid = settlements.filter((row) => row.status === 'paid').reduce((sum, row) => sum + row.netPayCents, 0);
        const deductions = settlements.reduce((sum, row) => sum + row.deductionsCents, 0);
        const ready = settlements.filter((row) => row.status === 'approved').length;
        return { pending, paid, deductions, ready };
    }, [settlements]);

    async function onApprove(id: string) {
        setBusyId(id);
        const result = await approveSettlement(id);
        setBusyId(null);
        setNotice(result.ok ? 'Statement approved.' : result.error);
        if (result.ok) {
            toast.success('Statement approved');
        } else {
            toast.error(result.error);
        }
        router.refresh();
    }

    async function onPaid(id: string) {
        const method = window.prompt('Payment method', 'ACH');
        const reference = window.prompt('Payment reference', '');
        if (!method || !reference) {
            return;
        }
        setBusyId(id);
        const result = await markSettlementPaid(id, method, reference);
        setBusyId(null);
        setNotice(result.ok ? 'Statement marked paid.' : result.error);
        if (result.ok) {
            toast.success('Statement marked paid');
        } else {
            toast.error(result.error);
        }
        router.refresh();
    }

    if (!hasCarrier) {
        return (
            <div className="panel">
                <h1 className="tevu-page-title">Settlements</h1>
                <p className="mt-2 text-white-dark">Settlements are stored on a carrier account. This profile does not have an active membership.</p>
            </div>
        );
    }

    return (
        <div className="settlements-stack">
            <div className="flex min-w-0 flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
                <h1 className="tevu-page-title">Settlements</h1>
                <Link href="/settlements/new" className="btn btn-primary settlements-run-cta">
                    + Run Settlement
                </Link>
            </div>

            <div className="settlements-toolbar">
                <div className="settlements-view-switch" role="group" aria-label="View by driver or truck">
                    <button type="button" className={view === 'driver' ? 'btn btn-primary btn-sm' : 'btn btn-outline-primary btn-sm'} onClick={() => setView('driver')}>
                        By Driver
                    </button>
                    <button type="button" className={view === 'truck' ? 'btn btn-primary btn-sm' : 'btn btn-outline-primary btn-sm'} onClick={() => setView('truck')}>
                        By Truck
                    </button>
                </div>
                <label className="settlements-filter">
                    <span className="sr-only">Driver type</span>
                    <select className="form-select" value={typeFilter} onChange={(event) => setTypeFilter(event.target.value as TypeFilter)}>
                        <option value="all">All Driver Types</option>
                        <option value="owner_operator">Owner-Operator</option>
                        <option value="company_driver">Company Driver</option>
                        <option value="team">Team</option>
                    </select>
                </label>
                <label className="settlements-filter">
                    <span className="sr-only">Status</span>
                    <select className="form-select" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as StatusFilter)}>
                        <option value="all">All</option>
                        {SETTLEMENT_STATUSES.map((status) => (
                            <option key={status} value={status}>
                                {status === 'draft' ? 'Draft' : status === 'approved' ? 'Approved' : 'Paid'}
                            </option>
                        ))}
                    </select>
                </label>
            </div>

            <div className="settlements-kpi-grid">
                <KpiCard label="Total Pending Pay" value={formatCents(kpis.pending)} />
                <KpiCard label="Paid This Period" value={formatCents(kpis.paid)} />
                <KpiCard label="Total Deductions" value={formatCents(kpis.deductions)} />
                <KpiCard label="Statements Ready" value={String(kpis.ready)} />
            </div>

            {error ? <p className="text-sm text-danger">{error}</p> : null}
            {notice ? <p className="text-sm text-white-dark">{notice}</p> : null}

            <div className="settlements-mobile-cards md:hidden">
                {filtered.length === 0 ? (
                    <div className="panel">
                        <p className="text-white-dark">No statements match these filters. Run a settlement to create the first draft.</p>
                    </div>
                ) : (
                    filtered.map((row) => (
                        <div key={row.id} className="panel settlements-mobile-card">
                            <div className="flex items-start justify-between gap-3">
                                <div className="min-w-0">
                                    <p className="font-semibold text-black dark:text-white-light">{row.statementNumber}</p>
                                    <p className="text-sm text-white-dark">{view === 'truck' ? row.truckLabel || '—' : row.driverName}</p>
                                </div>
                                <SettlementStatusPill status={row.status} />
                            </div>
                            <dl className="settlements-mobile-meta">
                                <div>
                                    <dt>Driver Type</dt>
                                    <dd>{DRIVER_TYPE_LABELS[row.driverType]}</dd>
                                </div>
                                <div>
                                    <dt>Pay Period</dt>
                                    <dd>
                                        {row.periodStart} → {row.periodEnd}
                                    </dd>
                                </div>
                                <div>
                                    <dt>Loads</dt>
                                    <dd>{row.loadsCount}</dd>
                                </div>
                                <div>
                                    <dt>Gross Pay</dt>
                                    <dd className="tabular-nums">{formatCents(row.grossPayCents)}</dd>
                                </div>
                                <div>
                                    <dt>Deductions</dt>
                                    <dd className="tabular-nums">{formatCents(row.deductionsCents)}</dd>
                                </div>
                                <div>
                                    <dt>Net Pay</dt>
                                    <dd className="tabular-nums font-semibold">{formatCents(row.netPayCents)}</dd>
                                </div>
                            </dl>
                            <div className="settlements-row-actions">
                                <Link href={`/settlements/${row.id}`} className="text-primary hover:underline">
                                    View
                                </Link>
                                {row.status === 'draft' ? (
                                    <button type="button" className="text-primary hover:underline" disabled={busyId === row.id} onClick={() => onApprove(row.id)}>
                                        Approve
                                    </button>
                                ) : null}
                                {row.status === 'approved' ? (
                                    <button type="button" className="text-primary hover:underline" disabled={busyId === row.id} onClick={() => onPaid(row.id)}>
                                        Mark Paid
                                    </button>
                                ) : null}
                                <Link href={`/settlements/${row.id}?print=1`} className="text-primary hover:underline">
                                    Print/PDF
                                </Link>
                            </div>
                        </div>
                    ))
                )}
            </div>

            <div className="panel settlements-table-panel hidden md:block">
                <div className="settlements-table-wrap">
                    <table className="settlements-table">
                        <thead>
                            <tr>
                                <th>Statement #</th>
                                <th>{view === 'truck' ? 'Truck' : 'Driver'}</th>
                                <th>Driver Type</th>
                                <th>Pay Period</th>
                                <th>Loads</th>
                                <th>Gross Pay</th>
                                <th>Deductions</th>
                                <th>Net Pay</th>
                                <th>Status</th>
                                <th>Actions</th>
                            </tr>
                        </thead>
                        <tbody>
                            {filtered.length === 0 ? (
                                <tr>
                                    <td colSpan={10} className="text-white-dark">
                                        No statements match these filters. Run a settlement to create the first draft.
                                    </td>
                                </tr>
                            ) : (
                                filtered.map((row) => (
                                    <tr key={row.id}>
                                        <td className="font-semibold">{row.statementNumber}</td>
                                        <td>{view === 'truck' ? row.truckLabel || '—' : row.driverName}</td>
                                        <td>{DRIVER_TYPE_LABELS[row.driverType]}</td>
                                        <td>
                                            {row.periodStart} → {row.periodEnd}
                                        </td>
                                        <td>{row.loadsCount}</td>
                                        <td className="tabular-nums">{formatCents(row.grossPayCents)}</td>
                                        <td className="tabular-nums">{formatCents(row.deductionsCents)}</td>
                                        <td className="tabular-nums font-semibold">{formatCents(row.netPayCents)}</td>
                                        <td>
                                            <SettlementStatusPill status={row.status} />
                                        </td>
                                        <td>
                                            <div className="settlements-row-actions">
                                                <Link href={`/settlements/${row.id}`} className="text-primary hover:underline">
                                                    View
                                                </Link>
                                                {row.status === 'draft' ? (
                                                    <button type="button" className="text-primary hover:underline" disabled={busyId === row.id} onClick={() => onApprove(row.id)}>
                                                        Approve
                                                    </button>
                                                ) : null}
                                                {row.status === 'approved' ? (
                                                    <button type="button" className="text-primary hover:underline" disabled={busyId === row.id} onClick={() => onPaid(row.id)}>
                                                        Mark Paid
                                                    </button>
                                                ) : null}
                                                <Link href={`/settlements/${row.id}?print=1`} className="text-primary hover:underline">
                                                    Print/PDF
                                                </Link>
                                            </div>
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

function KpiCard({ label, value }: { label: string; value: string }) {
    return (
        <div className="panel settlements-kpi-card">
            <p className="text-xs font-semibold uppercase tracking-wide text-white-dark">{label}</p>
            <p className="mt-2 text-2xl font-extrabold tabular-nums text-black dark:text-white-light">{value}</p>
        </div>
    );
}
