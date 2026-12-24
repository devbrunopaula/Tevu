'use client';

import type { FleetPendingSettlementSummary } from '@/lib/fleet-overview/pending-settlement';
import { formatCents } from '@/lib/ratecon-parser';
import Link from 'next/link';

function formatTileAmount(cents: number): string {
    if (cents >= 100_000) {
        return formatCents(cents).replace(/\.00$/, '');
    }
    return formatCents(cents);
}

export default function FleetPendingSettlement({ summary }: { summary: FleetPendingSettlementSummary }) {
    const totalLoads = summary.deliveredCount + summary.inRouteCount;
    const readinessPct = Math.round(summary.deliveredShare * 100);

    return (
        <div className="fleet-pending-settlement panel border border-[#e0e6ed] !p-5 shadow-[0_2px_6px_rgba(0,0,0,0.04)] dark:border-[#1b2e4b]">
            <div className="mb-3 flex items-center justify-between gap-2">
                <h6 className="text-[15px] font-bold text-black dark:text-white-light">Pending Settlement</h6>
                <Link href="/loads/billing" className="fleet-card-view-all">
                    View All
                </Link>
            </div>
            <div className="fleet-pending-settlement-figure tabular-nums text-[26px] font-extrabold leading-none text-black dark:text-white-light">
                {formatCents(summary.totalCents)}
            </div>
            <p className="mt-1.5 text-xs font-semibold text-[#888ea8]">
                {summary.deliveredCount} delivered unsettled
                {totalLoads > 0 ? ` · Est. settlement ${summary.nextSettlementFridayLabel}` : ` · No open loads · Next ${summary.nextSettlementFridayLabel}`}
            </p>
            <div className="mt-4 grid grid-cols-2 gap-2.5">
                <div className="fleet-pending-tile">
                    <p className="fleet-pending-tile-label">Delivered (Unsettled)</p>
                    <p className="fleet-pending-tile-value">
                        {summary.deliveredCount} loads · {formatTileAmount(summary.deliveredCents)}
                    </p>
                </div>
                <div className="fleet-pending-tile">
                    <p className="fleet-pending-tile-label">In Route</p>
                    <p className="fleet-pending-tile-value">
                        {summary.inRouteCount} loads · {formatTileAmount(summary.inRouteCents)}
                    </p>
                </div>
            </div>
            <div className="mt-4">
                <div className="mb-1 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wide text-[#888ea8]">
                    <span>Settlement readiness</span>
                    <span className="tabular-nums">{readinessPct}% delivered</span>
                </div>
                <svg className="fleet-pending-progress" viewBox="0 0 100 4" preserveAspectRatio="none" role="presentation" aria-hidden>
                    <rect className="fleet-pending-progress-track" width="100" height="4" rx="2" />
                    <rect className="fleet-pending-progress-fill" width={readinessPct} height="4" rx="2" />
                </svg>
            </div>
        </div>
    );
}