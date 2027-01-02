'use client';

import IconDownload from '@/components/icon/icon-download';
import IconInfoCircle from '@/components/icon/icon-info-circle';
import IconShield from '@/components/icon/icon-shield';
import { activityActionLabel, activityDiffRows, formatActivityDay, formatActivityTimestampUtc, resolveTimeZone } from '@/lib/activity/format';
import { toCsv } from '@/lib/admin/format';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';
import { toast } from '@/lib/ui/toast';
import { useEffect, useMemo, useState, type ReactNode } from 'react';

type ActivityRow = {
    id: string;
    created_at: string;
    actor_id: string | null;
    actor_type: string;
    actor_name: string;
    actor_label: string;
    actor_email: string | null;
    ip_address: string | null;
    device: string | null;
    user_agent: string | null;
    request_id: string | null;
    area: string;
    action: string;
    summary: string;
    before: unknown;
    after: unknown;
};

const AREAS = ['loads', 'fuel', 'maintenance', 'users', 'settings', 'billing', 'integrations'] as const;
const ACTIONS = ['created', 'updated', 'viewed', 'deactivated', 'exported'] as const;
const PAGE_SIZE = 8;

function areaLabel(area: string) {
    return area.replace(/_/g, ' ').replace(/^\w/, (letter) => letter.toUpperCase());
}

function areaChipClass(area: string) {
    if (area === 'loads') return 'bg-[#4361ee]/10 text-[#4361ee]';
    if (area === 'fuel') return 'bg-[#e2a03f]/10 text-[#e2a03f]';
    if (area === 'maintenance') return 'bg-[#805dca]/10 text-[#805dca]';
    if (area === 'billing') return 'bg-[#00ab55]/10 text-[#00ab55]';
    if (area === 'integrations') return 'bg-[#2196f3]/10 text-[#2196f3]';
    return 'bg-[#e0e6ed] text-[#0e1726]';
}

function initials(name: string) {
    return name
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((part) => part[0]?.toUpperCase() ?? '')
        .join('');
}

