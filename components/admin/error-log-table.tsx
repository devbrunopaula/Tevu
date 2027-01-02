'use client';

import { setErrorGroupStatusAction } from '@/lib/admin/actions';
import { formatDate, toCsv } from '@/lib/admin/format';
import { platformHasPermission, type PlatformStaffRole } from '@/lib/admin/permissions';
import { toast } from '@/lib/ui/toast';
import Link from 'next/link';
import { useMemo, useState } from 'react';

type ErrorRow = Record<string, unknown>;

export default function ErrorLogTable({
    rows,
    groups,
    role,
    initialRequestId,
}: {
    rows: ErrorRow[];
    groups: Array<{ fingerprint: string; status: string }>;
    role: PlatformStaffRole;
    initialRequestId?: string;
}) {
    const [query, setQuery] = useState(initialRequestId ?? '');
    const [source, setSource] = useState('all');
    const [open, setOpen] = useState<string | null>(null);
    const canResolve = platformHasPermission(role, 'errors.resolve');
    const canStack = platformHasPermission(role, 'errors.stack');
    const statusByPrint = useMemo(() => Object.fromEntries(groups.map((group) => [group.fingerprint, group.status])), [groups]);

    const filtered = rows.filter((row) => {
        if (source !== 'all' && row.source !== source) return false;
        const hay = `${row.request_id ?? ''} ${row.message ?? ''} ${row.route ?? ''} ${row.fingerprint ?? ''}`.toLowerCase();
        return hay.includes(query.toLowerCase());
    });

    const grouped = useMemo(() => {
        const map = new Map<string, ErrorRow[]>();
        for (const row of filtered) {
            const key = String(row.fingerprint ?? 'unknown');
            map.set(key, [...(map.get(key) ?? []), row]);
        }
        return Array.from(map.entries());
    }, [filtered]);

    function exportCsv() {
        const csv = toCsv(
            ['Fingerprint', 'Count', 'Status', 'Last seen', 'Route', 'Message'],
            grouped.map(([fingerprint, items]) => [fingerprint, items.length, statusByPrint[fingerprint] ?? 'open', items[0]?.occurred_at, items[0]?.route, items[0]?.message]),
        );
        const blob = new Blob([csv], { type: 'text/csv' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = 'tevu-error-log.csv';
        link.click();
        URL.revokeObjectURL(url);
        toast.success('CSV exported.');
    }

    async function setStatus(fingerprint: string, status: string) {
        const data = new FormData();
        data.set('fingerprint', fingerprint);
        data.set('status', status);
        const result = await setErrorGroupStatusAction(data);
        if (result.ok) toast.success(result.message || 'Updated.');
        else toast.error(result.error);
    }

    return (
        <div className="space-y-[10px]">
            <div className="flex flex-wrap items-center justify-between gap-[10px]">
                <div>
                    <h1 className="text-2xl font-bold">Error Log</h1>
                    <p className="text-sm text-white-dark">Self-hosted errors across every account. Retention is 90 days.</p>
                </div>
                <button type="button" className="btn btn-outline-primary" onClick={exportCsv}>
                    Export CSV
                </button>
            </div>
            <div className="flex flex-wrap gap-2">
                <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search Error ID, route, message" className="form-input max-w-sm" />
                <select value={source} onChange={(event) => setSource(event.target.value)} className="form-select w-auto">
                    <option value="all">Source: All</option>
                    <option value="server">Server</option>
                    <option value="client">Client</option>
                    <option value="api">API</option>
                    <option value="edge">Edge</option>
                </select>
            </div>
            <div className="panel overflow-x-auto">
                <table className="w-full text-sm">
                    <thead>
                        <tr className="text-left text-white-dark">
                            <th className="py-2">Fingerprint</th>
                            <th>Count</th>
                            <th>Accounts</th>
                            <th>First / last seen</th>
                            <th>Version</th>
                            <th>Status</th>
                        </tr>
                    </thead>
                    <tbody>
                        {grouped.length === 0 ? (
                            <tr>
                                <td colSpan={6} className="py-4 text-white-dark">
                                    <div>No errors recorded.</div>
                                    <div className="mt-1 text-xs">Errors appear here automatically. Customers see an Error ID on the error page.</div>
                                </td>
                            </tr>
                        ) : (
                            grouped.map(([fingerprint, items]) => {
                                const tenants = new Set(items.map((item) => String(item.tenant_id ?? '')));
                                return (
                                    <tr key={fingerprint} className="border-t border-[#e0e6ed] align-top">
                                        <td className="py-2">
                                            <button type="button" className="font-semibold text-primary" onClick={() => setOpen(open === fingerprint ? null : fingerprint)}>
                                                {fingerprint}
                                            </button>
                                            <div className="text-xs text-white-dark">{String(items[0]?.message ?? '')}</div>
                                            {open === fingerprint ? (
                                                <ul className="mt-2 space-y-2">
                                                    {items.map((item) => (
                                                        <li key={String(item.id)} className="rounded border border-[#e0e6ed] p-2 text-xs">
                                                            <div>
                                                                {formatDate(String(item.occurred_at))} · {String(item.route ?? '')} · {String(item.request_id)}
                                                            </div>
                                                            <div>
                                                                User {String(item.user_id ?? '—')} · {String(item.device ?? '')} {String(item.browser ?? '')}
                                                            </div>
                                                            {item.tenant_id ? (
                                                                <Link href={`/admin/accounts/${String(item.tenant_id)}?tab=errors&user=${String(item.user_id ?? '')}`} className="text-primary">
                                                                    Open account
                                                                </Link>
                                                            ) : null}
                                                            {canStack ? <pre className="mt-1 overflow-x-auto">{String(item.stack ?? '')}</pre> : null}
                                                        </li>
                                                    ))}
                                                </ul>
                                            ) : null}
                                        </td>
                                        <td>{items.length}</td>
                                        <td>{tenants.size}</td>
                                        <td>
                                            {formatDate(String(items[items.length - 1]?.occurred_at))} / {formatDate(String(items[0]?.occurred_at))}
                                        </td>
                                        <td>{String(items[0]?.app_version ?? '')}</td>
                                        <td>
                                            <div>{statusByPrint[fingerprint] ?? 'open'}</div>
                                            <div className="mt-1 flex gap-1">
                                                <button type="button" className="btn btn-outline-success btn-sm" disabled={!canResolve} title={canResolve ? 'Resolve' : 'Your role cannot resolve errors'} onClick={() => void setStatus(fingerprint, 'resolved')}>
                                                    Resolve
                                                </button>
                                                <button type="button" className="btn btn-outline-primary btn-sm" disabled={!canResolve} title={canResolve ? 'Ignore' : 'Your role cannot ignore errors'} onClick={() => void setStatus(fingerprint, 'ignored')}>
                                                    Ignore
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                );
                            })
                        )}
                    </tbody>
                </table>
            </div>
        </div>
    );
}
