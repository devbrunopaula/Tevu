import type { DispatchLoad } from '@/lib/loads/dispatch';
import { loadTotalGrossCents } from '@/lib/fleet-overview/metrics';

export type FleetPendingSettlementSummary = {
    totalCents: number;
    deliveredCount: number;
    deliveredCents: number;
    inRouteCount: number;
    inRouteCents: number;
    /** ISO date (local calendar) for the next Friday settlement estimate. */
    nextSettlementFridayIso: string;
    nextSettlementFridayLabel: string;
    /** Share of unsettled dollars tied to delivered loads (0–1). */
    deliveredShare: number;
};

const UNSETTLED_STATUSES = new Set<DispatchLoad['status']>(['delivered', 'in_route']);

export function unsettledLoadGrossCents(load: DispatchLoad): number {
    if (load.bcoGrossCents != null && Number.isFinite(load.bcoGrossCents)) {
        return Math.max(0, load.bcoGrossCents);
    }
    return Math.max(0, loadTotalGrossCents(load));
}

export function isUnsettledSettlementLoad(load: DispatchLoad): boolean {
    if (load.status === 'settled') {
        return false;
    }
    return UNSETTLED_STATUSES.has(load.status);
}

export function nextSettlementFriday(now: Date): Date {
    const cursor = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const day = cursor.getDay();
    const daysUntil = (5 - day + 7) % 7;
    if (daysUntil > 0) {
        cursor.setDate(cursor.getDate() + daysUntil);
    }
    return cursor;
}

function localIsoDate(date: Date): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

export function buildPendingSettlementSummary(loads: readonly DispatchLoad[], now: Date): FleetPendingSettlementSummary {
    const delivered = loads.filter((load) => load.status === 'delivered');
    const inRoute = loads.filter((load) => load.status === 'in_route');
    const deliveredCents = delivered.reduce((sum, load) => sum + unsettledLoadGrossCents(load), 0);
    const inRouteCents = inRoute.reduce((sum, load) => sum + unsettledLoadGrossCents(load), 0);
    const totalCents = deliveredCents + inRouteCents;
    const nextFriday = nextSettlementFriday(now);
    const deliveredShare = totalCents > 0 ? deliveredCents / totalCents : 0;

    return {
        totalCents,
        deliveredCount: delivered.length,
        deliveredCents,
        inRouteCount: inRoute.length,
        inRouteCents,
        nextSettlementFridayIso: localIsoDate(nextFriday),
        nextSettlementFridayLabel: nextFriday.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
        deliveredShare,
    };
}