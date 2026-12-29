'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { toast } from '@/lib/ui/toast';
import type { TenantIntegrationPublic } from '@/lib/integrations/store';
import type { IntegrationSyncLogSnapshot } from '@/lib/integrations/store';
import {
    accountOptionLabel,
    applySuggestedMappings,
    DEFAULT_QUICKBOOKS_SYNC_SETTINGS,
    uniqueQuickBooksAccounts,
    type QuickBooksAccountMappings,
    type QuickBooksSyncSettings,
} from '@/lib/integrations/quickbooks/settings';
import { QuickBooksFeedCard } from '@/components/settings/marketplace/quickbooks-feed-card';

export type QuickBooksAccountOption = { qboId: string; name: string; accountType?: string | null; accountSubType?: string | null };
export type QuickBooksReviewRow = {
    id: string;
    label: string;
    message: string;
    hint: string | null;
    createdAt: string;
};
export type QuickBooksHistoryRow = {
    id: string;
    occurredAt: string;
    itemLabel: string;
    direction: string;
    result: string;
    amountCents: number | null;
};

const EMPTY_ACCOUNTS: QuickBooksAccountOption[] = [];
const EMPTY_REVIEWS: QuickBooksReviewRow[] = [];
const EMPTY_HISTORY: QuickBooksHistoryRow[] = [];
const EMPTY_LOGS: Record<string, IntegrationSyncLogSnapshot> = {};

type QuickBooksDetailProps = {
    connection: TenantIntegrationPublic | null;
    canManage: boolean;
    quickbooksConfigured: boolean;
    settings?: QuickBooksSyncSettings;
    accounts?: QuickBooksAccountOption[];
    reviews?: QuickBooksReviewRow[];
    history?: QuickBooksHistoryRow[];
    syncLogsByFeed?: Record<string, IntegrationSyncLogSnapshot>;
    syncRunning?: boolean;
};

function formatSyncedAt(value: string | null): string {
    if (!value) {
        return 'Never';
    }
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
        return 'Never';
    }
    return date.toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
}

function formatHistoryAt(value: string): string {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
        return value;
    }
    return date.toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
}

function formatAmount(cents: number | null): string {
    if (cents == null) {
        return '—';
    }
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(cents / 100);
}