export function AuditLogPanel({ tenantId, companyName, timeZone }: { tenantId: string; companyName: string; timeZone?: string | null }) {
    const zone = resolveTimeZone(timeZone);
    const [from, setFrom] = useState('');
    const [to, setTo] = useState('');
    const [actorId, setActorId] = useState('');
    const [area, setArea] = useState('');
    const [action, setAction] = useState('');
    const [page, setPage] = useState(1);
    const [openId, setOpenId] = useState<string | null>(null);
    const [rows, setRows] = useState<ActivityRow[]>([]);
    const [total, setTotal] = useState(0);
    const [actors, setActors] = useState<Array<{ id: string; name: string }>>([]);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        const supabase = createBrowserSupabaseClient();
        if (!supabase) {
            setError('Activity is not available.');
            return;
        }
        void supabase.rpc('tenant_activity_actors', { p_tenant_id: tenantId }).then(({ data }) => {
            setActors(Array.isArray(data) ? (data as Array<{ id: string; name: string }>) : []);
        });
    }, [tenantId]);

    useEffect(() => {
        const supabase = createBrowserSupabaseClient();
        if (!supabase) {
            return;
        }
        void supabase
            .rpc('tenant_list_activity', {
                p_tenant_id: tenantId,
                p_from: from ? new Date(`${from}T00:00:00`).toISOString() : null,
                p_to: to ? new Date(`${to}T23:59:59`).toISOString() : null,
                p_actor_id: actorId || null,
                p_area: area || null,
                p_action: action || null,
                p_limit: PAGE_SIZE,
                p_offset: (page - 1) * PAGE_SIZE,
            })
            .then(({ data, error: rpcError }) => {
                if (rpcError) {
                    setError('Could not load the audit log.');
                    setRows([]);
                    setTotal(0);
                    return;
                }
                const payload = (data ?? {}) as { total?: number; rows?: ActivityRow[] };
                setError(null);
                const nextRows = payload.rows ?? [];
                setRows(nextRows);
                setTotal(payload.total ?? 0);
                const expandable = nextRows.find((row) => activityDiffRows(row.before, row.after).length > 0);
                setOpenId((current) => current ?? expandable?.id ?? null);
            });
    }, [tenantId, from, to, actorId, area, action, page]);

    const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    const start = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
    const end = Math.min(total, page * PAGE_SIZE);

    const pageButtons = useMemo(() => Array.from({ length: Math.min(pages, 3) }, (_, index) => index + 1), [pages]);

    async function exportCsv() {
        const supabase = createBrowserSupabaseClient();
        if (!supabase) {
            toast.error('Could not export the audit log.');
            return;
        }
        const { data, error: rpcError } = await supabase.rpc('tenant_list_activity', {
            p_tenant_id: tenantId,
            p_from: from ? new Date(`${from}T00:00:00`).toISOString() : null,
            p_to: to ? new Date(`${to}T23:59:59`).toISOString() : null,
            p_actor_id: actorId || null,
            p_area: area || null,
            p_action: action || null,
            p_limit: 100,
            p_offset: 0,
        });
        if (rpcError) {
            toast.error('Could not export the audit log.');
            return;
        }
        const payload = (data ?? {}) as { rows?: ActivityRow[] };
        const csv = toCsv(
            ['When (UTC)', 'Who', 'Role', 'Email', 'IP', 'Device', 'Request ID', 'Area', 'Action', 'Details'],
            (payload.rows ?? []).map((row) => [
                formatActivityTimestampUtc(row.created_at),
                row.actor_name,
                row.actor_label,
                row.actor_email ?? '',
                row.ip_address ?? '',
                row.device ?? row.user_agent ?? '',
                row.request_id ?? '',
                row.area,
                activityActionLabel(row.action),
                row.summary,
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

    function resetFilters() {
        setFrom('');
        setTo('');
        setActorId('');
        setArea('');
        setAction('');
        setPage(1);
    }

    return (
        <div className="space-y-[10px]">
            <div className="flex flex-wrap items-center justify-between gap-[10px]">
                <h2 className="text-xl font-bold">Audit Log</h2>
                <div className="flex flex-wrap items-center gap-[10px]">
                    <p className="text-sm text-white-dark">{companyName}</p>
                    <button type="button" className="btn btn-outline-primary gap-2" onClick={() => void exportCsv()}>
                        <IconDownload className="h-4 w-4" />
                        Export CSV
                    </button>
                </div>
            </div>
            <div className="panel space-y-[10px]">
                <div className="grid gap-[10px] md:grid-cols-2 xl:grid-cols-4">
                    <label className="text-sm">
                        Date range
                        <div className="mt-1 flex gap-2">
                            <input type="date" value={from} onChange={(event) => { setFrom(event.target.value); setPage(1); }} className="form-input" aria-label="From date" />
                            <input type="date" value={to} onChange={(event) => { setTo(event.target.value); setPage(1); }} className="form-input" aria-label="To date" />
                        </div>
                    </label>
                    <label className="text-sm">
                        User
                        <select value={actorId} onChange={(event) => { setActorId(event.target.value); setPage(1); }} className="form-select mt-1">
                            <option value="">All users</option>
                            {actors.map((actor) => (
                                <option key={actor.id} value={actor.id}>
                                    {actor.name}
                                </option>
                            ))}
                        </select>
                    </label>
                    <label className="text-sm">
                        Area
                        <select value={area} onChange={(event) => { setArea(event.target.value); setPage(1); }} className="form-select mt-1">
                            <option value="">All areas</option>
                            {AREAS.map((item) => (
                                <option key={item} value={item}>
                                    {areaLabel(item)}
                                </option>
                            ))}
                        </select>
                    </label>
                    <label className="text-sm">
                        Action type
                        <select value={action} onChange={(event) => { setAction(event.target.value); setPage(1); }} className="form-select mt-1">
                            <option value="">All action types</option>
                            {ACTIONS.map((item) => (
                                <option key={item} value={item}>
                                    {areaLabel(item)}
                                </option>
                            ))}
                        </select>
                    </label>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm text-white-dark">Area</span>
                    <button type="button" onClick={() => { setArea(''); setPage(1); }} className={`rounded-full px-3 py-1 text-sm ${area === '' ? 'bg-[#4361ee] text-white' : 'bg-[#f4f6fb]'}`}>
                        All
                    </button>
                    {AREAS.map((item) => (
                        <button key={item} type="button" onClick={() => { setArea(item); setPage(1); }} className={`rounded-full px-3 py-1 text-sm ${area === item ? 'bg-[#4361ee] text-white' : 'bg-[#f4f6fb]'}`}>
                            {areaLabel(item)}
                        </button>
                    ))}
                    <button type="button" className="ml-auto text-sm font-semibold text-primary" onClick={resetFilters}>
                        Reset
                    </button>
                </div>
                <p className="text-xs text-white-dark">User filter: account users, Tevu Support, System, or API key. Action types: Created, Updated, Viewed, Deactivated, or Exported.</p>
            </div>
            {error ? <p className="text-sm text-danger">{error}</p> : null}
            <div className="panel hidden overflow-x-auto md:block">
                <table className="w-full text-sm">
                    <thead>
                        <tr className="text-left text-white-dark">
                            <th className="py-2">When</th>
                            <th>Who</th>
                            <th>Area</th>
                            <th>Action</th>
                            <th>Details</th>
                        </tr>
                    </thead>
                    <tbody>
                        {rows.map((row) => {
                            const when = formatActivityDay(row.created_at, zone);
                            const open = openId === row.id;
                            const diff = activityDiffRows(row.before, row.after);
                            return (
                                <FragmentRow key={row.id} open={open} diff={diff} summary={row.summary} row={row}>
                                    <tr className="border-t border-[#e0e6ed]">
                                        <td className="py-3">
                                            <button type="button" className="text-left" onClick={() => setOpenId(open ? null : row.id)}>
                                                <span className="block font-semibold">{when.day}</span>
                                                <span className="text-xs text-white-dark">{when.time}</span>
                                            </button>
                                        </td>
                                        <td>
                                            <Who row={row} />
                                        </td>
                                        <td>
                                            <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${areaChipClass(row.area)}`}>{areaLabel(row.area)}</span>
                                        </td>
                                        <td>{activityActionLabel(row.action)}</td>
                                        <td>{row.summary}</td>
                                    </tr>
                                </FragmentRow>
                            );
                        })}
                    </tbody>
                </table>
                {rows.length === 0 ? <p className="py-4 text-sm text-white-dark">No activity matches these filters.</p> : null}
            </div>
            <div className="space-y-[10px] md:hidden">
                {rows.map((row) => {
                    const when = formatActivityDay(row.created_at, zone);
                    const open = openId === row.id;
                    const diff = activityDiffRows(row.before, row.after);
                    return (
                        <div key={row.id} className="panel">
                            <div className="flex items-start justify-between gap-2">
                                <Who row={row} />
                                <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${areaChipClass(row.area)}`}>{areaLabel(row.area)}</span>
                            </div>
                            <p className="mt-2 text-sm font-semibold">{row.summary}</p>
                            <p className="text-xs text-white-dark">
                                {when.day} · {when.time}
                            </p>
                            <p className="text-xs text-white-dark">{activityActionLabel(row.action)}</p>
                            <button type="button" className="mt-2 text-sm font-semibold text-primary" onClick={() => setOpenId(open ? null : row.id)}>
                                {open ? 'Hide changes' : 'View changes'}
                            </button>
                            {open ? (
                                <>
                                    <ActorDetail row={row} />
                                    <DiffTable diff={diff} summary={row.summary} />
                                </>
                            ) : null}
                        </div>
                    );
                })}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span>
                    {start}–{end} of {total}
                </span>
                <div className="flex gap-2">
                    <button type="button" className="btn btn-outline-primary btn-sm" disabled={page === 1} onClick={() => setPage((value) => value - 1)}>
                        Previous
                    </button>
                    {pageButtons.map((item) => (
                        <button key={item} type="button" className={`btn btn-sm ${page === item ? 'btn-primary' : 'btn-outline-primary'}`} onClick={() => setPage(item)}>
                            {item}
                        </button>
                    ))}
                    <button type="button" className="btn btn-outline-primary btn-sm" disabled={page >= pages} onClick={() => setPage((value) => value + 1)}>
                        Next
                    </button>
                </div>
            </div>
            <p className="flex items-center gap-2 text-xs text-white-dark">
                <IconInfoCircle className="h-4 w-4" />
                Activity is kept for your account&apos;s full history and can&apos;t be edited.
            </p>
        </div>
    );
}

function actorTitle(row: ActivityRow) {
    return [row.actor_email, row.ip_address, row.device ?? row.user_agent, formatActivityTimestampUtc(row.created_at)].filter(Boolean).join(' · ');
}

function ActorDetail({ row }: { row: ActivityRow }) {
    return (
        <dl className="mb-2 space-y-1 text-xs text-white-dark">
            {row.actor_email ? (
                <div>
                    <dt className="font-semibold text-[#0e1726]">Email</dt>
                    <dd>{row.actor_email}</dd>
                </div>
            ) : null}
            {row.ip_address ? (
                <div>
                    <dt className="font-semibold text-[#0e1726]">IP</dt>
                    <dd>{row.ip_address}</dd>
                </div>
            ) : null}
            {row.device || row.user_agent ? (
                <div>
                    <dt className="font-semibold text-[#0e1726]">Device</dt>
                    <dd>{row.device || row.user_agent}</dd>
                </div>
            ) : null}
            <div>
                <dt className="font-semibold text-[#0e1726]">Time (UTC)</dt>
                <dd>{formatActivityTimestampUtc(row.created_at)}</dd>
            </div>
            {row.request_id ? (
                <div>
                    <dt className="font-semibold text-[#0e1726]">Request ID</dt>
                    <dd>{row.request_id}</dd>
                </div>
            ) : null}
        </dl>
    );
}

function Who({ row }: { row: ActivityRow }) {
    return (
        <div className="flex items-center gap-2">
            {row.actor_type === 'staff' ? (
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#001C56] text-white">
                    <IconShield className="h-4 w-4" />
                </span>
            ) : (
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#001C56] text-xs font-bold text-white">{initials(row.actor_name)}</span>
            )}
            <span>
                <span className={`block font-semibold ${row.actor_type === 'staff' ? 'text-primary' : ''}`} title={actorTitle(row)}>
                    {row.actor_type === 'user' ? `${row.actor_name} · ${row.actor_label}` : row.actor_name}
                </span>
                <span className="block text-xs text-white-dark">{row.actor_label}</span>
            </span>
        </div>
    );
}

function DiffTable({ diff, summary }: { diff: Array<{ field: string; before: string; after: string }>; summary: string }) {
    if (diff.length === 0) {
        return <p className="mt-2 text-sm text-white-dark">{summary}</p>;
    }
    return (
        <table className="mt-2 w-full text-sm">
            <thead>
                <tr className="text-left text-white-dark">
                    <th className="py-1">Field</th>
                    <th>Before</th>
                    <th>After</th>
                </tr>
            </thead>
            <tbody>
                {diff.map((item) => (
                    <tr key={item.field} className="border-t border-[#e0e6ed]">
                        <td className="py-1">{item.field}</td>
                        <td>{item.before}</td>
                        <td className="font-semibold text-primary">{item.after}</td>
                    </tr>
                ))}
            </tbody>
        </table>
    );
}

function FragmentRow({
    children,
    open,
    diff,
    summary,
    row,
}: {
    children: ReactNode;
    open: boolean;
    diff: Array<{ field: string; before: string; after: string }>;
    summary: string;
    row: ActivityRow;
}) {
    return (
        <>
            {children}
            {open ? (
                <tr className="bg-[#f8f9fc]">
                    <td colSpan={5} className="px-3 py-3">
                        <p className="mb-2 font-semibold">Changes to {summary}</p>
                        <ActorDetail row={row} />
                        <DiffTable diff={diff} summary={summary} />
                    </td>
                </tr>
            ) : null}
        </>
    );
}
