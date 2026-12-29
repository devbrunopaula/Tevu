'use client';

import { useMemo, useState } from 'react';
import { buildQuickBooksFeedRows, type QuickBooksFeedRow } from '@/lib/integrations/quickbooks/permissions';
import type { MotiveFeedStatus } from '@/lib/integrations/sync-settings';

function StatusPill({ row }: { row: QuickBooksFeedRow }) {
    const base = 'inline-flex items-center gap-1.5 rounded-full px-[10px] py-1 text-[11px] font-bold whitespace-nowrap';
    switch (row.displayStatus) {
        case 'syncing':
            return (
                <span className={`${base} bg-[#e3f8ee] text-[#0e9f6e]`}>
                    <span className="h-1.5 w-1.5 rounded-full bg-[#0e9f6e]" />
                    {row.statusLabel}
                </span>
            );
        case 'synced':
            return (
                <span className={`${base} bg-[#e3f8ee] text-[#0e9f6e]`}>
                    <span className="h-1.5 w-1.5 rounded-full bg-[#0e9f6e]" />
                    {row.statusLabel}
                </span>
            );
        case 'waiting_for_data':
            return (
                <span className={`${base} bg-[#eef1f6] text-[#6b7289]`}>
                    <span className="h-1.5 w-1.5 rounded-full bg-[#6b7289]" />
                    {row.statusLabel}
                </span>
            );
        case 'not_in_plan':
            return (
                <span className={`${base} bg-[#fff7e8] text-[#e2a03f]`}>
                    <span className="h-1.5 w-1.5 rounded-full bg-[#e2a03f]" />
                    {row.statusLabel}
                </span>
            );
        default:
            return (
                <span className={`${base} bg-[#fff1f1] text-[#e7515a]`}>
                    <span className="h-1.5 w-1.5 rounded-full bg-[#e7515a]" />
                    {row.statusLabel}
                </span>
            );
    }
}

function RowIcon({ id }: { id: QuickBooksFeedRow['id'] }) {
    const paths: Record<QuickBooksFeedRow['id'], string> = {
        customers_invoices: 'M4 12h12M6 12V8a2 2 0 012-2h2l2 2h2a2 2 0 012 2v4M7 16h.01M15 16h.01',
        payments: 'M10 18s5-4.5 5-9a5 5 0 10-10 0c0 4.5 5 9 5 9z M10 11a2 2 0 100-4 2 2 0 000 4z',
        fuel_expenses: 'M3 12h14M5 12V7h10v5M7 16v2M13 16v2',
        settlements: 'M6 18V8l4-3v13M14 18V6h3v12',
        accounts: 'M10 6v6l4 2M10 18a8 8 0 100-16 8 8 0 000 16z',
        documents: 'M7 11l2 2 6-6M6 4h8l2 2v12l-2 2H6l-2-2V6l2-2z',
        classes: 'M4 6h12M4 10h12M4 14h8',
    };
    return (
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-[#eaf3ff] text-[#2889fe]">
            <svg className="h-5 w-5" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                <path d={paths[id]} />
            </svg>
        </span>
    );
}

export function QuickBooksFeedCard({
    connectionStatus,
    feedStatus,
    logsByFeed,
    lastCheckedAt,
    scopes,
    syncRunning = false,
}: {
    connectionStatus: string;
    feedStatus: MotiveFeedStatus;
    logsByFeed: Record<string, { status: string; recordsUpserted: number; finishedAt: string | null } | undefined>;
    lastCheckedAt: string | null;
    scopes: string[];
    syncRunning?: boolean;
}) {
    const [technicalOpen, setTechnicalOpen] = useState(false);
    const rows = useMemo(
        () => buildQuickBooksFeedRows({ connectionStatus, feedStatus, logsByFeed, lastSyncedAt: lastCheckedAt, syncRunning }),
        [connectionStatus, feedStatus, logsByFeed, lastCheckedAt, syncRunning],
    );
    const checkedLabel = lastCheckedAt
        ? new Date(lastCheckedAt).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
        : null;

    return (
        <section
            className="rounded-[14px] border border-[#e6eaf2] bg-white px-5 py-[18px] shadow-[0px_6px_16px_0px_rgba(13,26,51,0.05)] dark:border-[#253b5c] dark:bg-[#0e1726]"
            data-quickbooks-feeds
        >
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div>
                    <h2 className="text-[16px] font-bold text-[#0e1726] dark:text-white-light">What Tevu sends to / receives from QuickBooks</h2>
                    <p className="mt-1 text-[13px] text-[#515365] dark:text-white-dark">Tevu sends invoices, expenses, and settlements, and reads payment status back.</p>
                </div>
                <span className="inline-flex w-fit rounded-full bg-[#eef1f6] px-[10px] py-1 text-[11px] font-bold text-[#6b7289]">Two-way sync</span>
            </div>

            <ul className="mt-4 flex flex-col gap-0 divide-y divide-[#eef1f6] dark:divide-[#253b5c]">
                {rows.map((row) => (
                    <li key={row.id} className="flex flex-col gap-3 py-4 first:pt-2 lg:flex-row lg:items-center">
                        <div className="flex min-w-0 flex-1 gap-3">
                            <RowIcon id={row.id} />
                            <div className="min-w-0">
                                <p className="text-[14px] font-bold text-[#0e1726] dark:text-white-light">{row.title}</p>
                                <p className="mt-0.5 text-[12px] text-[#888ea8]">{row.description}</p>
                            </div>
                        </div>
                        <div className="flex shrink-0 flex-col gap-1 lg:w-[220px] lg:items-start">
                            <StatusPill row={row} />
                        </div>
                        <p className="shrink-0 text-[11px] font-semibold text-[#888ea8] lg:w-[180px] lg:text-right">{row.lastSyncedLabel}</p>
                    </li>
                ))}
            </ul>

            <p className="mt-3 flex items-start gap-2 text-[11px] text-[#888ea8]">
                <span className="mt-[1px] flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[#e6eaf2] text-[10px] font-bold text-[#888ea8]">!</span>
                <span>
                    Items marked &apos;Waiting for data&apos; will appear automatically when QuickBooks has new information.
                    {checkedLabel ? ` Last checked ${checkedLabel}.` : null}
                </span>
            </p>

            <button
                type="button"
                className="mt-4 flex w-full items-center justify-between rounded-[8px] border border-[#e6eaf2] px-3 py-2 text-left text-[13px] font-semibold text-[#001c56] dark:border-[#253b5c] dark:text-white-light"
                aria-expanded={technicalOpen}
                onClick={() => setTechnicalOpen((open) => !open)}
            >
                Technical details
                <span className="text-[#888ea8]">{technicalOpen ? '▲' : '▼'}</span>
            </button>
            {technicalOpen ? (
                <div className="mt-2 flex flex-col gap-2 rounded-[8px] bg-[#f7f9fc] p-3 dark:bg-[#1b2e4b]">
                    {rows.map((row) => (
                        <p key={row.id} className="text-[12px] text-[#515365] dark:text-white-dark">
                            <span className="font-bold text-[#001c56] dark:text-white-light">{row.title}</span>
                            {' · '}
                            {scopes[0] ?? 'com.intuit.quickbooks.accounting'}
                        </p>
                    ))}
                </div>
            ) : null}
        </section>
    );
}
