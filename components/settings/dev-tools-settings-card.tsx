'use client';

import DevToolsClearConfirmModal from '@/components/settings/dev-tools-clear-confirm-modal';
import { TevuLoader } from '@/components/elements/tevu-loader';
import type { DemoDataCounts } from '@/lib/dev-tools/counts';
import { demoCountsTotal } from '@/lib/dev-tools/counts';
import { toast } from '@/lib/ui/toast';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';

type ActionState = 'idle' | 'seed' | 'clear';

function CountRow({ label, value }: { label: string; value: number }) {
    return (
        <div className="flex items-center justify-between gap-4 border-b border-[#ebedf2] py-2 last:border-0 dark:border-[#1b2e4b]">
            <span className="text-sm text-white-dark">{label}</span>
            <span className="font-semibold tabular-nums text-black dark:text-white-light">{value}</span>
        </div>
    );
}

export function DevToolsSettingsCard({ tenantId }: { tenantId: string }) {
    const router = useRouter();
    const [counts, setCounts] = useState<DemoDataCounts | null>(null);
    const [loadingCounts, setLoadingCounts] = useState(true);
    const [action, setAction] = useState<ActionState>('idle');
    const [message, setMessage] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [confirmClear, setConfirmClear] = useState(false);
    const [lastResult, setLastResult] = useState<{ kind: 'seed' | 'clear'; counts: DemoDataCounts } | null>(null);

    const query = `tenantId=${encodeURIComponent(tenantId)}`;

    const refreshCounts = useCallback(async () => {
        setLoadingCounts(true);
        try {
            const response = await fetch(`/api/dev-tools/demo-data/counts?${query}`, { cache: 'no-store' });
            if (!response.ok) {
                setCounts(null);
                return;
            }
            const payload = (await response.json()) as { counts: DemoDataCounts };
            setCounts(payload.counts);
        } finally {
            setLoadingCounts(false);
        }
    }, [query]);

    useEffect(() => {
        void refreshCounts();
    }, [refreshCounts]);

    async function runSeed() {
        setAction('seed');
        setError(null);
        setMessage(null);
        try {
            const response = await fetch(`/api/dev-tools/demo-data/seed?${query}`, { method: 'POST' });
            const payload = (await response.json()) as { counts?: DemoDataCounts; error?: string };
            if (!response.ok) {
                const message = payload.error ?? 'Seed failed.';
                setError(message);
                toast.error(message);
                return;
            }
            if (payload.counts) {
                setLastResult({ kind: 'seed', counts: payload.counts });
                setMessage('Demo dataset inserted.');
                toast.success('Demo data seeded');
            }
            await refreshCounts();
            router.refresh();
        } catch {
            const message = 'Seed failed.';
            setError(message);
            toast.error(message);
        } finally {
            setAction('idle');
        }
    }

    async function runClear() {
        setAction('clear');
        setError(null);
        setMessage(null);
        setConfirmClear(false);
        try {
            const response = await fetch(`/api/dev-tools/demo-data/clear?${query}`, { method: 'POST' });
            const payload = (await response.json()) as { counts?: DemoDataCounts; error?: string };
            if (!response.ok) {
                const message = payload.error ?? 'Clear failed.';
                setError(message);
                toast.error(message);
                return;
            }
            if (payload.counts) {
                setLastResult({ kind: 'clear', counts: payload.counts });
                setMessage('Demo records removed.');
                toast.success('Demo data cleared');
            }
            await refreshCounts();
            router.refresh();
        } catch {
            const message = 'Clear failed.';
            setError(message);
            toast.error(message);
        } finally {
            setAction('idle');
        }
    }

    const pending = action !== 'idle';
    const total = counts ? demoCountsTotal(counts) : 0;

    return (
        <section className="panel" data-dev-tools-card>
            <div className="mb-4 flex flex-wrap items-center gap-3">
                <h2 className="text-lg font-semibold text-black dark:text-white-light">Dev Tools</h2>
                <span className="tevu-dev-only-badge">DEV ONLY</span>
            </div>
            <p className="mb-5 text-sm text-white-dark">
                Seed or remove tagged demo loads, fuel, contacts, documents, and compliance samples for this company. Production never shows this panel.
            </p>

            <div className="mb-6 rounded-md border border-[#ebedf2] p-4 dark:border-[#1b2e4b]">
                <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide text-white-dark">Tagged demo records</h3>
                {loadingCounts ? (
                    <div className="flex justify-center py-6">
                        <TevuLoader size="sm" label="Loading counts" />
                    </div>
                ) : counts ? (
                    <>
                        <CountRow label="Loads" value={counts.loads} />
                        <CountRow label="Fuel purchases" value={counts.fuelPurchases} />
                        <CountRow label="Contacts" value={counts.contacts} />
                        <CountRow label="Contact notes" value={counts.contactNotes} />
                        <CountRow label="Conversations" value={counts.contactConversations} />
                        <CountRow label="Load documents" value={counts.loadDocuments} />
                        <CountRow label="Operator certifications" value={counts.operatorCertifications} />
                        <CountRow label="Demo truck unit marker" value={counts.truckSetupTagged} />
                        <CountRow label="Equipment units" value={counts.equipmentUnits} />
                        <CountRow label="Maintenance logs" value={counts.equipmentLogs} />
                        <CountRow label="PM schedules" value={counts.equipmentPmSchedules} />
                        <CountRow label="DVIR inspections" value={counts.equipmentDvirs} />
                        <p className="mt-3 text-xs text-white-dark">Total tagged rows: {total}</p>
                    </>
                ) : (
                    <p className="text-sm text-white-dark">Counts unavailable.</p>
                )}
            </div>

            {message ? <p className="mb-3 text-sm text-success">{message}</p> : null}
            {error ? <p className="mb-3 text-sm text-danger">{error}</p> : null}
            {lastResult ? (
                <p className="mb-4 text-xs text-white-dark">
                    Last {lastResult.kind === 'seed' ? 'seed' : 'clear'} — loads {lastResult.counts.loads}, fuel {lastResult.counts.fuelPurchases}, contacts{' '}
                    {lastResult.counts.contacts}, documents {lastResult.counts.loadDocuments}.
                </p>
            ) : null}

            <div className="flex flex-wrap gap-3">
                <button type="button" className="btn btn-primary" disabled={pending} onClick={() => void runSeed()}>
                    {action === 'seed' ? <TevuLoader size="sm" centered={false} label="Seeding" /> : null}
                    <span>{action === 'seed' ? 'Seeding…' : 'Seed demo data'}</span>
                </button>
                <button type="button" className="btn btn-outline-danger" disabled={pending || total === 0} onClick={() => setConfirmClear(true)}>
                    Clear demo data
                </button>
            </div>

            <DevToolsClearConfirmModal open={confirmClear} pending={action === 'clear'} onClose={() => setConfirmClear(false)} onConfirm={() => void runClear()} />
        </section>
    );
}