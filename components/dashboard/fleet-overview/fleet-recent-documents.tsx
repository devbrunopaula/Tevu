'use client';

import IconTxtFile from '@/components/icon/icon-txt-file';
import Link from 'next/link';
import { formatCents } from '@/lib/ratecon-parser';
import type { FleetDocumentRow } from '@/lib/fleet-overview/metrics';

export default function FleetRecentDocuments({ items, compact = false }: { items: FleetDocumentRow[]; compact?: boolean }) {
    if (items.length === 0) {
        return <p className="text-xs text-white-dark">No rate confirmations or proof-of-delivery files yet.</p>;
    }

    return (
        <ul className={compact ? 'space-y-3' : 'space-y-4'}>
            {items.map((item) => {
                const amount = item.amountCents == null ? '' : formatCents(item.amountCents);
                const body = (
                    <div className="flex items-center gap-3">
                        <div className="grid h-10 w-10 shrink-0 place-content-center rounded-lg bg-[#EAF0FF] text-primary">
                            <IconTxtFile className="h-5 w-5" />
                        </div>
                        <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-semibold text-black dark:text-white-light">{item.fileName}</p>
                            <p className="truncate text-xs text-[#888ea8]">{item.subtitle}</p>
                        </div>
                        {amount ? <div className="shrink-0 text-sm font-bold tabular-nums text-primary">{amount}</div> : null}
                    </div>
                );
                return (
                    <li key={item.id}>
                        {item.href ? (
                            <Link href={item.href} className="block rounded-md transition hover:bg-[#F7F8FC] dark:hover:bg-dark/40">
                                {body}
                            </Link>
                        ) : (
                            body
                        )}
                    </li>
                );
            })}
        </ul>
    );
}
