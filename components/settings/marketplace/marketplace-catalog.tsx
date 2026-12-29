'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import {
    MARKETPLACE_CATEGORY_TABS,
    filterMarketplaceCards,
    type IntegrationDefinition,
    type MarketplaceTabId,
} from '@/lib/integrations/registry';

type ConnectionStatus = {
    provider: string;
    status: string;
};

export function MarketplaceCatalog({
    items,
    connections,
}: {
    items: IntegrationDefinition[];
    connections: ConnectionStatus[];
}) {
    const [query, setQuery] = useState('');
    const [tab, setTab] = useState<MarketplaceTabId>('all');
    const connectedSlugs = useMemo(
        () => new Set(connections.filter((row) => row.status === 'connected' || row.status === 'needs_reauth').map((row) => row.provider)),
        [connections],
    );
    const attentionSlugs = useMemo(
        () => new Set(connections.filter((row) => row.status === 'needs_reauth').map((row) => row.provider)),
        [connections],
    );
    const visible = filterMarketplaceCards({ items, query, tab, connectedSlugs });
    const showEldNote = items.some((item) => item.eldGated);

    return (
        <div className="-mt-5 pt-[10px] sm:-mt-6 xl:-mt-6" data-marketplace-catalog>
            <Link href="/settings" className="tevu-page-back !mb-[10px]">
                ← Back to Settings
            </Link>
            <h1 className="tevu-page-title mb-[10px] hidden md:block">Integrations Marketplace</h1>
            <h1 className="mb-[10px] text-[22px] font-bold leading-none text-[#0e1726] dark:text-white-light md:hidden">Marketplace</h1>

            <div className="mb-4 hidden items-center gap-3 md:flex">
                <label className="relative min-w-0 flex-1">
                    <span className="sr-only">Search integrations</span>
                    <input
                        className="form-input h-[42px] rounded-full pl-10"
                        placeholder="Search integrations"
                        value={query}
                        onChange={(event) => setQuery(event.target.value)}
                    />
                    <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-white-dark" aria-hidden>
                        ⌕
                    </span>
                </label>
                <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
                    {MARKETPLACE_CATEGORY_TABS.map((entry) => {
                        const active = tab === entry.id;
                        return (
                            <button
                                key={entry.id}
                                type="button"
                                className={`rounded-full border px-3 py-1.5 text-[13px] ${
                                    active
                                        ? 'border-[#2889fe] bg-[#2889fe] font-bold text-white'
                                        : 'border-[#e0e6ed] bg-white font-semibold text-[#515365] dark:border-[#253b5c] dark:bg-transparent'
                                }`}
                                onClick={() => setTab(entry.id)}
                            >
                                {entry.label}
                            </button>
                        );
                    })}
                </div>
            </div>

            <div className="mb-[14px] flex gap-2 overflow-x-auto pb-1 md:hidden">
                {MARKETPLACE_CATEGORY_TABS.filter((entry) => entry.id !== 'connected').map((entry) => {
                    const active = tab === entry.id;
                    return (
                        <button
                            key={entry.id}
                            type="button"
                            className={`shrink-0 rounded-full border px-3 py-[7px] text-[13px] ${
                                active
                                    ? 'border-[#2889fe] bg-[#2889fe] font-bold text-white'
                                    : 'border-[#e0e6ed] bg-white font-semibold text-[#515365] dark:border-[#253b5c] dark:bg-transparent'
                            }`}
                            onClick={() => setTab(entry.id)}
                        >
                            {entry.mobileLabel}
                        </button>
                    );
                })}
            </div>

            <div className="hidden gap-4 md:grid md:grid-cols-2 xl:grid-cols-3">
                {visible.map((item) => {
                    const connected = connectedSlugs.has(item.slug);
                    const clickable = item.availability === 'available';
                    const card = (
                        <article
                            className="flex h-full flex-col gap-[10px] rounded-[14px] border border-[#e6eaf2] bg-white p-[18px] shadow-[0px_6px_16px_0px_rgba(13,26,51,0.05)] dark:border-[#253b5c] dark:bg-[#0e1726]"
                            data-integration-card={item.slug}
                        >
                            <div className="flex items-center justify-between">
                                <span className={`flex h-12 w-12 items-center justify-center rounded-[12px] text-[22px] font-extrabold text-white ${item.badgeClass}`}>
                                    {item.letter}
                                </span>
                                <StatusPill connected={connected} attention={attentionSlugs.has(item.slug)} available={item.availability === 'available'} />
                            </div>
                            <h2 className="text-[16px] font-bold text-[#0e1726] dark:text-white-light">{item.name}</h2>
                            <span className="w-fit rounded-[6px] bg-[#f1f5fb] px-2 py-[3px] text-[11px] font-semibold text-[#4361ee] dark:bg-primary/10">
                                {item.categoryLabel}
                            </span>
                            <p className="text-[13px] text-[#515365] dark:text-white-dark">{item.description}</p>
                        </article>
                    );
                    return clickable ? (
                        <Link key={item.slug} href={`/settings/marketplace/${item.slug}`} className="block h-full">
                            {card}
                        </Link>
                    ) : (
                        <div key={item.slug} className="h-full cursor-default" aria-disabled="true">
                            {card}
                        </div>
                    );
                })}
            </div>

            <div className="flex flex-col gap-[10px] md:hidden">
                {visible.map((item) => {
                    const connected = connectedSlugs.has(item.slug);
                    const clickable = item.availability === 'available';
                    const card = (
                        <article
                            className="flex items-center gap-3 rounded-[14px] border border-[#e6eaf2] bg-white p-[14px] shadow-[0px_4px_12px_0px_rgba(13,26,51,0.04)] dark:border-[#253b5c] dark:bg-[#0e1726]"
                            data-integration-card={item.slug}
                        >
                            <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px] text-[20px] font-extrabold text-white ${item.badgeClass}`}>
                                {item.letter}
                            </span>
                            <div className="min-w-0 flex-1">
                                <div className="flex items-center justify-between gap-2">
                                    <h2 className="text-[15px] font-bold text-[#0e1726] dark:text-white-light">{item.name}</h2>
                                    <StatusPill connected={connected} attention={attentionSlugs.has(item.slug)} available={item.availability === 'available'} compact />
                                </div>
                                <p className="text-[11px] font-semibold text-[#4361ee]">{item.categoryLabel}</p>
                                <p className="text-[12px] text-[#515365] dark:text-white-dark">{item.description}</p>
                            </div>
                        </article>
                    );
                    return clickable ? (
                        <Link key={item.slug} href={`/settings/marketplace/${item.slug}`}>
                            {card}
                        </Link>
                    ) : (
                        <div key={item.slug} aria-disabled="true">
                            {card}
                        </div>
                    );
                })}
            </div>

            {showEldNote ? (
                <p className="mt-4 flex items-start gap-2 text-[11px] text-[#888ea8]">
                    <span className="mt-[1px] flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[#e6eaf2] text-[10px] font-bold text-[#888ea8]">!</span>
                    ELD & Telematics integrations are available exclusively for full independent owner-operators with own authority.
                </p>
            ) : null}
        </div>
    );
}

function StatusPill({ connected, attention, available, compact }: { connected: boolean; attention?: boolean; available: boolean; compact?: boolean }) {
    if (attention) {
        return (
            <span className={`rounded-full bg-[#fff1f1] font-bold text-[#e7515a] ${compact ? 'px-2 py-[3px] text-[10px]' : 'px-[10px] py-1 text-[11px]'}`}>
                Needs attention
            </span>
        );
    }
    if (connected) {
        return (
            <span className={`rounded-full bg-[#e3f8ee] font-bold text-[#0e9f6e] ${compact ? 'px-2 py-[3px] text-[10px]' : 'px-[10px] py-1 text-[11px]'}`}>
                Connected
            </span>
        );
    }
    if (available) {
        return (
            <span className={`rounded-full bg-[#2889fe] font-bold text-white ${compact ? 'px-2 py-[3px] text-[10px]' : 'px-[10px] py-1 text-[11px]'}`}>
                Available
            </span>
        );
    }
    return (
        <span className={`rounded-full bg-[#eef1f6] font-bold text-[#6b7289] ${compact ? 'px-2 py-[3px] text-[10px]' : 'px-[10px] py-1 text-[11px]'}`}>
            Coming Soon
        </span>
    );
}
