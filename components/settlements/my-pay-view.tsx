'use client';

import { SettlementPdfDownloadLink } from '@/components/settlements/settlement-pdf-download-link';
import { SettlementStatusPill } from '@/components/settlements/status-pill';
import { formatCents } from '@/lib/ratecon-parser';
import type { SettlementRecord } from '@/lib/settlements/types';
import Link from 'next/link';

export function MyPayView({ settlements, driverName }: { settlements: SettlementRecord[]; driverName: string }) {
    const pending = settlements.filter((row) => row.status !== 'paid').reduce((sum, row) => sum + row.netPayCents, 0);
    const latest = settlements[0] ?? null;

    return (
        <div className="settlements-my-pay">
            <h1 className="tevu-page-title">My Pay</h1>
            <p className="mt-2 text-sm text-white-dark">{driverName}</p>
            <div className="panel settlements-my-pay-card">
                <p className="text-xs font-semibold uppercase tracking-wide text-white-dark">Estimated pending pay</p>
                <p className="mt-2 text-3xl font-extrabold tabular-nums text-black dark:text-white-light">{formatCents(pending)}</p>
                {latest ? (
                    <p className="mt-2 text-sm text-white-dark">
                        Latest statement {latest.statementNumber} · {latest.periodStart} → {latest.periodEnd}
                    </p>
                ) : (
                    <p className="mt-2 text-sm text-white-dark">No statements yet. Your office will post pay here after a settlement is run.</p>
                )}
            </div>
            <div className="settlements-my-pay-list">
                {settlements.map((row) => (
                    <div key={row.id} className="panel settlements-my-pay-row flex items-center justify-between gap-3">
                        <Link href={`/settlements/${row.id}`} className="min-w-0 flex-1">
                            <p className="font-semibold text-black dark:text-white-light">{row.statementNumber}</p>
                            <p className="text-sm text-white-dark">
                                {row.periodStart} → {row.periodEnd}
                            </p>
                        </Link>
                        <div className="flex shrink-0 flex-col items-end gap-2">
                            <p className="font-bold tabular-nums">{formatCents(row.netPayCents)}</p>
                            <SettlementStatusPill status={row.status} />
                            <SettlementPdfDownloadLink settlementId={row.id} className="text-sm text-primary hover:underline" />
                        </div>
                    </div>
                ))}
            </div>
        </div>
    );
}
