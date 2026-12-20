'use client';

import { TevuLoader } from '@/components/elements/tevu-loader';
import IconBarChart from '@/components/icon/icon-bar-chart';
import IconClock from '@/components/icon/icon-clock';
import IconInfoTriangle from '@/components/icon/icon-info-triangle';
import IconServer from '@/components/icon/icon-server';
import IconX from '@/components/icon/icon-x';
import { formatCount, formatKeyLimit, formatRateLimit } from '@/lib/api/v1/present';
import type { PlanTier } from '@/lib/api/v1/types';
import { Dialog, DialogPanel, DialogTitle, Transition, TransitionChild } from '@headlessui/react';
import Link from 'next/link';
import { Fragment, useState, type ReactNode } from 'react';

export type AdminPlanDraft = {
    planTier: PlanTier;
    label: string;
    apiEnabled: boolean;
    rateLimitPerMinute: number | null;
    maxKeys: number | null;
};

export type AdminCompanyRow = {
    id: string;
    name: string;
    planTier: PlanTier;
    planBadge: string;
    activeKeys: number;
    requests24h: number;
    status: 'active' | 'paused';
};

export type AdminKpis = {
    activeKeys: number;
    requests24h: number;
    errorRate: string;
    rateLimited: number;
};

type ConfirmState =
    | { kind: 'traffic'; paused: boolean }
    | { kind: 'company'; id: string; name: string; paused: boolean }
    | { kind: 'revoke'; id: string; name: string }
    | null;