export function QuickBooksDetail({
    connection,
    canManage,
    quickbooksConfigured,
    settings: initialSettings,
    accounts = EMPTY_ACCOUNTS,
    reviews = EMPTY_REVIEWS,
    history = EMPTY_HISTORY,
    syncLogsByFeed = EMPTY_LOGS,
    syncRunning: initialSyncRunning = false,
}: QuickBooksDetailProps) {
    const router = useRouter();
    const searchParams = useSearchParams();
    const tab = searchParams.get('tab') === 'configuration' ? 'configuration' : 'overview';
    const uniqueAccounts = uniqueQuickBooksAccounts(accounts);
    const suggestedSettings = initialSettings
        ? { ...initialSettings, mappings: applySuggestedMappings(initialSettings.mappings, uniqueAccounts) }
        : DEFAULT_QUICKBOOKS_SYNC_SETTINGS;
    const [settings, setSettings] = useState<QuickBooksSyncSettings>(suggestedSettings);
    const [busy, setBusy] = useState(false);
    const [syncing, setSyncing] = useState(initialSyncRunning);
    const [liveConnection, setLiveConnection] = useState(connection);
    const [liveReviews, setLiveReviews] = useState(reviews);
    const [liveHistory, setLiveHistory] = useState(history);
    const [liveLogs, setLiveLogs] = useState(syncLogsByFeed);
    const [liveAccounts, setLiveAccounts] = useState(uniqueAccounts);
    const pollRef = useRef<number | null>(null);
    const viewConnection = liveConnection ?? connection;
    const connected = viewConnection?.status === 'connected' || viewConnection?.status === 'needs_reauth';

    useEffect(() => {
        setLiveConnection(connection);
        setLiveReviews(reviews);
        setLiveHistory(history);
        setLiveLogs(syncLogsByFeed);
        setLiveAccounts(uniqueQuickBooksAccounts(accounts));
        if (initialSettings) {
            setSettings({ ...initialSettings, mappings: applySuggestedMappings(initialSettings.mappings, uniqueQuickBooksAccounts(accounts)) });
        }
    }, [connection, reviews, history, syncLogsByFeed, accounts, initialSettings]);

    const applySnapshot = (payload: {
        running?: boolean;
        connection?: TenantIntegrationPublic | null;
        settings?: QuickBooksSyncSettings;
        accounts?: QuickBooksAccountOption[];
        reviews?: QuickBooksReviewRow[];
        history?: QuickBooksHistoryRow[];
        logsByFeed?: Record<string, IntegrationSyncLogSnapshot>;
    }) => {
        if (payload.connection !== undefined) {
            setLiveConnection(payload.connection);
        }
        if (payload.reviews) {
            setLiveReviews(payload.reviews);
        }
        if (payload.history) {
            setLiveHistory(payload.history);
        }
        if (payload.logsByFeed) {
            setLiveLogs(payload.logsByFeed);
        }
        if (payload.accounts) {
            setLiveAccounts(uniqueQuickBooksAccounts(payload.accounts));
        }
        if (payload.settings) {
            setSettings({
                ...payload.settings,
                mappings: applySuggestedMappings(payload.settings.mappings, uniqueQuickBooksAccounts(payload.accounts ?? liveAccounts)),
            });
        }
        setSyncing(Boolean(payload.running));
    };

    const pollStatus = async () => {
        const response = await fetch('/api/integrations/quickbooks/sync', { method: 'GET' });
        if (!response.ok) {
            return null;
        }
        const payload = (await response.json()) as {
            running?: boolean;
            connection?: TenantIntegrationPublic | null;
            settings?: QuickBooksSyncSettings;
            accounts?: QuickBooksAccountOption[];
            reviews?: QuickBooksReviewRow[];
            history?: QuickBooksHistoryRow[];
            logsByFeed?: Record<string, IntegrationSyncLogSnapshot>;
        };
        applySnapshot(payload);
        return payload;
    };

    const stopPolling = () => {
        if (pollRef.current != null) {
            window.clearInterval(pollRef.current);
            pollRef.current = null;
        }
    };

    const startPolling = () => {
        stopPolling();
        pollRef.current = window.setInterval(() => {
            void pollStatus();
        }, 2000);
    };

    useEffect(() => {
        if (!connected) {
            return;
        }
        void pollStatus();
        if (initialSyncRunning) {
            startPolling();
        }
        return () => stopPolling();
        // Poll helpers close over current state setters; mount/connection is enough.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [connected, initialSyncRunning]);

    useEffect(() => {
        if (syncing) {
            startPolling();
            return;
        }
        stopPolling();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [syncing]);

    useEffect(() => {
        const connectedFlag = searchParams.get('connected');
        const error = searchParams.get('error');
        if (connectedFlag === '1') {
            toast.success('QuickBooks connected');
        } else if (error === 'not_configured') {
            toast.error("QuickBooks isn't configured yet");
        } else if (error) {
            toast.error('Could not connect QuickBooks.');
        }
    }, [searchParams]);

    useEffect(() => {
        if (connection?.status === 'needs_reauth') {
            toast.error('QuickBooks needs to be reconnected.');
        }
    }, [connection?.status]);

    const connect = async () => {
        if (!canManage) {
            toast.error('Only the company owner can connect QuickBooks.');
            return;
        }
        if (!quickbooksConfigured) {
            toast.error("QuickBooks isn't configured yet");
            return;
        }
        window.location.href = '/api/integrations/quickbooks/connect';
    };

    const disconnect = async () => {
        if (!canManage) {
            toast.error('Only the company owner can disconnect QuickBooks.');
            return;
        }
        if (!window.confirm('Disconnect QuickBooks from this company?')) {
            return;
        }
        setBusy(true);
        const response = await fetch('/api/integrations/quickbooks/disconnect', { method: 'POST' });
        setBusy(false);
        if (!response.ok) {
            toast.error('Could not disconnect QuickBooks.');
            return;
        }
        toast.success('QuickBooks disconnected');
        router.refresh();
    };

    const save = async () => {
        if (!canManage) {
            toast.error('Only the company owner can save configuration.');
            return;
        }
        setBusy(true);
        const response = await fetch('/api/integrations/quickbooks/settings', {
            method: 'PATCH',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(settings),
        });
        setBusy(false);
        if (!response.ok) {
            toast.error('Could not save configuration.');
            return;
        }
        toast.success('QuickBooks settings saved');
        router.refresh();
    };

    const syncNow = async () => {
        if (!canManage) {
            toast.error('Only the company owner can sync QuickBooks.');
            return;
        }
        if (syncing) {
            return;
        }
        setBusy(true);
        setSyncing(true);
        startPolling();
        const response = await fetch('/api/integrations/quickbooks/sync', { method: 'POST' });
        let snapshot = await pollStatus();
        const started = Date.now();
        while (snapshot?.running && Date.now() - started < 10 * 60 * 1000) {
            await new Promise((resolve) => window.setTimeout(resolve, 2000));
            snapshot = await pollStatus();
        }
        setBusy(false);
        setSyncing(Boolean(snapshot?.running));
        if (response.status === 409) {
            toast.error('QuickBooks needs to be reconnected.');
            router.refresh();
            return;
        }
        if (!response.ok) {
            toast.error('Could not sync QuickBooks.');
            router.refresh();
            return;
        }
        toast.success('QuickBooks sync finished');
        router.refresh();
    };

    const reviewAction = async (id: string, action: 'retry' | 'mark_synced') => {
        if (!canManage) {
            toast.error('Only the company owner can update Needs review.');
            return;
        }
        setBusy(true);
        const response = await fetch('/api/integrations/quickbooks/errors', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ id, action }),
        });
        setBusy(false);
        if (!response.ok) {
            toast.error('Could not update that review.');
            return;
        }
        toast.success(action === 'retry' ? 'QuickBooks retry finished' : 'Marked as synced');
        router.refresh();
    };

    const logsByFeed = Object.fromEntries(
        Object.entries(liveLogs).map(([feed, row]) => [
            feed,
            { status: row.status, recordsUpserted: row.recordsUpserted, finishedAt: row.finishedAt },
        ]),
    );
    return (
        <div className="-mt-5 pb-28 pr-4 pt-[10px] sm:-mt-6 sm:pr-20 xl:-mt-6" data-quickbooks-detail>
            <Link href="/settings/marketplace" className="tevu-page-back !mb-[10px]">
                ← Back to Marketplace
            </Link>

            <div className="flex flex-col gap-4 rounded-[14px] border border-[#e6eaf2] bg-white px-5 py-[18px] shadow-[0px_6px_16px_0px_rgba(13,26,51,0.05)] dark:border-[#253b5c] dark:bg-[#0e1726] sm:flex-row sm:items-center">
                <span className="flex h-16 w-16 items-center justify-center rounded-[16px] bg-[#2ca01c] text-[30px] font-extrabold text-white">Q</span>
                <div className="min-w-0 flex-1">
                    <h1 className="text-[24px] font-bold text-[#0e1726] dark:text-white-light">QuickBooks Online</h1>
                    <div className="mt-2 flex flex-wrap gap-2">
                        <span className="rounded-full bg-[#eaf3ff] px-[10px] py-1 text-[11px] font-bold text-[#2889fe]">Accounting</span>
                        {viewConnection?.status === 'needs_reauth' ? (
                            <span className="rounded-full bg-[#fff1f1] px-[10px] py-1 text-[11px] font-bold text-[#e7515a]">Needs attention</span>
                        ) : connected ? (
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#e3f8ee] px-[10px] py-1 text-[11px] font-bold text-[#0e9f6e]">
                                <span className="h-1.5 w-1.5 rounded-full bg-[#0e9f6e]" />
                                Connected
                            </span>
                        ) : null}
                    </div>
                </div>
                {connected ? (
                    <button type="button" className="btn btn-primary" disabled={busy || syncing || !canManage} onClick={() => void syncNow()}>
                        {syncing ? 'Syncing…' : 'Sync Now'}
                    </button>
                ) : (
                    <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void connect()}>
                        Connect with QuickBooks
                    </button>
                )}
            </div>

            <div className="mt-4 flex gap-1">
                <Link
                    href="/settings/marketplace/quickbooks"
                    className={`border-b-2 px-1 pb-2 pt-1 text-[14px] ${tab === 'overview' ? 'border-[#2889fe] font-bold text-[#2889fe]' : 'border-transparent font-semibold text-[#888ea8]'}`}
                >
                    Overview
                </Link>
                <Link
                    href="/settings/marketplace/quickbooks?tab=configuration"
                    className={`border-b-2 px-1 pb-2 pt-1 text-[14px] ${tab === 'configuration' ? 'border-[#2889fe] font-bold text-[#2889fe]' : 'border-transparent font-semibold text-[#888ea8]'}`}
                >
                    Configuration
                </Link>
            </div>
            <div className="h-px bg-[#e6eaf2] dark:bg-[#253b5c]" />

            {tab === 'overview' ? <OverviewTab /> : null}
            {tab === 'configuration' ? (
                <ConfigurationTab
                    connected={connected}
                    connection={viewConnection}
                    settings={settings}
                    accounts={liveAccounts}
                    canManage={canManage}
                    busy={busy || syncing}
                    syncing={syncing}
                    reviews={liveReviews}
                    history={liveHistory}
                    logsByFeed={logsByFeed}
                    onSettings={setSettings}
                    onConnect={() => void connect()}
                    onDisconnect={() => void disconnect()}
                    onSave={() => void save()}
                    onReview={reviewAction}
                />
            ) : null}
        </div>
    );
}

