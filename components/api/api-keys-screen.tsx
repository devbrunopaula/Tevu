'use client';

import { TevuLoader } from '@/components/elements/tevu-loader';
import IconChecks from '@/components/icon/icon-checks';
import IconCopy from '@/components/icon/icon-copy';
import IconFile from '@/components/icon/icon-file';
import IconInfoTriangle from '@/components/icon/icon-info-triangle';
import IconPlus from '@/components/icon/icon-plus';
import IconBox from '@/components/icon/icon-box';
import IconX from '@/components/icon/icon-x';
import { PUBLIC_API_BASE_URL } from '@/lib/api/v1/types';
import type { PermissionBadge } from '@/lib/api/v1/present';
import { Dialog, DialogPanel, DialogTitle, Transition, TransitionChild } from '@headlessui/react';
import Link from 'next/link';
import { Fragment, useState, type ReactNode } from 'react';

export type ApiKeyCard = {
    id: string;
    name: string;
    prefixLabel: string;
    badges: PermissionBadge[];
    lastUsedLabel: string;
    expiresLabel: string;
    status: 'active' | 'revoked' | 'expired';
    canRevoke: boolean;
};

type ScopeChoice = 'loads:read' | 'loads:write' | 'documents:read' | 'documents:write' | 'costs:read' | 'costs:write' | 'settlements:read' | 'settlements:write' | 'equipment:read' | 'equipment:write' | 'ifta:read' | 'eld:write' | 'telematics:write' | 'reports:read' | 'audit:read';

const SCOPE_CHOICES: Array<{ id: ScopeChoice; label: string }> = [
    { id: 'loads:read', label: 'Loads (Read)' },
    { id: 'loads:write', label: 'Loads (Write)' },
    { id: 'documents:read', label: 'Documents (Read)' },
    { id: 'documents:write', label: 'Documents (Write)' },
    { id: 'costs:read', label: 'Cost Per Mile (Read)' },
    { id: 'costs:write', label: 'Cost Per Mile (Write)' },
    { id: 'settlements:read', label: 'Settlements (Read)' },
    { id: 'settlements:write', label: 'Settlements (Write)' },
    { id: 'equipment:read', label: 'Equipment (Read)' },
    { id: 'equipment:write', label: 'Equipment (Write)' },
    { id: 'ifta:read', label: 'IFTA (Read)' },
    { id: 'eld:write', label: 'ELD (Write)' },
    { id: 'telematics:write', label: 'Telematics (Write)' },
    { id: 'reports:read', label: 'Reports (Read)' },
    { id: 'audit:read', label: 'Audit Log (Read)' },
];

const LOADS = ['List loads with filters by date, status, or load number', 'View load financials, miles, and rate per mile', 'Create new loads', "Update a load's status"];
const DOCUMENTS = ['List rate confirmations, BOLs, and PODs on a load', 'Get secure, short-lived download links', 'Upload new documents to a load'];
const COSTS = ['Read break-even cost per mile and Profit Map tiers', 'Update monthly miles, fuel locks, and itemized operating costs'];

function badgeClass(tone: PermissionBadge['tone']) {
    if (tone === 'muted') return 'badge border-white-dark text-white-dark';
    if (tone === 'read') return 'badge badge-outline-info';
    return 'badge badge-outline-primary';
}

function statusBadge(status: ApiKeyCard['status']) {
    if (status === 'active') return <span className="badge bg-success/10 text-success">Active</span>;
    if (status === 'expired') return <span className="badge bg-warning/10 text-warning">Expired</span>;
    return <span className="badge bg-white-dark/10 text-white-dark">Revoked</span>;
}

async function copyText(value: string) {
    await navigator.clipboard.writeText(value);
}

