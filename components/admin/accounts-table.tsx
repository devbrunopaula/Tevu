'use client';

import StatusPill from '@/components/admin/status-pill';
import { deactivateAccountAction, reactivateAccountAction } from '@/lib/admin/actions';
import { formatDate, formatMoney, formatRelative, planLabel, sourceLabel, toCsv } from '@/lib/admin/format';
import { platformHasPermission, type PlatformStaffRole } from '@/lib/admin/permissions';
import type { AdminAccountRow } from '@/lib/admin/queries';
import { toast } from '@/lib/ui/toast';
import Link from 'next/link';
import { useMemo, useState } from 'react';

const FILTERS = [
    ['all', 'All'],
    ['trialing', 'Trial'],
    ['active', 'Active'],
    ['past_due', 'Past due'],
    ['deactivated', 'Suspended/Deactivated'],
    ['pending', 'Pending approval'],
] as const;

export default function AccountsTable({ accounts, role }: { accounts: AdminAccountRow[]; role: PlatformStaffRole }) {
    const [status, setStatus] = useState<(typeof FILTERS)[number][0]>('all');
    const [query, setQuery] = useState('');
    const [plan, setPlan] = useState('all');
    const [mode, setMode] = useState('all');
    const [source, setSource] = useState('all');
    const [selected, setSelected] = useState<string[]>([]);
    const [page, setPage] = useState(1);
    const pageSize = 12;
    const canDeactivate = platformHasPermission(role, 'accounts.deactivate');
    const canCreate = platformHasPermission(role, 'accounts.create');

    const filtered = useMemo(() => {
        return accounts.filter((account) => {
            if (status === 'trialing' && account.status !== 'trialing') return false;
            if (status === 'active' && account.status !== 'active') return false;
            if (status === 'past_due' && account.status !== 'past_due') return false;
            if (status === 'deactivated' && !['deactivated', 'suspended', 'canceled'].includes(account.status)) return false;
            if (status === 'pending' && account.status !== 'pending') return false;
            if (plan !== 'all' && account.plan_tier !== plan) return false;
            if (mode !== 'all' && account.operating_mode !== mode) return false;
            if (source !== 'all' && account.signup_source !== source) return false;
            const hay = `${account.name} ${account.owner_name ?? ''} ${account.owner_email ?? ''}`.toLowerCase();
            return hay.includes(query.toLowerCase());
        });
    }, [accounts, status, plan, mode, source, query]);

    const counts = {
        all: accounts.length,
        trialing: accounts.filter((row) => row.status === 'trialing').length,
        active: accounts.filter((row) => row.status === 'active').length,
        past_due: accounts.filter((row) => row.status === 'past_due').length,
        deactivated: accounts.filter((row) => ['deactivated', 'suspended', 'canceled'].includes(row.status)).length,
        pending: accounts.filter((row) => row.status === 'pending').length,
    };

    const pageRows = filtered.slice((page - 1) * pageSize, page * pageSize);
    const weekAgo = Date.now() - 7 * 86400000;

    function exportCsv(rows: AdminAccountRow[]) {
        const csv = toCsv(
            ['Company', 'Owner', 'Plan', 'Status', 'MRR', 'Trucks', 'Users', 'Trial ends', 'Last active', 'Created', 'Source'],
            rows.map((row) => [row.name, row.owner_email, row.plan_tier, row.status, row.mrr_cents, row.truck_count, row.user_count, row.trial_ends_at, row.last_active_at, row.created_at, row.signup_source]),
        );
        const blob = new Blob([csv], { type: 'text/csv' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = 'tevu-accounts.csv';
        link.click();
        URL.revokeObjectURL(url);
        toast.success('CSV exported.');
    }

    async function deactivateSelected() {
        if (!canDeactivate) {
            toast.error('You do not have permission to deactivate accounts.');
            return;
        }
        for (const id of selected) {
            const data = new FormData();
            data.set('tenantId', id);
            data.set('reason', 'other');
            data.set('note', 'Bulk deactivation from Accounts');
            const result = await deactivateAccountAction(data);
            if (!result.ok) {
                toast.error(result.error);
                return;
            }
        }
        toast.success('Selected accounts deactivated.');
        setSelected([]);
    }

    return (
        <div className="space-y-[10px]">
            <div className="flex flex-wrap items-center justify-between gap-[10px]">
                <div>
                    <h1 className="text-2xl font-bold">Accounts</h1>
                    <p className="text-sm text-white-dark">All companies on Tevu · {accounts.length} accounts</p>
                </div>
                <div className="flex gap-2">
                    <button type="button" className="btn btn-outline-primary" onClick={() => exportCsv(filtered)}>
                        Export CSV
                    </button>
                    {canCreate ? (
                        <Link href="/admin/accounts/new" className="btn btn-primary">
                            Create account
                        </Link>
                    ) : (
                        <button type="button" className="btn btn-primary" disabled title="Your role cannot create accounts">
                            Create account
                        </button>
                    )}
                </div>
            </div>
            <div className="flex flex-wrap gap-2">
                {FILTERS.map(([id, label]) => (
                    <button key={id} type="button" onClick={() => { setStatus(id); setPage(1); }} className={`rounded-full px-3 py-1 text-sm ${status === id ? 'bg-[#001C56] text-white' : 'bg-white'}`}>
                        {label} {counts[id]}
                    </button>
                ))}
            </div>
            <div className="flex flex-wrap gap-2">
                <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search accounts" className="form-input max-w-xs" />
                <select value={plan} onChange={(event) => setPlan(event.target.value)} className="form-select w-auto">
                    <option value="all">Plan: All</option>
                    <option value="solo">Solo</option>
                    <option value="fleet">Fleet</option>
                    <option value="enterprise">Enterprise</option>
                </select>
                <select value={mode} onChange={(event) => setMode(event.target.value)} className="form-select w-auto">
                    <option value="all">Mode: All</option>
                    <option value="leased_on">Leased-on</option>
                    <option value="own_authority">Own authority</option>
                </select>
                <select value={source} onChange={(event) => setSource(event.target.value)} className="form-select w-auto">
                    <option value="all">Source: All</option>
                    <option value="self_serve">Self-serve</option>
                    <option value="admin_invite">Admin invite</option>
                </select>
            </div>
            {selected.length > 0 ? (
                <div className="flex flex-wrap items-center gap-2 rounded-md bg-[#4361ee]/10 px-3 py-2 text-sm">
                    <span>{selected.length} selected</span>
                    <button type="button" className="btn btn-outline-primary btn-sm" onClick={() => exportCsv(accounts.filter((row) => selected.includes(row.id)))}>
                        Export selected
                    </button>
                    <button type="button" className="btn btn-outline-danger btn-sm" disabled={!canDeactivate} title={canDeactivate ? 'Deactivate selected' : 'Your role cannot deactivate accounts'} onClick={() => void deactivateSelected()}>
                        Deactivate
                    </button>
                </div>
            ) : null}
            <div className="panel overflow-x-auto">
                <table className="w-full min-w-[960px] text-sm">
                    <thead>
                        <tr className="text-left text-white-dark">
                            <th className="py-2">
                                <input
                                    type="checkbox"
                                    checked={pageRows.length > 0 && pageRows.every((row) => selected.includes(row.id))}
                                    onChange={(event) => setSelected(event.target.checked ? pageRows.map((row) => row.id) : [])}
                                />
                            </th>
                            <th>Company</th>
                            <th>Owner</th>
                            <th>Plan</th>
                            <th>Status</th>
                            <th>MRR</th>
                            <th>Trucks</th>
                            <th>Users</th>
                            <th>Trial ends</th>
                            <th>Last active</th>
                            <th>Created</th>
                            <th>Source</th>
                        </tr>
                    </thead>
                    <tbody>
                        {pageRows.map((account) => {
                            const isNew = account.signup_source === 'self_serve' && !account.admin_seen_at && new Date(account.created_at).getTime() >= weekAgo;
                            return (
                                <tr key={account.id} className="border-t border-[#e0e6ed]">
                                    <td>
                                        <input type="checkbox" checked={selected.includes(account.id)} onChange={(event) => setSelected(event.target.checked ? [...selected, account.id] : selected.filter((id) => id !== account.id))} />
                                    </td>
                                    <td className="py-2">
                                        <Link href={`/admin/accounts/${account.id}`} className="font-semibold text-primary">
                                            {account.name}
                                        </Link>
                                        {isNew ? <span className="ml-2 rounded bg-[#00ab55] px-1.5 py-0.5 text-[10px] font-bold text-white">NEW</span> : null}
                                        <div className="text-xs text-white-dark">{account.operating_mode === 'own_authority' ? 'Own authority' : 'Leased-on carrier'}</div>
                                    </td>
                                    <td>
                                        <div>{account.owner_name ?? '—'}</div>
                                        <div className="text-xs text-white-dark">{account.owner_email ?? 'Invite pending'}</div>
                                    </td>
                                    <td>{planLabel(account.plan_tier)}</td>
                                    <td>
                                        <StatusPill status={account.status} />
                                    </td>
                                    <td>{formatMoney(account.mrr_cents)}</td>
                                    <td>{account.truck_count}</td>
                                    <td>{account.user_count}</td>
                                    <td>{formatDate(account.trial_ends_at)}</td>
                                    <td>{formatRelative(account.last_active_at)}</td>
                                    <td>{formatDate(account.created_at)}</td>
                                    <td>{sourceLabel(account.signup_source)}</td>
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
                <div className="mt-3 flex items-center justify-between text-sm">
                    <span>
                        Showing {pageRows.length} of {filtered.length} accounts
                    </span>
                    <div className="flex gap-2">
                        <button type="button" className="btn btn-outline-primary btn-sm" disabled={page === 1} onClick={() => setPage((value) => value - 1)}>
                            Prev
                        </button>
                        <button type="button" className="btn btn-outline-primary btn-sm" disabled={page * pageSize >= filtered.length} onClick={() => setPage((value) => value + 1)}>
                            Next
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
}

export async function reactivateFromTable(tenantId: string) {
    const data = new FormData();
    data.set('tenantId', tenantId);
    return reactivateAccountAction(data);
}