function OverviewTab() {
    return (
        <div className="mt-4 flex flex-col gap-4 lg:flex-row">
            <div className="flex min-w-0 flex-1 flex-col gap-4">
                <section className="rounded-[14px] border border-[#e6eaf2] bg-white px-5 py-[18px] shadow-[0px_6px_16px_0px_rgba(13,26,51,0.05)] dark:border-[#253b5c] dark:bg-[#0e1726]">
                    <h2 className="text-[16px] font-bold text-[#0e1726] dark:text-white-light">About QuickBooks Online</h2>
                    <p className="mt-3 text-[13px] text-[#515365] dark:text-white-dark">
                        QuickBooks Online is accounting software from Intuit. Connect it to Tevu and your invoices, payments, fuel expenses, and driver settlements stay in step with your books, without typing them twice.
                    </p>
                    <p className="mt-3 text-[12px] font-bold text-[#888ea8]">Who it&apos;s for</p>
                    <p className="text-[14px] font-semibold text-[#001c56] dark:text-white-light">Owner-operators and small fleets that keep their books in QuickBooks Online</p>
                </section>
                <section className="rounded-[14px] border border-[#e6eaf2] bg-white px-5 py-[18px] shadow-[0px_6px_16px_0px_rgba(13,26,51,0.05)] dark:border-[#253b5c] dark:bg-[#0e1726]">
                    <h2 className="text-[16px] font-bold text-[#0e1726] dark:text-white-light">What syncs</h2>
                    <p className="mt-1 text-[13px] text-[#515365] dark:text-white-dark">Plain-English list of what moves between Tevu and QuickBooks.</p>
                    <SyncRow title="Customers & invoices" body="Each invoice goes to QuickBooks with linehaul, fuel surcharge, and accessorials on separate lines." direction="Tevu → QuickBooks" />
                    <SyncRow title="Payments received" body="When a payment is recorded in QuickBooks, Tevu marks the invoice Paid, Partially paid, or Overdue." direction="QuickBooks → Tevu" />
                    <SyncRow title="Fuel & expenses" body="Diesel, DEF, tolls, and repair costs post as QuickBooks expenses, with receipts attached." direction="Tevu → QuickBooks" />
                    <SyncRow title="Driver settlements" body="Each approved settlement posts as a bill, with deductions shown as lines." direction="Tevu → QuickBooks" />
                    <SyncRow title="Invoice documents" body="The POD and rate confirmation attach to the QuickBooks invoice, ready for factoring." direction="Tevu → QuickBooks" />
                    <SyncRow title="Chart of accounts" body="Tevu reads your QuickBooks accounts so you can map income and expenses from dropdowns." direction="QuickBooks → Tevu" />
                </section>
                <section className="rounded-[14px] border border-[#e6eaf2] bg-white px-5 py-[18px] shadow-[0px_6px_16px_0px_rgba(13,26,51,0.05)] dark:border-[#253b5c] dark:bg-[#0e1726]">
                    <h2 className="text-[16px] font-bold text-[#0e1726] dark:text-white-light">How it works</h2>
                    <div className="mt-4 grid gap-3 sm:grid-cols-3">
                        <Step n="1" title="Connect" body="Click Connect with QuickBooks and sign in at Intuit. Tevu never sees your QuickBooks password." />
                        <Step n="2" title="Map your accounts" body="Pick the QuickBooks account for linehaul, fuel, repairs, and factoring fees. Tevu suggests defaults." />
                        <Step n="3" title="Let it sync" body="When a load is Delivered, Tevu creates the invoice. Payments come back automatically." />
                    </div>
                </section>
                <section className="rounded-[14px] border border-[#e6eaf2] bg-white px-5 py-[18px] shadow-[0px_6px_16px_0px_rgba(13,26,51,0.05)] dark:border-[#253b5c] dark:bg-[#0e1726]">
                    <h2 className="text-[16px] font-bold text-[#0e1726] dark:text-white-light">Frequently asked questions</h2>
                    <Faq q="Does Tevu replace QuickBooks?" a="No. QuickBooks stays your accounting system. Tevu sends load, fuel, and settlement activity to it and reads payment status back." />
                    <Faq q="Will Tevu create duplicate invoices?" a="No. Tevu remembers which QuickBooks invoice belongs to each load and updates it instead of creating another. If QuickBooks rejects a duplicate number, it shows in Needs review with Retry." />
                    <Faq q="Can I use my load number as the invoice number?" a="Yes. Turn on “Custom transaction numbers” in QuickBooks, and Tevu will tell you if it is off." />
                    <Faq q="Does it work with factoring?" a="Yes. Tevu can attach the POD to the invoice and record factoring advances, reserve releases, and fees." />
                    <Faq q="What about QuickBooks Desktop?" a="This integration is for QuickBooks Online. Desktop support is not part of this design." />
                    <Faq q="Who can connect QuickBooks?" a="The company owner can connect, reconnect, or disconnect. Office staff can review sync history if the owner allows it." />
                </section>
            </div>
            <aside className="flex w-full shrink-0 flex-col gap-4 lg:w-[320px]">
                <section className="rounded-[14px] border border-[#e6eaf2] bg-white px-5 py-[18px] shadow-[0px_6px_16px_0px_rgba(13,26,51,0.05)] dark:border-[#253b5c] dark:bg-[#0e1726]">
                    <h2 className="text-[16px] font-bold text-[#0e1726] dark:text-white-light">Security & Access</h2>
                    <SecurityItem title="Secure Intuit sign-in" body="You sign in on Intuit's own page. Tevu stores the connection encrypted and refreshes it automatically." />
                    <SecurityItem title="Company-scoped data" body="Each company's QuickBooks connection and sync history are isolated from every other company." />
                    <SecurityItem title="You stay in control" body="Pause syncing, change mappings, or disconnect at any time. Records already in QuickBooks stay as they are." />
                    <p className="mt-4 flex items-start gap-2 text-[11px] text-[#888ea8]">
                        <span className="mt-[1px] flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[#e6eaf2] text-[10px] font-bold text-[#888ea8]">!</span>
                        QuickBooks is a trademark of Intuit Inc. Tevu is independent and is not affiliated with or endorsed by Intuit.
                    </p>
                </section>
                <section className="rounded-[14px] border border-[#e6eaf2] bg-white px-5 py-[18px] shadow-[0px_6px_16px_0px_rgba(13,26,51,0.05)] dark:border-[#253b5c] dark:bg-[#0e1726]">
                    <h2 className="text-[16px] font-bold text-[#0e1726] dark:text-white-light">Before you connect</h2>
                    <CheckItem text="QuickBooks Online Essentials or higher to post bills." />
                    <CheckItem text="QuickBooks Online Plus or Advanced for truck Classes." />
                    <CheckItem text="Admin access to your QuickBooks company." />
                </section>
            </aside>
        </div>
    );
}