export default function ApiKeysScreen({
    keys,
    canManage,
    planEnabled,
    companyPaused,
    unavailable,
    initialModal = null,
    revealedSecret = null,
}: {
    keys: ApiKeyCard[];
    canManage: boolean;
    planEnabled: boolean;
    companyPaused: boolean;
    unavailable: string | null;
    initialModal?: 'create' | 'reveal' | null;
    revealedSecret?: string | null;
}) {
    const [rows, setRows] = useState(keys);
    const [modal, setModal] = useState<'create' | 'reveal' | null>(initialModal);
    const [secret, setSecret] = useState<string | null>(revealedSecret);
    const [name, setName] = useState('');
    const [scopes, setScopes] = useState<ScopeChoice[]>(['loads:read', 'loads:write']);
    const [expiresIn, setExpiresIn] = useState<'never' | '90d' | '1y'>('never');
    const [pending, setPending] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [copied, setCopied] = useState<'url' | 'secret' | null>(null);
    const [revoking, setRevoking] = useState<string | null>(null);

    const createBlocked = !canManage || !planEnabled || companyPaused;

    const toggleScope = (scope: ScopeChoice) => {
        setScopes((current) => (current.includes(scope) ? current.filter((item) => item !== scope) : [...current, scope]));
    };

    const onCopy = async (value: string, which: 'url' | 'secret') => {
        await copyText(value);
        setCopied(which);
        window.setTimeout(() => setCopied((current) => (current === which ? null : current)), 1500);
    };

    const createKey = async () => {
        setError(null);
        if (!name.trim()) {
            setError('Enter a name for this API key.');
            return;
        }
        if (scopes.length === 0) {
            setError('Choose at least one permission.');
            return;
        }
        setPending(true);
        try {
            const response = await fetch('/api/settings/api-keys', {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ name: name.trim(), scopes, expires_in: expiresIn }),
            });
            const payload = (await response.json()) as { secret?: string; data?: ApiKeyCard; error?: { message?: string } };
            if (!response.ok || !payload.secret || !payload.data) {
                setError(payload.error?.message ?? 'The API key could not be created.');
                return;
            }
            setRows((current) => [payload.data as ApiKeyCard, ...current]);
            setSecret(payload.secret);
            setName('');
            setModal('reveal');
        } catch {
            setError('The API key could not be created.');
        } finally {
            setPending(false);
        }
    };

    const revoke = async (id: string) => {
        setRevoking(id);
        try {
            const response = await fetch(`/api/settings/api-keys/${id}`, { method: 'DELETE' });
            if (!response.ok) {
                return;
            }
            setRows((current) =>
                current.map((row) =>
                    row.id === id
                        ? {
                              ...row,
                              status: 'revoked',
                              canRevoke: false,
                              expiresLabel: '—',
                              badges: row.badges.map((badge) => ({ ...badge, tone: 'muted' as const })),
                          }
                        : row,
                ),
            );
        } finally {
            setRevoking(null);
        }
    };

    return (
        <div className="space-y-6">
            <div className="mb-[15px]">
                <Link href="/settings" className="tevu-page-back !mb-0">
                    ← Back to Settings
                </Link>
            </div>

            {unavailable ? <p className="panel text-danger">{unavailable}</p> : null}
            {!unavailable && !planEnabled ? (
                <p className="panel text-sm text-white-dark">API access is included with Fleet and Enterprise.</p>
            ) : null}
            {!unavailable && companyPaused ? <p className="panel text-sm text-white-dark">API access is paused for this company.</p> : null}

            <section className="panel border border-white-light p-5 shadow-[0_2px_6px_rgba(0,0,0,0.04)] dark:border-[#191e3a]">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="hidden xl:block">
                        <h1 className="text-lg font-bold text-black dark:text-white-light">API Keys</h1>
                        <p className="mt-1 text-sm text-white-dark">Connect accounting, dispatch, or custom tools to your company&apos;s Tevu data.</p>
                    </div>
                    <div className="xl:hidden">
                        <h1 className="text-lg font-bold text-black dark:text-white-light">API Keys</h1>
                        <p className="mt-1 text-sm text-white-dark">Connect accounting, dispatch, or custom tools to your company&apos;s Tevu data.</p>
                    </div>
                    <button
                        type="button"
                        className="btn btn-primary h-[38px] w-full gap-2 px-5 py-0 shadow-[0_4px_14px_rgba(67,97,238,0.35)] xl:w-auto"
                        disabled={createBlocked}
                        onClick={() => {
                            setError(null);
                            setModal('create');
                        }}
                    >
                        <IconPlus className="h-4 w-4" />
                        Create API Key
                    </button>
                </div>

                <div className="mt-5 hidden xl:block">
                    <table className="table-hover w-full">
                        <thead>
                            <tr className="bg-[#f6f8fa] text-sm font-bold text-black dark:bg-[#1a2941] dark:text-white-light">
                                <th className="px-4 py-3 text-left">Name</th>
                                <th className="px-4 py-3 text-left">Key Prefix</th>
                                <th className="px-4 py-3 text-left">Permissions</th>
                                <th className="px-4 py-3 text-left">Last Used</th>
                                <th className="px-4 py-3 text-left">Expires</th>
                                <th className="px-4 py-3 text-left">Status</th>
                                <th className="px-4 py-3 text-left">Action</th>
                            </tr>
                        </thead>
                        <tbody>
                            {rows.length === 0 ? (
                                <tr>
                                    <td colSpan={7} className="px-4 py-8 text-center text-sm text-white-dark">
                                        No API keys yet.
                                    </td>
                                </tr>
                            ) : (
                                rows.map((row) => {
                                    const muted = row.status !== 'active';
                                    return (
                                        <tr key={row.id} className="border-t border-[#ebedf2] dark:border-[#191e3a]">
                                            <td className={`px-4 py-3 text-sm font-semibold ${muted ? 'text-white-dark' : 'text-dark dark:text-white-light'}`}>{row.name}</td>
                                            <td className={`px-4 py-3 text-[13px] font-semibold ${muted ? 'text-white-dark' : 'text-dark dark:text-white-light'}`}>{row.prefixLabel}</td>
                                            <td className="px-4 py-3">
                                                <div className="flex flex-col items-start gap-1.5">
                                                    {row.badges.map((badge) => (
                                                        <span key={badge.label} className={badgeClass(badge.tone)}>
                                                            {badge.label}
                                                        </span>
                                                    ))}
                                                </div>
                                            </td>
                                            <td className={`px-4 py-3 text-sm ${muted ? 'text-white-dark' : 'text-dark dark:text-white-light'}`}>{row.lastUsedLabel}</td>
                                            <td className={`px-4 py-3 text-sm ${muted ? 'text-white-dark' : 'text-dark dark:text-white-light'}`}>{row.expiresLabel}</td>
                                            <td className="px-4 py-3">{statusBadge(row.status)}</td>
                                            <td className="px-4 py-3">
                                                {row.canRevoke ? (
                                                    <button type="button" className="btn btn-outline-danger h-[30px] px-3 py-0 text-[13px]" disabled={revoking === row.id} onClick={() => void revoke(row.id)}>
                                                        {revoking === row.id ? <TevuLoader size="sm" centered={false} label="Revoking API key" /> : 'Revoke'}
                                                    </button>
                                                ) : (
                                                    <span className="text-sm text-white-dark">—</span>
                                                )}
                                            </td>
                                        </tr>
                                    );
                                })
                            )}
                        </tbody>
                    </table>
                </div>

                <div className="mt-4 space-y-4 xl:hidden">
                    {rows.length === 0 ? <p className="text-sm text-white-dark">No API keys yet.</p> : null}
                    {rows.map((row) => {
                        const muted = row.status !== 'active';
                        return (
                            <article key={row.id} className="rounded-md border border-[#e0e6ed] p-4 shadow-[0_2px_6px_rgba(0,0,0,0.04)] dark:border-[#191e3a]">
                                <div className="flex items-start justify-between gap-3">
                                    <h2 className={`text-[15px] font-bold ${muted ? 'text-white-dark' : 'text-black dark:text-white-light'}`}>{row.name}</h2>
                                    {statusBadge(row.status)}
                                </div>
                                <p className={`mt-1.5 text-[13px] ${muted ? 'text-white-dark' : 'text-dark'}`}>
                                    <span className="text-xs text-white-dark">Key Prefix </span>
                                    <span className="font-semibold">{row.prefixLabel}</span>
                                </p>
                                <div className="mt-2.5 flex flex-wrap gap-1.5">
                                    {row.badges.map((badge) => (
                                        <span key={badge.label} className={badgeClass(badge.tone)}>
                                            {badge.label}
                                        </span>
                                    ))}
                                </div>
                                <div className="mt-3 flex gap-6 text-[13px]">
                                    <div>
                                        <p className="text-xs text-white-dark">Last Used</p>
                                        <p className={`font-semibold ${muted ? 'text-white-dark' : 'text-dark'}`}>{row.lastUsedLabel}</p>
                                    </div>
                                    <div>
                                        <p className="text-xs text-white-dark">Expires</p>
                                        <p className={`font-semibold ${muted ? 'text-white-dark' : 'text-dark'}`}>{row.expiresLabel}</p>
                                    </div>
                                </div>
                                {row.canRevoke ? (
                                    <button type="button" className="btn btn-outline-danger mt-3.5 h-11 w-full" disabled={revoking === row.id} onClick={() => void revoke(row.id)}>
                                        {revoking === row.id ? <TevuLoader size="sm" centered={false} label="Revoking API key" /> : 'Revoke'}
                                    </button>
                                ) : null}
                            </article>
                        );
                    })}
                </div>
            </section>

            <section className="panel border border-white-light p-5 shadow-[0_2px_6px_rgba(0,0,0,0.04)] dark:border-[#191e3a]">
                <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
                    <div>
                        <h2 className="text-lg font-bold text-black dark:text-white-light">V1 Endpoint Overview</h2>
                        <p className="mt-1 hidden text-sm text-white-dark xl:block">Everything your tools can do with the first version of the Tevu API.</p>
                    </div>
                    <div className="flex h-10 overflow-hidden rounded-md border border-[#e0e6ed] dark:border-[#191e3a] xl:h-[38px]">
                        <div className="hidden items-center gap-2 bg-[#f6f8fa] px-3.5 text-sm dark:bg-[#1a2941] xl:flex">
                            <span className="text-xs font-bold text-white-dark">Base URL</span>
                            <span className="font-semibold text-dark dark:text-white-light">{PUBLIC_API_BASE_URL}</span>
                        </div>
                        <div className="flex min-w-0 flex-1 items-center bg-[#f6f8fa] px-3 text-[13px] font-semibold text-dark dark:bg-[#1a2941] dark:text-white-light xl:hidden">
                            {PUBLIC_API_BASE_URL}
                        </div>
                        <button type="button" className="inline-flex h-full items-center gap-1.5 bg-primary px-3.5 text-sm font-semibold text-white" onClick={() => void onCopy(PUBLIC_API_BASE_URL, 'url')}>
                            <IconCopy className="h-4 w-4" />
                            {copied === 'url' ? 'Copied' : 'Copy'}
                        </button>
                    </div>
                </div>
                <div className="mt-5 grid gap-6 xl:grid-cols-2">
                    <EndpointCard title="Loads" items={LOADS} icon={<IconBox className="h-5 w-5" />} />
                    <EndpointCard title="Documents" items={DOCUMENTS} icon={<IconFile className="h-5 w-5" />} />
                    <EndpointCard title="Cost Per Mile" items={COSTS} icon={<IconFile className="h-5 w-5" />} />
                </div>
                <Link href="/docs" className="mt-4 inline-flex text-[13px] font-semibold text-primary">
                    Need help integrating? View API Docs →
                </Link>
            </section>

            <Modal open={modal === 'create'} title="Create API Key" onClose={() => (pending ? undefined : setModal(null))}>
                <label className="text-sm font-semibold text-black dark:text-white-light" htmlFor="api-key-name">
                    Key Name
                </label>
                <input id="api-key-name" className="form-input mt-2 h-[38px]" placeholder="e.g. QuickBooks Sync" value={name} onChange={(event) => setName(event.target.value)} />
                <p className="mb-2.5 mt-5 text-sm font-semibold text-black dark:text-white-light">Permissions</p>
                <div className="grid grid-cols-1 gap-y-3 sm:grid-cols-2">
                    {SCOPE_CHOICES.map((choice) => (
                        <label key={choice.id} className="inline-flex items-center gap-2 text-sm text-dark dark:text-white-light">
                            <input type="checkbox" className="form-checkbox" checked={scopes.includes(choice.id)} onChange={() => toggleScope(choice.id)} />
                            {choice.label}
                        </label>
                    ))}
                </div>
                <label className="mb-2 mt-5 block text-sm font-semibold text-black dark:text-white-light" htmlFor="api-key-expiration">
                    Expiration
                </label>
                <select id="api-key-expiration" className="form-select h-[38px]" value={expiresIn} onChange={(event) => setExpiresIn(event.target.value as 'never' | '90d' | '1y')}>
                    <option value="never">Never</option>
                    <option value="90d">90 Days</option>
                    <option value="1y">1 Year</option>
                </select>
                <p className="mt-1.5 text-xs text-white-dark">Options: Never, 90 Days, 1 Year</p>
                {error ? <p className="mt-3 text-sm text-danger">{error}</p> : null}
                <div className="mt-5 flex justify-end gap-3 border-t border-[#e0e6ed] pt-4 dark:border-[#191e3a]">
                    <button type="button" className="btn btn-outline-primary h-[38px] py-0 shadow-none" disabled={pending} onClick={() => setModal(null)}>
                        Cancel
                    </button>
                    <button type="button" className="btn btn-primary h-[38px] py-0" disabled={pending} onClick={() => void createKey()}>
                        {pending ? <TevuLoader size="sm" centered={false} label="Creating API key" /> : 'Create Key'}
                    </button>
                </div>
            </Modal>

            <Modal
                open={modal === 'reveal'}
                title="API Key Created"
                onClose={() => {
                    setModal(null);
                    setSecret(null);
                }}
            >
                <div className="flex flex-col items-center text-center">
                    <span className="grid h-14 w-14 place-content-center rounded-full bg-success/10 text-success">
                        <IconChecks className="h-7 w-7" />
                    </span>
                    <p className="mt-3 text-lg font-bold text-black dark:text-white-light">Your new API key is ready</p>
                </div>
                <div className="mt-5 flex h-11 overflow-hidden rounded-md border border-[#e0e6ed] dark:border-[#191e3a]">
                    <input
                        readOnly
                        className="form-input h-full flex-1 rounded-none border-0 bg-[#f6f8fa] font-semibold text-dark dark:bg-[#121e32] dark:text-[#e0e6ed]"
                        value={secret ?? ''}
                        aria-label="API key"
                    />
                    <button type="button" className="inline-flex items-center gap-1.5 bg-primary px-4 text-sm font-semibold text-white" onClick={() => secret && void onCopy(secret, 'secret')}>
                        <IconCopy className="h-4 w-4" />
                        {copied === 'secret' ? 'Copied' : 'Copy'}
                    </button>
                </div>
                <div className="mt-4 flex gap-2.5 rounded-md bg-warning-light p-3 text-sm text-warning dark:bg-warning/10">
                    <IconInfoTriangle className="mt-0.5 h-[18px] w-[18px] shrink-0" />
                    <p>Copy and store this key somewhere safe. For security, you won&apos;t be able to view it again.</p>
                </div>
                <div className="mt-5 flex justify-end border-t border-[#e0e6ed] pt-4 dark:border-[#191e3a]">
                    <button
                        type="button"
                        className="btn btn-primary h-[38px] py-0"
                        onClick={() => {
                            setModal(null);
                            setSecret(null);
                        }}
                    >
                        Done
                    </button>
                </div>
            </Modal>
        </div>
    );
}

