'use client';

import StatusPill from '@/components/admin/status-pill';
import {
    addNoteAction,
    changePlanAction,
    deactivateAccountAction,
    extendTrialAction,
    reactivateAccountAction,
    resendOwnerInviteAction,
} from '@/lib/admin/actions';
import { activityRoleLabel, formatActivityTimestamp, formatActivityTimestampUtc } from '@/lib/activity/format';
import { formatDate, formatMoney, formatRelative, planLabel, sourceLabel } from '@/lib/admin/format';
import { platformHasPermission, type PlatformStaffRole } from '@/lib/admin/permissions';
import { toast } from '@/lib/ui/toast';
import Link from 'next/link';
import { FormEvent, useEffect, useMemo, useState } from 'react';

type Tab = 'overview' | 'billing' | 'users' | 'activity' | 'notes' | 'errors';

export default function AccountDetail({
    account,
    users,
    activity,
    notes,
    errors,
    role,
    initialTab,
    userFilter,
}: {
    account: Record<string, unknown>;
    users: Array<Record<string, unknown>>;
    activity: Array<Record<string, unknown>>;
    notes: Array<{ id: string; body: string; created_at: string }>;
    errors: Array<Record<string, unknown>>;
    role: PlatformStaffRole;
    initialTab?: string;
    userFilter?: string;
}) {
    const [tab, setTab] = useState<Tab>((initialTab as Tab) || 'overview');
    const [modal, setModal] = useState(false);
    const [userId, setUserId] = useState(userFilter ?? '');
    const [openActivityId, setOpenActivityId] = useState<string | null>(null);
    const [timeZone, setTimeZone] = useState('America/New_York');
    useEffect(() => {
        setTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/New_York');
    }, []);
    const tenantId = String(account.id);
    const status = String(account.status);
    const can = (permission: Parameters<typeof platformHasPermission>[1]) => platformHasPermission(role, permission);

    const filteredActivity = useMemo(() => activity.filter((row) => !userId || row.actor_user_id === userId || row.actor_staff_id === userId || row.actor_id === userId), [activity, userId]);
    const filteredErrors = useMemo(() => errors.filter((row) => !userId || row.user_id === userId), [errors, userId]);

    async function run(action: (data: FormData) => Promise<{ ok: boolean; error?: string; message?: string }>, data: FormData, success: string) {
        const result = await action(data);
        if (result.ok) {
            toast.success(result.message || success);
        } else {
            toast.error(result.error || 'Something went wrong.');
        }
    }

    async function onDeactivate(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        data.set('tenantId', tenantId);
        await run(deactivateAccountAction, data, 'Account deactivated.');
        setModal(false);
    }

    return (
        <div className="space-y-[10px]">
            <Link href="/admin/accounts" className="text-sm font-semibold text-primary">
                ← Back to Accounts
            </Link>
            <div className="flex flex-wrap items-start justify-between gap-[10px]">
                <div>
                    <h1 className="text-2xl font-bold">
                        {String(account.name)} <StatusPill status={status} />
                    </h1>
                    <p className="text-sm text-white-dark">
                        {String(account.slug)} · {planLabel(String(account.plan_tier))} · {sourceLabel(String(account.signup_source))}
                    </p>
                </div>
                <div className="flex flex-wrap gap-2">
                    <button type="button" className="btn btn-outline-primary" disabled={!can('accounts.change_plan')} title={can('accounts.change_plan') ? 'Change plan' : 'Your role cannot change plans'} onClick={() => setTab('billing')}>
                        Change plan
                    </button>
                    {status === 'deactivated' ? (
                        <button
                            type="button"
                            className="btn btn-outline-success"
                            disabled={!can('accounts.reactivate')}
                            title={can('accounts.reactivate') ? 'Reactivate' : 'Your role cannot reactivate accounts'}
                            onClick={() => {
                                const data = new FormData();
                                data.set('tenantId', tenantId);
                                void run(reactivateAccountAction, data, 'Account reactivated.');
                            }}
                        >
                            Reactivate
                        </button>
                    ) : (
                        <button type="button" className="btn btn-outline-danger" disabled={!can('accounts.deactivate')} title={can('accounts.deactivate') ? 'Deactivate' : 'Your role cannot deactivate accounts'} onClick={() => setModal(true)}>
                            Deactivate
                        </button>
                    )}
                </div>
            </div>
            <div className="flex flex-wrap gap-2 border-b border-[#e0e6ed]">
                {(['overview', 'billing', 'users', 'activity', 'notes', 'errors'] as Tab[]).map((id) => (
                    <button key={id} type="button" onClick={() => setTab(id)} className={`px-3 py-2 text-sm capitalize ${tab === id ? 'border-b-2 border-primary font-semibold text-primary' : ''}`}>
                        {id}
                    </button>
                ))}
            </div>
            {tab === 'overview' ? (
                <div className="grid gap-[10px] lg:grid-cols-3">
                    <div className="panel">
                        <p className="text-sm text-white-dark">Plan</p>
                        <p className="text-xl font-bold">{planLabel(String(account.plan_tier))}</p>
                    </div>
                    <div className="panel">
                        <p className="text-sm text-white-dark">MRR</p>
                        <p className="text-xl font-bold">{formatMoney(Number(account.mrr_cents ?? 0))}</p>
                    </div>
                    <div className="panel">
                        <p className="text-sm text-white-dark">Last active</p>
                        <p className="text-xl font-bold">{formatRelative(account.last_active_at ? String(account.last_active_at) : null)}</p>
                    </div>
                    <div className="panel lg:col-span-2">
                        <h2 className="mb-2 font-semibold">Usage</h2>
                        <p className="text-sm">Loads {String(account.load_count ?? 0)}</p>
                        <p className="text-sm">Trucks {String(account.truck_count ?? 0)}</p>
                        <p className="text-sm">Users {String(account.user_count ?? 0)}</p>
                    </div>
                    <div className="panel">
                        <h2 className="mb-2 font-semibold">Company</h2>
                        <p className="text-sm">Trial ends {formatDate(account.trial_ends_at ? String(account.trial_ends_at) : null)}</p>
                        <p className="text-sm">Created {formatDate(String(account.created_at))}</p>
                        <p className="text-sm">Mode {String(account.operating_mode)}</p>
                    </div>
                </div>
            ) : null}
            {tab === 'billing' ? (
                <div className="panel space-y-[10px]">
                    <h2 className="font-semibold">Billing</h2>
                    {can('billing.view') ? (
                        <>
                            <p className="text-sm">Subscription {String(account.subscription_status ?? 'None')}</p>
                            <p className="text-sm">Customer {String(account.stripe_customer_id ?? '—')}</p>
                            <form
                                className="flex flex-wrap gap-2"
                                onSubmit={(event) => {
                                    event.preventDefault();
                                    const data = new FormData(event.currentTarget);
                                    data.set('tenantId', tenantId);
                                    void run(changePlanAction, data, 'Plan changed.');
                                }}
                            >
                                <select name="plan" className="form-select w-auto" defaultValue={String(account.plan_tier)} disabled={!can('accounts.change_plan')}>
                                    <option value="solo">Solo</option>
                                    <option value="fleet">Fleet</option>
                                    <option value="enterprise">Enterprise</option>
                                </select>
                                <button type="submit" className="btn btn-primary" disabled={!can('accounts.change_plan')} title={can('accounts.change_plan') ? 'Save plan' : 'Your role cannot change plans'}>
                                    Save plan
                                </button>
                            </form>
                            <form
                                className="flex flex-wrap gap-2"
                                onSubmit={(event) => {
                                    event.preventDefault();
                                    const data = new FormData(event.currentTarget);
                                    data.set('tenantId', tenantId);
                                    void run(extendTrialAction, data, 'Trial extended.');
                                }}
                            >
                                <input name="days" type="number" min={1} max={90} defaultValue={7} className="form-input w-24" disabled={!can('accounts.extend_trial')} />
                                <button type="submit" className="btn btn-outline-primary" disabled={!can('accounts.extend_trial')} title={can('accounts.extend_trial') ? 'Extend trial' : 'Your role cannot extend trials'}>
                                    Extend trial
                                </button>
                            </form>
                        </>
                    ) : (
                        <p className="text-sm text-white-dark">Your role cannot view billing.</p>
                    )}
                </div>
            ) : null}
            {tab === 'users' ? (
                <div className="panel overflow-x-auto">
                    <table className="w-full text-sm">
                        <thead>
                            <tr className="text-left text-white-dark">
                                <th className="py-2">User</th>
                                <th>Role</th>
                                <th>Status</th>
                                <th></th>
                            </tr>
                        </thead>
                        <tbody>
                            {users.map((user) => (
                                <tr key={String(user.user_id)} className="border-t border-[#e0e6ed]">
                                    <td className="py-2">
                                        {String(user.name ?? '—')}
                                        <div className="text-xs text-white-dark">{String(user.email ?? '')}</div>
                                    </td>
                                    <td>{String(user.role) === 'tenant_owner' ? 'Account Owner' : String(user.role)}</td>
                                    <td>{String(user.status)}</td>
                                    <td>
                                        <button type="button" className="text-primary" onClick={() => { setUserId(String(user.user_id)); setTab('errors'); }}>
                                            Filter errors
                                        </button>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                    <form
                        className="mt-3"
                        onSubmit={(event) => {
                            event.preventDefault();
                            const owner = users.find((user) => user.role === 'tenant_owner');
                            const data = new FormData();
                            data.set('tenantId', tenantId);
                            data.set('email', String(owner?.email ?? ''));
                            void run(resendOwnerInviteAction, data, 'Owner invite resent.');
                        }}
                    >
                        <button type="submit" className="btn btn-outline-primary" disabled={!can('accounts.resend_invite')} title={can('accounts.resend_invite') ? 'Resend owner invite' : 'Your role cannot resend invites'}>
                            Resend owner invite
                        </button>
                    </form>
                </div>
            ) : null}
            {tab === 'activity' ? (
                <div className="panel">
                    <select value={userId} onChange={(event) => setUserId(event.target.value)} className="form-select mb-3 max-w-xs">
                        <option value="">All users</option>
                        {users.map((user) => (
                            <option key={String(user.user_id)} value={String(user.user_id)}>
                                {String(user.name ?? user.email)}
                            </option>
                        ))}
                    </select>
                    <ul className="space-y-2 text-sm">
                        {filteredActivity.map((row) => {
                            const name = String(row.actor_name ?? 'Unknown actor');
                            const open = openActivityId === String(row.id);
                            return (
                                <li key={String(row.id)} className="border-t border-[#e0e6ed] pt-2">
                                    <span className="font-semibold">{String(row.summary)}</span>
                                    <button type="button" className="mt-1 flex items-center gap-2 text-left" onClick={() => setOpenActivityId(open ? null : String(row.id))}>
                                        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#001C56] text-xs font-bold text-white">
                                            {name
                                                .split(/\s+/)
                                                .filter(Boolean)
                                                .slice(0, 2)
                                                .map((part) => part[0]?.toUpperCase() ?? '')
                                                .join('')}
                                        </span>
                                        <span>
                                            <span className="block font-semibold">
                                                {name} · {activityRoleLabel(String(row.actor_type ?? ''), String(row.actor_role ?? row.actor_type ?? ''))}
                                            </span>
                                            <span className="block text-xs text-white-dark">{formatActivityTimestamp(String(row.created_at), timeZone)}</span>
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
                                        </dl>
                                    ) : null}
                                </li>
                            );
                        })}
                    </ul>
                </div>
            ) : null}
            {tab === 'notes' ? (
                <div className="panel space-y-[10px]">
                    <ul className="space-y-2 text-sm">
                        {notes.map((note) => (
                            <li key={note.id} className="rounded border border-[#e0e6ed] p-2">
                                {note.body}
                                <div className="text-xs text-white-dark">{formatDate(note.created_at)}</div>
                            </li>
                        ))}
                    </ul>
                    <form
                        onSubmit={(event) => {
                            event.preventDefault();
                            const data = new FormData(event.currentTarget);
                            data.set('tenantId', tenantId);
                            void run(addNoteAction, data, 'Note saved.');
                        }}
                    >
                        <textarea name="body" className="form-textarea" placeholder="Add an internal note" disabled={!can('accounts.notes')} />
                        <button type="submit" className="btn btn-primary mt-2" disabled={!can('accounts.notes')} title={can('accounts.notes') ? 'Save note' : 'Your role cannot add notes'}>
                            Save note
                        </button>
                    </form>
                </div>
            ) : null}
            {tab === 'errors' ? (
                <div className="panel overflow-x-auto">
                    <select value={userId} onChange={(event) => setUserId(event.target.value)} className="form-select mb-3 max-w-xs">
                        <option value="">All users</option>
                        {users.map((user) => (
                            <option key={String(user.user_id)} value={String(user.user_id)}>
                                {String(user.name ?? user.email)}
                            </option>
                        ))}
                    </select>
                    <table className="w-full text-sm">
                        <thead>
                            <tr className="text-left text-white-dark">
                                <th className="py-2">When</th>
                                <th>Route</th>
                                <th>Message</th>
                                <th>Error ID</th>
                                <th>Version</th>
                            </tr>
                        </thead>
                        <tbody>
                            {filteredErrors.map((row) => (
                                <tr key={String(row.id)} className="border-t border-[#e0e6ed]">
                                    <td className="py-2">{formatDate(String(row.occurred_at))}</td>
                                    <td>{String(row.route ?? '—')}</td>
                                    <td>{String(row.message ?? '')}</td>
                                    <td>
                                        <Link href={`/admin/errors?requestId=${encodeURIComponent(String(row.request_id))}`} className="text-primary">
                                            {String(row.request_id)}
                                        </Link>
                                    </td>
                                    <td>{String(row.app_version ?? '')}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                    {can('errors.stack')
                        ? filteredErrors.slice(0, 3).map((row) => (
                              <pre key={`stack-${String(row.id)}`} className="mt-2 overflow-x-auto rounded bg-[#f4f6fb] p-2 text-xs">
                                  {String(row.stack ?? 'No stack')}
                              </pre>
                          ))
                        : null}
                </div>
            ) : null}
            {modal ? (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
                    <form onSubmit={onDeactivate} className="panel w-full max-w-lg space-y-[10px]">
                        <h2 className="text-lg font-bold">Deactivate account</h2>
                        <p className="text-sm text-white-dark">Deactivating blocks sign-in for everyone on this account. Data is kept and the account can be reactivated.</p>
                        <label className="block text-sm">
                            Reason
                            <select name="reason" className="form-select mt-1" required>
                                <option value="trial_ended">Trial ended</option>
                                <option value="non_payment">Non-payment</option>
                                <option value="customer_request">Customer request</option>
                                <option value="other">Other</option>
                            </select>
                        </label>
                        <textarea name="note" className="form-textarea" placeholder="Note" />
                        <div className="flex justify-end gap-2">
                            <button type="button" className="btn btn-outline-primary" onClick={() => setModal(false)}>
                                Cancel
                            </button>
                            <button type="submit" className="btn btn-danger">
                                Deactivate account
                            </button>
                        </div>
                    </form>
                </div>
            ) : null}
        </div>
    );
}