function SyncRow({ title, body, direction }: { title: string; body: string; direction: string }) {
    return (
        <div className="flex flex-col gap-2 border-b border-[#eef1f6] py-4 last:border-b-0 sm:flex-row sm:items-center dark:border-[#253b5c]">
            <div className="min-w-0 flex-1">
                <p className="text-[14px] font-bold text-[#0e1726] dark:text-white-light">{title}</p>
                <p className="text-[12px] text-[#888ea8]">{body}</p>
            </div>
            <span className="w-fit rounded-full bg-[#eaf3ff] px-[10px] py-1 text-[11px] font-bold text-[#2889fe]">{direction}</span>
        </div>
    );
}

function Step({ n, title, body }: { n: string; title: string; body: string }) {
    return (
        <div className="rounded-[10px] bg-[#f7f9fc] px-4 py-4 dark:bg-[#1b2e4b]">
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#2889fe] text-[12px] font-bold text-white">{n}</span>
            <p className="mt-3 text-[13px] font-bold text-[#0e1726] dark:text-white-light">{title}</p>
            <p className="mt-1 text-[12px] text-[#515365] dark:text-white-dark">{body}</p>
        </div>
    );
}

function Faq({ q, a }: { q: string; a: string }) {
    return (
        <div className="border-b border-[#eef1f6] py-3 last:border-b-0 dark:border-[#253b5c]">
            <p className="text-[13px] font-bold text-[#0e1726] dark:text-white-light">{q}</p>
            <p className="mt-1 text-[12px] text-[#515365] dark:text-white-dark">{a}</p>
        </div>
    );
}