function EndpointCard({ title, items, icon }: { title: string; items: string[]; icon: ReactNode }) {
    return (
        <div className="rounded-md border border-[#e0e6ed] p-4 dark:border-[#191e3a] xl:p-[18px]">
            <div className="mb-3 hidden items-center gap-3 xl:flex">
                <span className="grid h-10 w-10 place-content-center rounded-lg bg-primary/10 text-primary">{icon}</span>
                <h3 className="text-base font-bold text-black dark:text-white-light">{title}</h3>
            </div>
            <h3 className="mb-2 text-[15px] font-bold text-black dark:text-white-light xl:hidden">{title}</h3>
            <ul className="space-y-2">
                {items.map((item) => (
                    <li key={item} className="flex items-start gap-2.5 text-sm text-dark dark:text-white-light xl:text-sm">
                        <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />
                        <span className="text-[13px] xl:text-sm">{item}</span>
                    </li>
                ))}
            </ul>
        </div>
    );
}

function Modal({ open, title, onClose, children }: { open: boolean; title: string; onClose: () => void; children: ReactNode }) {
    return (
        <Transition appear show={open} as={Fragment}>
            <Dialog as="div" open={open} onClose={onClose} className="relative z-[999]">
                <TransitionChild as={Fragment} enter="ease-out duration-200" enterFrom="opacity-0" enterTo="opacity-100" leave="ease-in duration-150" leaveFrom="opacity-100" leaveTo="opacity-0">
                    <div className="fixed inset-0 bg-[black]/60" />
                </TransitionChild>
                <div className="fixed inset-0 overflow-y-auto">
                    <div className="flex min-h-full items-center justify-center px-4 py-8">
                        <TransitionChild as={Fragment} enter="ease-out duration-200" enterFrom="opacity-0 scale-95" enterTo="opacity-100 scale-100" leave="ease-in duration-150" leaveFrom="opacity-100 scale-100" leaveTo="opacity-0 scale-95">
                            <DialogPanel className="panel w-full max-w-[500px] overflow-hidden rounded-lg border-0 p-0 text-black dark:text-white-dark">
                                <button type="button" className="absolute top-4 text-white-dark hover:text-dark ltr:right-4 rtl:left-4" onClick={onClose} aria-label="Close">
                                    <IconX />
                                </button>
                                <DialogTitle className="bg-[#fbfbfb] py-3 text-lg font-bold ltr:pl-6 ltr:pr-[50px] rtl:pl-[50px] rtl:pr-6 dark:bg-[#121c2c]">{title}</DialogTitle>
                                <div className="p-6">{children}</div>
                            </DialogPanel>
                        </TransitionChild>
                    </div>
                </div>
            </Dialog>
        </Transition>
    );
}
