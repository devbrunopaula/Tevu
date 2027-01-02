'use client';

import { activityRoleLabel, formatActivityTimestamp, formatActivityTimestampUtc, isUuid } from '@/lib/activity/format';
import { toCsv } from '@/lib/admin/format';
import { toast } from '@/lib/ui/toast';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';

function actorName(row: Record<string, unknown>) {
    return String(row.actor_name ?? 'Unknown actor');
}

function initials(name: string) {
    return name
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((part) => part[0]?.toUpperCase() ?? '')
        .join('');
}

function accountName(row: Record<string, unknown>) {
    const name = String(row.account_name ?? '').trim();
    return name || 'Platform';
}

function targetLabel(row: Record<string, unknown>) {
    const target = String(row.target ?? '').trim();
    if (!target || isUuid(target) || target === accountName(row)) {
        return '';
    }
    return target;
}

export default function AuditTable({ rows }: { rows: Array<Record<string, unknown>> }) {
    const [query, setQuery] = useState('');
    const [actorType, setActorType] = useState('all');
    const [actor, setActor] = useState('all');
    const [action, setAction] = useState('all');
    const [area, setArea] = useState('all');
    const [account, setAccount] = useState('all');
    const [from, setFrom] = useState('');
    const [to, setTo] = useState('');
    const [openId, setOpenId] = useState<string | null>(null);
    const [timeZone, setTimeZone] = useState('America/New_York');
    useEffect(() => {
        setTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/New_York');
    }, []);
    const actions = useMemo(() => Array.from(new Set(rows.map((row) => String(row.action)))), [rows]);
    const areas = useMemo(() => Array.from(new Set(rows.map((row) => String(row.area ?? 'admin')))), [rows]);
    const accounts = useMemo(() => {
        const seen = new Map<string, string>();
        for (const row of rows) {
            const id = String(row.tenant_id ?? '');
            if (id) {
                seen.set(id, accountName(row));
            }
        }
        return Array.from(seen.entries());
    }, [rows]);
    const actors = useMemo(() => {
        const seen = new Map<string, string>();
        for (const row of rows) {
            const id = String(row.actor_user_id ?? row.actor_staff_id ?? row.api_key_id ?? row.actor_id ?? '');
            if (id) {
                seen.set(id, actorName(row));
            }
        }
        return Array.from(seen.entries());
    }, [rows]);
    const filtered = rows.filter((row) => {
        if (actorType !== 'all' && row.actor_type !== actorType) return false;
        const actorId = String(row.actor_user_id ?? row.actor_staff_id ?? row.api_key_id ?? row.actor_id ?? '');
        if (actor !== 'all' && actorId !== actor) return false;
        if (action !== 'all' && row.action !== action) return false;
        if (area !== 'all' && row.area !== area) return false;
        if (account !== 'all' && String(row.tenant_id ?? '') !== account) return false;
        const created = new Date(String(row.created_at)).getTime();
        if (from && created < new Date(from).getTime()) return false;
        if (to && created > new Date(`${to}T23:59:59`).getTime()) return false;
        const hay = `${row.summary ?? ''} ${row.action ?? ''} ${row.target ?? ''} ${accountName(row)} ${actorName(row)} ${row.actor_email ?? ''}`.toLowerCase();
        return hay.includes(query.toLowerCase());
    });

    function exportCsv() {
        const csv = toCsv(
            ['Time (UTC)', 'Actor type', 'Name', 'Email', 'Role', 'IP', 'Device', 'Request ID', 'Action', 'Account', 'Target', 'Area', 'Reason'],
            filtered.map((row) => [
                formatActivityTimestampUtc(String(row.created_at)),
                row.actor_type,
                actorName(row),
                row.actor_email,
                row.actor_role,
                row.ip_address ?? row.ip,
                row.device ?? row.user_agent,
                row.request_id,
                row.action,
                accountName(row),
                targetLabel(row) || row.target,
                row.area,
                row.reason,
            ]),
        );
        const blob = new Blob([csv], { type: 'text/csv' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = 'tevu-audit-log.csv';
        link.click();
        URL.revokeObjectURL(url);
        toast.success('CSV exported.');
    }

    return (
        <div className="space-y-[10px]">
            <div className="flex flex-wrap items-center justify-between gap-[10px]">
                <div>
                    <h1 className="text-2xl font-bold">Audit Log</h1>
                    <p className="text-sm text-white-dark">Every staff and tenant action across the platform.</p>
                </div>
                <button type="button" className="btn btn-outline-primary" onClick={exportCsv}>
                    Export CSV
                </button>
            </div>
            <div className="flex flex-wrap gap-2">
                <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search actor, action, account..." className="form-input max-w-sm" />
                <select value={actorType} onChange={(event) => setActorType(event.target.value)} className="form-select w-auto">
                    <option value="all">Actor: All</option>
                    <option value="staff">Staff</option>
                    <option value="user">User</option>
                    <option value="system">System</option>
                    <option value="api_key">API key</option>
                </select>
                <select value={actor} onChange={(event) => setActor(event.target.value)} className="form-select w-auto" aria-label="Filter by user">
                    <option value="all">User: All</option>
                    {actors.map(([id, name]) => (
                        <option key={id} value={id}>
                            {name}
                        </option>
                    ))}
                </select>
                <select value={action} onChange={(event) => setAction(event.target.value)} className="form-select w-auto">
                    <option value="all">Action: All</option>
                    {actions.map((item) => (
                        <option key={item} value={item}>
                            {item}
                        </option>
                    ))}
                </select>
                <select value={area} onChange={(event) => setArea(event.target.value)} className="form-select w-auto">
                    <option value="all">Area: All</option>
                    {areas.map((item) => (
                        <option key={item} value={item}>
                            {item}
                        </option>
                    ))}
                </select>
                <select value={account} onChange={(event) => setAccount(event.target.value)} className="form-select w-auto" aria-label="Filter by account">
                    <option value="all">Account: All</option>
                    {accounts.map(([id, name]) => (
                        <option key={id} value={id}>
                            {name}
                        </option>
                    ))}
                </select>
                <input type="date" value={from} onChange={(event) => setFrom(event.target.value)} className="form-input w-auto" aria-label="From date" />
                <input type="date" value={to} onChange={(event) => setTo(event.target.value)} className="form-input w-auto" aria-label="To date" />
            </div>
            <div className="panel overflow-x-auto">
                <table className="w-full text-sm">
                    <thead>
                        <tr className="text-left text-white-dark">
                            <th className="py-2">Time</th>
                            <th>Who</th>
                            <th>Action</th>
                            <th>Account</th>
                            <th>Reason</th>
                        </tr>
                    </thead>
                    <tbody>
                        {filtered.map((row) => {
                            const id = String(row.id);
                            const open = openId === id;
                            const tenantId = String(row.tenant_id ?? '');
                            const target = targetLabel(row);
                            return (
                                <tr key={id} className="border-t border-[#e0e6ed]">
                                    <td className="py-2">{formatActivityTimestamp(String(row.created_at), timeZone)}</td>
                                    <td>
                                        <button type="button" className="flex items-center gap-2 text-left" onClick={() => setOpenId(open ? null : id)}>
                                            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#001C56] text-xs font-bold text-white">{initials(actorName(row))}</span>
                                            <span>
                                                <span className="block font-semibold">
                                                    {actorName(row)} · {activityRoleLabel(String(row.actor_type ?? ''), String(row.actor_role ?? row.actor_type ?? ''))}
                                                </span>
                                                <span className="block text-xs text-white-dark">{row.actor_email ? String(row.actor_email) : String(row.actor_type)}</span>
                                            </span>
                                        </button>
                                        {open ? (
                                            <dl className="mt-2 space-y-1 text-xs text-white-dark">
                                                {row.actor_email ? (
                                                    <div>
                                                        <dt className="font-semibold text-[#0e1726]">Email</dt>
                                                        <dd>{String(row.actor_email)}</dd>
                                                    </div>
                                                ) : null}
                                                {row.ip_address || row.ip ? (
                                                    <div>
                                                        <dt className="font-semibold text-[#0e1726]">IP</dt>
                                                        <dd>{String(row.ip_address ?? row.ip)}</dd>
                                                    </div>
                                                ) : null}
                                                {row.device || row.user_agent ? (
                                                    <div>
                                                        <dt className="font-semibold text-[#0e1726]">Device</dt>
                                                        <dd>{String(row.device ?? row.user_agent)}</dd>
                                                    </div>
                                                ) : null}
                                                <div>
                                                    <dt className="font-semibold text-[#0e1726]">Time (UTC)</dt>
                                                    <dd>{formatActivityTimestampUtc(String(row.created_at))}</dd>
                                                </div>
                                                {row.request_id ? (
                                                    <div>
                                                        <dt className="font-semibold text-[#0e1726]">Request ID</dt>
                                                        <dd>{String(row.request_id)}</dd>
                                                    </div>
                                                ) : null}
                                                {tenantId ? (
                                                    <div>
                                                        <dt className="font-semibold text-[#0e1726]">Account ID</dt>
                                                        <dd>{tenantId}</dd>
                                                    </div>
                                                ) : null}
                                            </dl>
                                        ) : null}
                                    </td>
                                    <td>{String(row.summary)}</td>
                                    <td>
                                        {tenantId ? (
                                            <Link href={`/admin/accounts/${tenantId}`} className="font-semibold text-primary">
                                                {accountName(row)}
                                            </Link>
                                        ) : (
                                            <span>{accountName(row)}</span>
                                        )}
                                        {target ? <span className="block text-xs text-white-dark">{target}</span> : null}
                                    </td>
                                    <td>{String(row.reason ?? '—')}</td>
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            </div>
        </div>
    );
}
