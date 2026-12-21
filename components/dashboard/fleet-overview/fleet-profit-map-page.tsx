'use client';

import { formatCents } from '@/lib/ratecon-parser';
import type { FleetStateProfit } from '@/lib/fleet-overview/metrics';
import Link from 'next/link';
import FleetProfitMap from './fleet-profit-map';

function money(cents: number): string {
    return cents === 0 ? '$0.00' : formatCents(cents);
}

export default function FleetProfitMapPage({
    stateProfit,
    selectedState,
    error,
    hasCompany,
}: {
    stateProfit: FleetStateProfit[];
    selectedState: string | null;
    error: string | null;
    hasCompany: boolean;
}) {
    const selected = stateProfit.find((row) => row.state === selectedState) ?? null;
    const ranked = [...stateProfit].sort((left, right) => right.netProfitCents - left.netProfitCents);

    return (
        <div className="pt-5">
            <div className="panel !rounded-2xl">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                    <div>
                        <h5 className="text-lg font-semibold text-black dark:text-white-light">Profit Map</h5>
                        <p className="mt-1 text-sm text-[#888ea8]">{selectedState ? `Showing ${selectedState}` : 'Profit by state for this month'}</p>
                    </div>
                    <Link href="/" className="inline-flex items-center rounded-md border border-[#D5DEFB] bg-white px-3 py-1 text-xs font-semibold text-primary hover:bg-primary hover:text-white dark:bg-transparent">
                        Back to dashboard
                    </Link>
                </div>

                {!hasCompany ? <p className="text-sm text-white-dark">Your profit map uses live load data for an active company membership.</p> : null}
                {error ? <p className="text-sm text-danger">{error}</p> : null}

                {selected ? (
                    <div className="mb-4 rounded-xl bg-[#F4F5FF] px-4 py-3 dark:bg-[#1B2338]">
                        <div className="text-2xl font-bold tabular-nums text-black dark:text-white-light">{money(selected.netProfitCents)}</div>
                        <p className="mt-1 text-sm font-semibold text-[#888ea8]">
                            {selected.state} net profit · {selected.loadCount} {selected.loadCount === 1 ? 'load' : 'loads'}
                        </p>
                    </div>
                ) : selectedState ? (
                    <div className="mb-4 rounded-xl bg-[#F4F5FF] px-4 py-3 text-sm font-semibold text-[#888ea8] dark:bg-[#1B2338]">No loads in {selectedState} this month.</div>
                ) : null}

                <div className="h-[420px]">
                    <FleetProfitMap stateProfit={stateProfit} selectedState={selectedState} />
                </div>

                <div className="mt-4 flex flex-wrap gap-4 text-xs font-semibold text-[#506690]">
                    <span className="inline-flex items-center gap-1.5">
                        <span className="h-2.5 w-2.5 rounded-sm bg-[#00AB55]" /> Profit
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                        <span className="h-2.5 w-2.5 rounded-sm bg-[#E2A03F]" /> Thin rate
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                        <span className="h-2.5 w-2.5 rounded-sm bg-[#E7515A]" /> Loss
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                        <span className="h-2.5 w-2.5 rounded-sm bg-[#E6EAF2]" /> No loads
                    </span>
                </div>

                {ranked.length > 0 ? (
                    <ul className="mt-5 divide-y divide-[#EEF1F6] dark:divide-[#1b2e4b]">
                        {ranked.map((row) => (
                            <li key={row.state} className="flex items-center justify-between py-2 text-sm">
                                <Link href={`/profit-map?state=${row.state}`} className="font-semibold text-primary">
                                    {row.state}
                                </Link>
                                <span className="font-semibold tabular-nums text-black dark:text-white-light">{money(row.netProfitCents)}</span>
                            </li>
                        ))}
                    </ul>
                ) : hasCompany && !error ? (
                    <p className="mt-5 text-sm text-white-dark">No load profit by state this month.</p>
                ) : null}
            </div>
        </div>
    );
}