export default function AdminApiScreen({
    trafficPaused,
    kpis,
    plans,
    companies,
    unavailable,
}: {
    trafficPaused: boolean;
    kpis: AdminKpis;
    plans: AdminPlanDraft[];
    companies: AdminCompanyRow[];
    unavailable: string | null;
}) {
    const [paused, setPaused] = useState(trafficPaused);
    const [metrics, setMetrics] = useState(kpis);
    const [planRows, setPlanRows] = useState(plans);
    const [companyRows, setCompanyRows] = useState(companies);
    const [confirm, setConfirm] = useState<ConfirmState>(null);
    const [pending, setPending] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const apply = (payload: { trafficPaused: boolean; kpis: AdminKpis; plans: AdminPlanDraft[]; companies: AdminCompanyRow[] }) => {
        setPaused(payload.trafficPaused);
        setMetrics(payload.kpis);
        setPlanRows(payload.plans);
        setCompanyRows(payload.companies);
    };

    const post = async (body: unknown) => {
        setPending(true);
        setError(null);
        try {
            const response = await fetch('/api/admin/api', {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify(body),
            });
            const payload = (await response.json()) as { data?: { trafficPaused: boolean; kpis: AdminKpis; plans: AdminPlanDraft[]; companies: AdminCompanyRow[] }; error?: { message?: string } };
            if (!response.ok || !payload.data) {
                setError(payload.error?.message ?? 'The change could not be saved.');
                return;
            }
            apply(payload.data);
            setConfirm(null);
        } catch {
            setError('The change could not be saved.');
        } finally {
            setPending(false);
        }
    };

    const confirmAction = () => {
        if (!confirm) return;
        if (confirm.kind === 'traffic') {
            void post({ action: 'set_traffic_paused', traffic_paused: confirm.paused });
            return;
        }
        if (confirm.kind === 'company') {
            void post({ action: 'set_company_paused', company_id: confirm.id, paused: confirm.paused });
            return;
        }
        void post({ action: 'revoke_company_keys', company_id: confirm.id });
    };

    return (
        <div className="space-y-6">
            <p className="text-sm">
                <Link href="/admin" className="text-primary">
                    Admin
                </Link>
                <span className="text-white-dark"> / API Controls</span>
            </p>
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                    <h1 className="text-[22px] font-bold text-black dark:text-white-light">API Controls</h1>
                    <p className="mt-1 text-sm text-white-dark">Manage plan access, global rate limits, and company API usage across Tevu.</p>
                </div>
                <button
                    type="button"
                    className={`btn h-[38px] gap-2 py-0 ${paused ? 'btn-outline-primary' : 'btn-outline-danger'}`}
                    onClick={() => setConfirm({ kind: 'traffic', paused: !paused })}
                >
                    {paused ? 'Resume All API Traffic' : 'Pause All API Traffic'}
                </button>
            </div>
            {paused ? <p className="panel border border-warning/40 text-sm text-warning">API traffic is paused. New calls are turned away until you resume.</p> : null}
            {unavailable ? <p className="panel text-danger">{unavailable}</p> : null}
            {error ? <p className="text-sm text-danger">{error}</p> : null}

            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 xl:grid-cols-4">
                <Kpi label="Active API Keys" value={formatCount(metrics.activeKeys)} icon={<IconServer className="h-[22px] w-[22px]" />} />
                <Kpi label="24h Requests" value={formatCount(metrics.requests24h)} icon={<IconBarChart className="h-[22px] w-[22px]" />} />
                <Kpi label="Error Rate" value={metrics.errorRate} icon={<IconInfoTriangle className="h-[22px] w-[22px]" />} />
                <Kpi label="Rate-Limited/Throttled" value={formatCount(metrics.rateLimited)} icon={<IconClock className="h-[22px] w-[22px]" />} />
            </div>

            <section className="panel border border-white-light shadow-[0_2px_6px_rgba(0,0,0,0.04)] dark:border-[#191e3a]">
                <h2 className="text-lg font-bold text-black dark:text-white-light">Plan Access & Rate Limits</h2>
                <p className="mt-1 text-sm text-white-dark">Choose which plans include API access and set each plan&apos;s limits.</p>
                <div className="mt-4 overflow-x-auto">
                    <table className="table-hover w-full min-w-[720px]">
                        <thead>
                            <tr className="bg-[#f6f8fa] text-sm font-bold text-black dark:bg-[#1a2941] dark:text-white-light">
                                <th className="px-4 py-3 text-left">Plan</th>
                                <th className="px-4 py-3 text-left">API Access</th>
                                <th className="px-4 py-3 text-left">Rate Limit</th>
                                <th className="px-4 py-3 text-left">Key Limit</th>
                            </tr>
                        </thead>
                        <tbody>
                            {planRows.map((plan) => (
                                <tr key={plan.planTier} className="border-t border-[#ebedf2] dark:border-[#191e3a]">
                                    <td className="px-4 py-3 text-sm font-semibold text-dark dark:text-white-light">{plan.label}</td>
                                    <td className="px-4 py-3">
                                        <Switch
                                            checked={plan.apiEnabled}
                                            label={plan.apiEnabled ? 'On' : 'Off'}
                                            onChange={(apiEnabled) => setPlanRows((current) => current.map((row) => (row.planTier === plan.planTier ? { ...row, apiEnabled } : row)))}
                                        />
                                    </td>
                                    <td className="px-4 py-3 text-sm text-dark">
                                        {plan.apiEnabled ? (
                                            <label className="inline-flex items-center gap-2">
                                                <input
                                                    aria-label={`${plan.label} rate limit`}
                                                    className="form-input h-9 w-24"
                                                    type="number"
                                                    min={1}
                                                    max={10000}
                                                    value={plan.rateLimitPerMinute ?? ''}
                                                    onChange={(event) =>
                                                        setPlanRows((current) =>
                                                            current.map((row) =>
                                                                row.planTier === plan.planTier ? { ...row, rateLimitPerMinute: event.target.value === '' ? null : Number(event.target.value) } : row,
                                                            ),
                                                        )
                                                    }
                                                />
                                                <span className="text-white-dark">req / min</span>
                                            </label>
                                        ) : (
                                            formatRateLimit(null, false)
                                        )}
                                    </td>
                                    <td className="px-4 py-3 text-sm text-dark">
                                        {plan.apiEnabled ? (
                                            <label className="inline-flex items-center gap-2">
                                                <input
                                                    aria-label={`${plan.label} key limit`}
                                                    className="form-input h-9 w-24"
                                                    type="number"
                                                    min={0}
                                                    max={1000}
                                                    placeholder="Unlimited"
                                                    value={plan.maxKeys ?? ''}
                                                    onChange={(event) =>
                                                        setPlanRows((current) =>
                                                            current.map((row) => (row.planTier === plan.planTier ? { ...row, maxKeys: event.target.value === '' ? null : Number(event.target.value) } : row)),
                                                        )
                                                    }
                                                />
                                                <span className="text-white-dark">{formatKeyLimit(plan.maxKeys, true)}</span>
                                            </label>
                                        ) : (
                                            '—'
                                        )}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
                <div className="mt-5 flex justify-end">
                    <button
                        type="button"
                        className="btn btn-primary h-[38px] py-0"
                        disabled={pending}
                        onClick={() =>
                            void post({
                                action: 'save_plans',
                                plans: planRows.map((plan) => ({
                                    plan_tier: plan.planTier,
                                    api_enabled: plan.apiEnabled,
                                    rate_limit_per_minute: plan.apiEnabled ? plan.rateLimitPerMinute : null,
                                    max_keys: plan.apiEnabled ? plan.maxKeys : null,
                                })),
                            })
                        }
                    >
                        {pending ? <TevuLoader size="sm" centered={false} label="Saving limits" /> : 'Save Limits'}
                    </button>
                </div>
            </section>

            <section className="panel border border-white-light shadow-[0_2px_6px_rgba(0,0,0,0.04)] dark:border-[#191e3a]">
                <h2 className="text-lg font-bold text-black dark:text-white-light">Company API Usage & Key Control</h2>
                <p className="mt-1 text-sm text-white-dark">See API usage for each company, and pause or revoke access when needed.</p>
                <div className="mt-4 overflow-x-auto">
                    <table className="table-hover w-full min-w-[860px]">
                        <thead>
                            <tr className="bg-[#f6f8fa] text-sm font-bold text-black dark:bg-[#1a2941] dark:text-white-light">
                                <th className="px-4 py-3 text-left">Company</th>
                                <th className="px-4 py-3 text-left">Plan</th>
                                <th className="px-4 py-3 text-left">Active Keys</th>
                                <th className="px-4 py-3 text-left">Requests (24h)</th>
                                <th className="px-4 py-3 text-left">Status</th>
                                <th className="px-4 py-3 text-left">Actions</th>
                            </tr>
                        </thead>
                        <tbody>
                            {companyRows.length === 0 ? (
                                <tr>
                                    <td colSpan={6} className="px-4 py-8 text-center text-sm text-white-dark">
                                        No companies yet.
                                    </td>
                                </tr>
                            ) : (
                                companyRows.map((company) => (
                                    <tr key={company.id} className="border-t border-[#ebedf2] dark:border-[#191e3a]">
                                        <td className="px-4 py-4 text-sm font-semibold text-dark dark:text-white-light">{company.name}</td>
                                        <td className="px-4 py-4">
                                            <span className={`badge ${company.planTier === 'enterprise' ? 'bg-secondary/10 text-secondary' : 'bg-primary/10 text-primary'}`}>{company.planBadge}</span>
                                        </td>
                                        <td className="px-4 py-4 text-sm text-dark">{formatCount(company.activeKeys)}</td>
                                        <td className="px-4 py-4 text-sm text-dark">{formatCount(company.requests24h)}</td>
                                        <td className="px-4 py-4">
                                            {company.status === 'paused' ? <span className="badge bg-warning/10 text-warning">Paused</span> : <span className="badge bg-success/10 text-success">Active</span>}
                                        </td>
                                        <td className="px-4 py-4">
                                            <div className="flex gap-2">
                                                <button
                                                    type="button"
                                                    className="btn btn-outline-primary h-[30px] px-3 py-0 text-[13px] shadow-none"
                                                    onClick={() => setConfirm({ kind: 'company', id: company.id, name: company.name, paused: company.status !== 'paused' })}
                                                >
                                                    {company.status === 'paused' ? 'Resume' : 'Pause'}
                                                </button>
                                                <button type="button" className="btn btn-outline-danger h-[30px] px-3 py-0 text-[13px]" onClick={() => setConfirm({ kind: 'revoke', id: company.id, name: company.name })}>
                                                    Revoke All
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>
            </section>

            <ConfirmModal
                state={confirm}
                pending={pending}
                onClose={() => {
                    if (!pending) setConfirm(null);
                }}
                onConfirm={confirmAction}
            />
        </div>
    );
}

function Kpi({ label, value, icon }: { label: string; value: string; icon: ReactNode }) {
    return (
        <article className="panel flex h-[88px] items-center gap-4 border border-white-light py-0 shadow-[0_2px_6px_rgba(0,0,0,0.04)] dark:border-[#191e3a]">
            <span className="grid h-[46px] w-[46px] shrink-0 place-content-center rounded-lg bg-primary/10 text-primary">{icon}</span>
            <div>
                <p className="text-[13px] text-white-dark">{label}</p>
                <p className="text-[22px] font-bold leading-tight text-black dark:text-white-light">{value}</p>
            </div>
        </article>
    );
}

function Switch({ checked, onChange, label }: { checked: boolean; onChange: (value: boolean) => void; label: string }) {
    return (
        <label className="inline-flex cursor-pointer items-center gap-2">
            <input type="checkbox" className="peer sr-only" checked={checked} onChange={(event) => onChange(event.target.checked)} />
            <span className="relative h-[22px] w-10 rounded-full bg-[#ebedf2] before:absolute before:left-0.5 before:top-0.5 before:h-[18px] before:w-[18px] before:rounded-full before:bg-white before:transition-all peer-checked:bg-primary peer-checked:before:left-[18px] dark:bg-dark" />
            <span className="text-sm text-white-dark">{label}</span>
        </label>
    );
}

function ConfirmModal({ state, pending, onClose, onConfirm }: { state: ConfirmState; pending: boolean; onClose: () => void; onConfirm: () => void }) {
    const title = state?.kind === 'revoke' ? 'Revoke all API keys?' : state?.kind === 'traffic' ? (state.paused ? 'Pause all API traffic?' : 'Resume all API traffic?') : state?.paused ? 'Pause API access?' : 'Resume API access?';
    const message =
        state?.kind === 'revoke'
            ? `Revoke every active API key for ${state.name}. Those keys stop working immediately.`
            : state?.kind === 'traffic'
              ? state.paused
                  ? 'Every company API call will be turned away until you resume traffic.'
                  : 'Companies on an included plan will be able to call the API again.'
              : state?.kind === 'company'
                ? state.paused
                    ? `Pause API calls for ${state.name}.`
                    : `Resume API calls for ${state.name}.`
                : '';
    return (
        <Transition appear show={state !== null} as={Fragment}>
            <Dialog as="div" open={state !== null} onClose={onClose} className="relative z-[999]">
                <TransitionChild as={Fragment} enter="ease-out duration-200" enterFrom="opacity-0" enterTo="opacity-100" leave="ease-in duration-150" leaveFrom="opacity-100" leaveTo="opacity-0">
                    <div className="fixed inset-0 bg-[black]/60" />
                </TransitionChild>
                <div className="fixed inset-0 overflow-y-auto">
                    <div className="flex min-h-full items-center justify-center px-4 py-8">
                        <TransitionChild as={Fragment} enter="ease-out duration-200" enterFrom="opacity-0 scale-95" enterTo="opacity-100 scale-100" leave="ease-in duration-150" leaveFrom="opacity-100 scale-100" leaveTo="opacity-0 scale-95">
                            <DialogPanel className="panel w-full max-w-lg overflow-hidden rounded-lg border-0 p-0 text-black dark:text-white-dark">
                                <button type="button" className="absolute top-4 text-white-dark hover:text-dark ltr:right-4 rtl:left-4" onClick={onClose} aria-label="Close">
                                    <IconX />
                                </button>
                                <DialogTitle className="bg-[#fbfbfb] py-3 text-lg font-medium ltr:pl-5 ltr:pr-[50px] rtl:pl-[50px] rtl:pr-5 dark:bg-[#121c2c]">{title}</DialogTitle>
                                <div className="p-5">
                                    <p className="text-sm text-white-dark">{message}</p>
                                    <div className="mt-6 flex justify-end gap-3">
                                        <button type="button" className="btn btn-outline-primary py-2 shadow-none" disabled={pending} onClick={onClose}>
                                            Cancel
                                        </button>
                                        <button type="button" className={`btn py-2 ${state?.kind === 'revoke' || (state?.kind === 'traffic' && state.paused) || (state?.kind === 'company' && state.paused) ? 'btn-danger' : 'btn-primary'}`} disabled={pending} onClick={onConfirm}>
                                            {pending ? <TevuLoader size="sm" centered={false} label="Saving API control" /> : 'Confirm'}
                                        </button>
                                    </div>
                                </div>
                            </DialogPanel>
                        </TransitionChild>
                    </div>
                </div>
            </Dialog>
        </Transition>
    );
}