function SecurityItem({ title, body }: { title: string; body: string }) {
    return (
        <div className="mt-3">
            <p className="text-[13px] font-bold text-[#001c56] dark:text-white-light">{title}</p>
            <p className="text-[12px] text-[#515365] dark:text-white-dark">{body}</p>
        </div>
    );
}

function CheckItem({ text }: { text: string }) {
    return (
        <p className="mt-3 flex items-start gap-2 text-[12px] text-[#515365] dark:text-white-dark">
            <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#2889fe]" />
            {text}
        </p>
    );
}

const MAPPING_ROWS: Array<{ key: keyof QuickBooksAccountMappings; title: string; body: string }> = [
    { key: 'linehaulIncome', title: 'Linehaul income', body: 'Freight income from loads' },
    { key: 'fuelSurchargeIncome', title: 'Fuel surcharge income', body: 'Fuel surcharge billed to customers' },
    { key: 'accessorialIncome', title: 'Accessorial income', body: 'Detention, layover, lumper, and stop pay' },
    { key: 'fuelExpense', title: 'Fuel expense', body: 'Diesel and DEF purchases' },
    { key: 'repairsExpense', title: 'Repairs expense', body: 'Maintenance and repair invoices' },
    { key: 'factoringFees', title: 'Factoring fees', body: 'Fees charged by your factoring company' },
    { key: 'undepositedFunds', title: 'Undeposited funds', body: 'Where customer and factoring payments land before deposit' },
];

