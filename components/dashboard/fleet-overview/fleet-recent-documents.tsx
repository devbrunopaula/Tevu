'use client';

import IconTxtFile from '@/components/icon/icon-txt-file';
import Link from 'next/link';
import { formatCents } from '@/lib/ratecon-parser';
import type { FleetDocumentRow } from '@/lib/fleet-overview/metrics';

export default function FleetRecentDocuments({ items }: { items: FleetDocumentRow[] }) {
    if (items.length === 0) {
        return <p className="text-xs text-white-dark">No rate confirmations or proof-of-delivery files yet.</p>;
    }

    return (
        <ul>
            {items.map((item, index) => {
                const body = (
                    <div className="flex items-center gap-3">
                        <div className="grid h-10 w-10 shrink-0 place-content-center rounded-lg bg-primary-light text-primary dark:bg-primary-dark-light dark:text-[#7c93ff]">
                            <IconTxtFile className="h-5 w-5" />
                        </div>
                        <div className="min-w-0 flex-1">
                            <p className="truncate text-[13px] font-bold text-black dark:text-white-light">{item.fileName}</p>
                            <p className="truncate text-xs text-[#888ea8]">{item.subtitle}</p>
                        </div>
                        <div className="shrink-0 text-[13px] font-bold tabular-nums text-primary">{formatCents(item.amountCents)}</div>
                    </div>
                );
                return (
                    <li key={item.id} className={index < items.length - 1 ? 'border-b border-[#f1f2f3] pb-3 dark:border-[#1b2e4b]' : ''}>
                        <div className={index > 0 ? 'pt-3' : ''}>
                            {item.href ? (
                                <Link href={item.href} className="block rounded-md transition hover:bg-white-light/40 dark:hover:bg-dark/40">
                                    {body}
                                </Link>
                            ) : (
                                body
                            )}
                        </div>
                    </li>
                );
            })}
        </ul>
    );
}
