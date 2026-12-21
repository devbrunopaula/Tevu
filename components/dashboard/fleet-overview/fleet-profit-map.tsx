'use client';

import { US_MAP_VIEWBOX, US_STATE_PATHS } from '@/lib/fleet-overview/us-state-paths';
import type { FleetStateProfit } from '@/lib/fleet-overview/metrics';
import { rpmTone } from '@/lib/loads/dispatch';
import { formatCents } from '@/lib/ratecon-parser';
import { useRouter } from 'next/navigation';

export function stateProfitFill(row: FleetStateProfit | undefined): string | null {
    if (!row || row.loadCount <= 0) {
        return null;
    }
    if (row.netProfitCents < 0) {
        return '#E7515A';
    }
    if (rpmTone(row.avgRpm) === 'short' || row.netProfitCents === 0) {
        return '#E2A03F';
    }
    return '#00AB55';
}

function profitLabel(row: FleetStateProfit | undefined): string {
    if (!row || row.loadCount <= 0) {
        return 'No loads this month';
    }
    const amount = row.netProfitCents === 0 ? '$0.00' : formatCents(row.netProfitCents);
    return `${amount} net`;
}

export default function FleetProfitMap({ stateProfit, selectedState = null, className = '' }: { stateProfit: FleetStateProfit[]; selectedState?: string | null; className?: string }) {
    const router = useRouter();
    const byState = new Map(stateProfit.map((row) => [row.state, row]));

    function openState(code: string) {
        router.push(`/profit-map?state=${code}`);
    }

    return (
        <svg viewBox={US_MAP_VIEWBOX} className={`h-full w-full ${className}`} role="img" aria-label="Profit by state">
            {US_STATE_PATHS.map((shape) => {
                const row = byState.get(shape.code);
                const fill = stateProfitFill(row);
                const selected = selectedState === shape.code;
                return (
                    <path
                        key={shape.code}
                        d={shape.d}
                        fill={fill ?? undefined}
                        className={`cursor-pointer stroke-white transition hover:opacity-80 focus:outline-none dark:stroke-[#0e1726] ${fill ? '' : 'fill-[#E6EAF2] dark:fill-[#243044]'}`}
                        strokeWidth={selected ? 3 : 1.1}
                        tabIndex={0}
                        role="link"
                        aria-label={`${shape.name}. ${profitLabel(row)}`}
                        onClick={() => openState(shape.code)}
                        onKeyDown={(event) => {
                            if (event.key === 'Enter' || event.key === ' ') {
                                event.preventDefault();
                                openState(shape.code);
                            }
                        }}
                    >
                        <title>{`${shape.name} · ${profitLabel(row)}`}</title>
                    </path>
                );
            })}
        </svg>
    );
}