function ConfigurationTab({
    connected,
    connection,
    settings,
    accounts,
    canManage,
    busy,
    syncing,
    reviews,
    history,
    logsByFeed,
    onSettings,
    onConnect,
    onDisconnect,
    onSave,
    onReview,
}: {
    connected: boolean;
    connection: TenantIntegrationPublic | null;
    settings: QuickBooksSyncSettings;
    accounts: QuickBooksAccountOption[];
    canManage: boolean;
    busy: boolean;
    syncing: boolean;
    reviews: QuickBooksReviewRow[];
    history: QuickBooksHistoryRow[];
    logsByFeed: Record<string, { status: string; recordsUpserted: number; finishedAt: string | null }>;
    onSettings: (next: QuickBooksSyncSettings) => void;
    onConnect: () => void;
    onDisconnect: () => void;
    onSave: () => void;
    onReview: (id: string, action: 'retry' | 'mark_synced') => Promise<void>;
}) {
    const planLabel = settings.companyPlan ?? 'QuickBooks Online';
    return (
        <div className="mt-4 flex flex-col gap-4">
            <section className="rounded-[14px] border border-[#e6eaf2] bg-white px-5 py-[18px] shadow-[0px_6px_16px_0px_rgba(13,26,51,0.05)] dark:border-[#253b5c] dark:bg-[#0e1726]">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                        <p className="text-[16px] font-bold text-[#0e1726] dark:text-white-light">QuickBooks connection</p>
                        <p className="mt-1 text-[13px] text-[#515365] dark:text-white-dark">
                            {connection?.externalCompanyName ?? '—'} · {planLabel}
                        </p>
                    </div>
                    <span
                        className={`w-fit rounded-full px-[10px] py-1 text-[11px] font-bold ${
                            connection?.status === 'needs_reauth' ? 'bg-[#fff1f1] text-[#e7515a]' : connected ? 'bg-[#e3f8ee] text-[#0e9f6e]' : 'bg-[#eef1f6] text-[#6b7289]'
                        }`}
                    >
                        {connection?.status === 'needs_reauth' ? 'Needs attention' : connected ? 'Connected' : 'Not connected'}
                    </span>
                </div>
                <div className="mt-4 flex flex-wrap gap-[10px]">
                    <button type="button" className="rounded-[8px] border border-[#d5dce8] px-4 py-[10px] text-[13px] font-bold text-[#001c56] dark:text-white-light" disabled={busy || !canManage} onClick={onConnect}>
                        {connected ? 'Reconnect' : 'Connect'}
                    </button>
                    {connected ? (
                        <button type="button" className="rounded-[8px] border border-[#f3c7cb] px-4 py-[10px] text-[13px] font-bold text-[#e7515a]" disabled={busy || !canManage} onClick={onDisconnect}>
                            Disconnect
                        </button>
                    ) : null}
                </div>
            </section>

            {connected ? (
                <QuickBooksFeedCard
                    connectionStatus={connection?.status ?? 'disconnected'}
                    feedStatus={connection?.feedStatus ?? {}}
                    logsByFeed={logsByFeed}
                    lastCheckedAt={connection?.lastSyncedAt ?? null}
                    scopes={connection?.scopes ?? []}
                    syncRunning={syncing}
                />
            ) : null}

            <section className="rounded-[14px] border border-[#e6eaf2] bg-white px-5 py-[18px] shadow-[0px_6px_16px_0px_rgba(13,26,51,0.05)] dark:border-[#253b5c] dark:bg-[#0e1726]">
                <h2 className="text-[16px] font-bold text-[#0e1726] dark:text-white-light">Sync Rules</h2>
                <p className="mt-1 text-[13px] text-[#515365] dark:text-white-dark">Choose what Tevu sends to QuickBooks and when.</p>
                {connection?.status === 'needs_reauth' ? (
                    <p className="mt-3 text-[13px] font-semibold text-[#e7515a]">QuickBooks needs to be reconnected before the next sync.</p>
                ) : null}
                <ToggleRow title="Create invoice in QuickBooks when a load is Delivered" body="Sends the invoice automatically once the load is marked Delivered." checked={settings.createInvoiceOnDelivered} disabled={!canManage} onChange={(createInvoiceOnDelivered) => onSettings({ ...settings, createInvoiceOnDelivered })} />
                <ToggleRow title="Pull payment status back" body="Marks invoices Paid, Partially paid, or Overdue when QuickBooks records a payment." checked={settings.pullPaymentStatus} disabled={!canManage} onChange={(pullPaymentStatus) => onSettings({ ...settings, pullPaymentStatus })} />
                <ToggleRow title="Post fuel purchases as expenses" body="Creates a QuickBooks expense for each fuel purchase, with the receipt attached." checked={settings.postFuelExpenses} disabled={!canManage} onChange={(postFuelExpenses) => onSettings({ ...settings, postFuelExpenses })} />
                <ToggleRow title="Post driver settlements as bills" body="Creates a QuickBooks bill for each approved settlement." checked={settings.postSettlements} disabled={!canManage} onChange={(postSettlements) => onSettings({ ...settings, postSettlements })} />
                <ToggleRow title="Use load number as invoice number" body="Needs “Custom transaction numbers” turned on in QuickBooks." checked={settings.useLoadNumberAsInvoice} disabled={!canManage} onChange={(useLoadNumberAsInvoice) => onSettings({ ...settings, useLoadNumberAsInvoice })} />
                <ToggleRow title="Attach POD to the QuickBooks invoice" body="Adds the POD and rate confirmation as attachments to the invoice." checked={settings.attachPod} disabled={!canManage} onChange={(attachPod) => onSettings({ ...settings, attachPod })} />
                <ToggleRow
                    title="Tag each truck as a QuickBooks Class"
                    body="Needs QuickBooks Online Plus or Advanced."
                    checked={settings.tagTruckClass}
                    disabled={!canManage || settings.classTracking === false}
                    unavailableNote={settings.classTracking === false ? 'Not included in your QuickBooks plan' : undefined}
                    onChange={(tagTruckClass) => onSettings({ ...settings, tagTruckClass })}
                />
                <ToggleRow title="Post factoring fees and advances" body="Records factoring advances, reserve releases, and fees for each invoice." checked={settings.postFactoring} disabled={!canManage} onChange={(postFactoring) => onSettings({ ...settings, postFactoring })} />
                <div className="mt-3 flex flex-wrap gap-6">
                    <label className="flex flex-col gap-1.5">
                        <span className="text-[12px] font-semibold text-[#888ea8]">Sync schedule</span>
                        <select
                            className="form-select min-w-[220px]"
                            value={settings.frequency}
                            disabled={!canManage}
                            onChange={(event) => onSettings({ ...settings, frequency: event.target.value === 'manual' ? 'manual' : 'hourly' })}
                        >
                            <option value="hourly">Automatic, once every hour</option>
                            <option value="manual">Manual</option>
                        </select>
                    </label>
                    <div>
                        <p className="text-[12px] font-semibold text-[#888ea8]">Last Synced</p>
                        <p className="mt-1.5 text-[13px] font-semibold text-[#0e1726] dark:text-white-light">{formatSyncedAt(connection?.lastSyncedAt ?? null)}</p>
                    </div>
                </div>
                <div className="mt-4 flex justify-end">
                    <button type="button" className="btn btn-primary" disabled={busy || !canManage || !connected} onClick={onSave}>
                        Save Configuration
                    </button>
                </div>
            </section>

            <section className="rounded-[14px] border border-[#e6eaf2] bg-white px-5 py-[18px] shadow-[0px_6px_16px_0px_rgba(13,26,51,0.05)] dark:border-[#253b5c] dark:bg-[#0e1726]">
                <h2 className="text-[16px] font-bold text-[#0e1726] dark:text-white-light">Account Mapping</h2>
                <p className="mt-1 text-[13px] text-[#515365] dark:text-white-dark">Choose which QuickBooks account each Tevu amount posts to.</p>
                {MAPPING_ROWS.map((row) => (
                    <div key={row.key} className="flex flex-col gap-2 border-b border-[#eef1f6] py-3 last:border-b-0 sm:flex-row sm:items-center dark:border-[#253b5c]">
                        <div className="min-w-0 flex-1">
                            <p className="text-[14px] font-bold text-[#0e1726] dark:text-white-light">{row.title}</p>
                            <p className="text-[12px] text-[#888ea8]">{row.body}</p>
                        </div>
                        <select
                            className="form-select min-w-[220px] sm:w-[320px]"
                            value={settings.mappings[row.key] ?? ''}
                            disabled={!canManage}
                            onChange={(event) =>
                                onSettings({
                                    ...settings,
                                    mappings: { ...settings.mappings, [row.key]: event.target.value || null },
                                })
                            }
                        >
                            <option value="">Select an account</option>
                            {uniqueQuickBooksAccounts(accounts).map((account) => (
                                <option key={account.qboId} value={account.qboId}>
                                    {accountOptionLabel(account)}
                                </option>
                            ))}
                        </select>
                    </div>
                ))}
                <p className="mt-3 flex items-start gap-2 text-[11px] text-[#888ea8]">
                    <span className="mt-[1px] flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[#e6eaf2] text-[10px] font-bold text-[#888ea8]">!</span>
                    Accounts come from your QuickBooks chart of accounts. Tevu uses suggested defaults until you save a mapping.
                </p>
            </section>

            <section className="rounded-[14px] border border-[#e6eaf2] bg-white px-5 py-[18px] shadow-[0px_6px_16px_0px_rgba(13,26,51,0.05)] dark:border-[#253b5c] dark:bg-[#0e1726]" data-quickbooks-needs-review>
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                        <h2 className="text-[16px] font-bold text-[#0e1726] dark:text-white-light">Needs Review</h2>
                        <p className="mt-1 text-[13px] text-[#515365] dark:text-white-dark">These items could not be sent to QuickBooks. Fix the problem, then click Retry.</p>
                    </div>
                    {reviews.length > 0 ? (
                        <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-[#fff7e8] px-[10px] py-1 text-[11px] font-bold text-[#e2a03f]">
                            <span className="h-1.5 w-1.5 rounded-full bg-[#e2a03f]" />
                            {reviews.length} need attention
                        </span>
                    ) : null}
                </div>
                {reviews.length === 0 ? <p className="mt-3 text-[13px] text-[#888ea8]">Nothing needs review.</p> : null}
                <ul className="mt-3 divide-y divide-[#eef1f6] dark:divide-[#253b5c]">
                    {reviews.map((row) => (
                        <li key={row.id} className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center">
                            <div className="min-w-0 flex-1">
                                <p className="text-[14px] font-bold text-[#0e1726] dark:text-white-light">
                                    {row.label}
                                    <span className="ml-2 rounded-full bg-[#fff1f1] px-2 py-[2px] text-[10px] font-bold text-[#e7515a]">Needs attention</span>
                                </p>
                                <p className="mt-1 text-[12px] text-[#515365] dark:text-white-dark">{row.message}</p>
                                {row.hint ? <p className="text-[12px] text-[#888ea8]">{row.hint}</p> : null}
                            </div>
                            <p className="text-[11px] text-[#888ea8]">{formatHistoryAt(row.createdAt)}</p>
                            <div className="flex gap-2">
                                <button type="button" className="rounded-[8px] border border-[#d5dce8] px-3 py-2 text-[12px] font-bold text-[#001c56]" disabled={busy || !canManage} onClick={() => void onReview(row.id, 'retry')}>
                                    Retry
                                </button>
                                <button type="button" className="rounded-[8px] border border-[#d5dce8] px-3 py-2 text-[12px] font-bold text-[#001c56]" disabled={busy || !canManage} onClick={() => void onReview(row.id, 'mark_synced')}>
                                    Mark as synced
                                </button>
                            </div>
                        </li>
                    ))}
                </ul>
            </section>

            <section className="rounded-[14px] border border-[#e6eaf2] bg-white px-5 py-[18px] shadow-[0px_6px_16px_0px_rgba(13,26,51,0.05)] dark:border-[#253b5c] dark:bg-[#0e1726]" data-quickbooks-history>
                <h2 className="text-[16px] font-bold text-[#0e1726] dark:text-white-light">Sync History</h2>
                <p className="mt-1 text-[13px] text-[#515365] dark:text-white-dark">Recent activity between Tevu and QuickBooks.</p>
                <div className="mt-3 overflow-x-auto">
                    <table className="min-w-full text-left text-[13px]">
                        <thead>
                            <tr className="text-[12px] font-semibold text-[#888ea8]">
                                <th className="py-2 pr-4">Date</th>
                                <th className="py-2 pr-4">Item</th>
                                <th className="py-2 pr-4">Direction</th>
                                <th className="py-2 pr-4">Result</th>
                                <th className="py-2 text-right">Amount</th>
                            </tr>
                        </thead>
                        <tbody>
                            {history.map((row) => (
                                <tr key={row.id} className="border-t border-[#eef1f6] dark:border-[#253b5c]">
                                    <td className="py-3 pr-4 text-[#515365]">{formatHistoryAt(row.occurredAt)}</td>
                                    <td className="py-3 pr-4 font-semibold text-[#0e1726] dark:text-white-light">{row.itemLabel}</td>
                                    <td className="py-3 pr-4 text-[#515365]">{row.direction === 'from_quickbooks' ? 'Received from QuickBooks' : 'Sent to QuickBooks'}</td>
                                    <td className="py-3 pr-4">
                                        <HistoryPill result={row.result} />
                                    </td>
                                    <td className="py-3 text-right font-semibold text-[#0e1726] dark:text-white-light">{formatAmount(row.amountCents)}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                    {history.length === 0 ? <p className="py-3 text-[13px] text-[#888ea8]">No sync history yet.</p> : null}
                </div>
            </section>
        </div>
    );
}

function HistoryPill({ result }: { result: string }) {
    const label =
        result === 'paid' ? 'Paid' : result === 'partially_paid' ? 'Partially paid' : result === 'overdue' ? 'Overdue' : result === 'needs_attention' ? 'Needs attention' : result === 'waiting_for_data' ? 'Waiting for data' : 'Synced';
    const tone =
        result === 'needs_attention'
            ? 'bg-[#fff1f1] text-[#e7515a]'
            : result === 'waiting_for_data'
              ? 'bg-[#eef1f6] text-[#6b7289]'
              : result === 'overdue'
                ? 'bg-[#fff1f1] text-[#e7515a]'
                : 'bg-[#e3f8ee] text-[#0e9f6e]';
    return <span className={`rounded-full px-[10px] py-1 text-[11px] font-bold ${tone}`}>{label}</span>;
}

function ToggleRow({
    title,
    body,
    checked,
    disabled,
    unavailableNote,
    onChange,
}: {
    title: string;
    body: string;
    checked: boolean;
    disabled?: boolean;
    unavailableNote?: string;
    onChange: (next: boolean) => void;
}) {
    return (
        <div className="flex items-center gap-3 border-b border-[#eef1f6] py-[10px] last:border-b-0 dark:border-[#253b5c]">
            <div className="min-w-0 flex-1">
                <p className="text-[14px] font-bold text-[#0e1726] dark:text-white-light">{title}</p>
                <p className="text-[12px] text-[#888ea8]">{body}</p>
                {unavailableNote ? <p className="mt-1 text-[11px] font-semibold text-[#888ea8]">{unavailableNote}</p> : null}
            </div>
            <button
                type="button"
                role="switch"
                aria-checked={checked}
                disabled={disabled}
                className={`relative h-[22px] w-10 rounded-full ${checked ? 'bg-[#2889fe]' : 'bg-[#d0d5dd]'} disabled:opacity-60`}
                onClick={() => onChange(!checked)}
            >
                <span className={`absolute top-[2px] h-[18px] w-[18px] rounded-full bg-white ${checked ? 'left-[20px]' : 'left-[2px]'}`} />
            </button>
        </div>
    );
}
