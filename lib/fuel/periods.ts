import { DEFAULT_WEEK_DEFINITION, type WeekDefinition } from '@/lib/account/week-definition';
import type { FuelPurchaseRecord, FuelSnapshotPeriod } from '@/lib/fuel/types';
import { filterLoadsInInstantRange, loadAnchorInstant, periodInstantRange, priorKpiPeriodBounds, type DispatchLoad } from '@/lib/loads/dispatch';
import { DEFAULT_TENANT_TIMEZONE, fleetDashboardPeriodBounds, priorFleetDashboardPeriodBounds, type FleetDashboardPeriod } from '@/lib/time/tenant-timezone';

function startOfLast30Days(now: Date): Date {
    const start = new Date(now);
    start.setHours(0, 0, 0, 0);
    start.setDate(start.getDate() - 29);
    return start;
}

function priorLast30Days(now: Date): { start: Date; end: Date } {
    const end = new Date(now);
    end.setHours(0, 0, 0, 0);
    end.setMilliseconds(-1);
    const start = new Date(end);
    start.setDate(start.getDate() - 29);
    start.setHours(0, 0, 0, 0);
    const priorEnd = new Date(start);
    priorEnd.setMilliseconds(-1);
    const priorStart = new Date(priorEnd);
    priorStart.setDate(priorStart.getDate() - 29);
    priorStart.setHours(0, 0, 0, 0);
    return { start: priorStart, end: priorEnd };
}

function priorYtdInstantRange(now: Date): { start: Date; end: Date } {
    const year = now.getFullYear() - 1;
    const start = new Date(year, 0, 1, 0, 0, 0, 0);
    const end = new Date(year, now.getMonth(), now.getDate(), 23, 59, 59, 999);
    return { start, end };
}

export function fuelPeriodBounds(
    period: FuelSnapshotPeriod,
    now: Date,
    weekDef: WeekDefinition = DEFAULT_WEEK_DEFINITION,
    timeZone: string = DEFAULT_TENANT_TIMEZONE,
): { start: Date; end: Date } {
    if (period === 'last_year' || period === 'last_12_months') {
        return fleetDashboardPeriodBounds(period as FleetDashboardPeriod, now, timeZone);
    }
    if (period === '30_days') {
        const end = new Date(now);
        end.setHours(23, 59, 59, 999);
        return { start: startOfLast30Days(now), end };
    }
    const dispatchPeriod = period === 'week' ? 'week' : period === 'month' ? 'month' : period === 'last_month' ? 'last_month' : 'ytd';
    if (dispatchPeriod === 'month' || dispatchPeriod === 'ytd') {
        return fleetDashboardPeriodBounds(dispatchPeriod, now, timeZone);
    }
    const bounds = periodInstantRange(dispatchPeriod, now, weekDef);
    if (!bounds) {
        const end = new Date(now);
        end.setHours(23, 59, 59, 999);
        return { start: startOfLast30Days(now), end };
    }
    return bounds;
}

/** Period immediately before the selected fuel window (for national avg deltas). */
export function fuelPeriodPriorBounds(
    period: FuelSnapshotPeriod,
    now: Date,
    weekDef: WeekDefinition = DEFAULT_WEEK_DEFINITION,
    timeZone: string = DEFAULT_TENANT_TIMEZONE,
): { start: Date; end: Date } {
    switch (period) {
        case 'week':
            return priorKpiPeriodBounds('week', now, weekDef);
        case 'month':
            return priorFleetDashboardPeriodBounds('month', now, timeZone);
        case 'last_month':
            return priorKpiPeriodBounds('last_month', now, weekDef);
        case '30_days':
            return priorLast30Days(now);
        case 'ytd':
            return priorFleetDashboardPeriodBounds('ytd', now, timeZone);
        case 'last_year':
            return priorFleetDashboardPeriodBounds('last_year', now, timeZone);
        case 'last_12_months':
            return priorFleetDashboardPeriodBounds('last_12_months', now, timeZone);
        default: {
            const exhaustive: never = period;
            return exhaustive;
        }
    }
}

export function filterPurchasesInBounds(purchases: readonly FuelPurchaseRecord[], bounds: { start: Date; end: Date }): FuelPurchaseRecord[] {
    return purchases.filter((row) => {
        const at = row.purchasedAt.getTime();
        return at >= bounds.start.getTime() && at <= bounds.end.getTime();
    });
}

export function sumLoadedMilesInBounds(loads: readonly DispatchLoad[], bounds: { start: Date; end: Date }): number {
    const inRange = filterLoadsInInstantRange(loads, bounds);
    let miles = 0;
    for (const load of inRange) {
        if (load.loadedMiles != null && load.loadedMiles > 0) {
            miles += load.loadedMiles;
        }
    }
    return Math.round(miles * 10) / 10;
}

export function weekBucketsEndingAt(endInclusive: Date, count: number): { start: Date; end: Date; key: string }[] {
    const buckets: { start: Date; end: Date; key: string }[] = [];
    const end = new Date(endInclusive);
    end.setHours(23, 59, 59, 999);
    for (let index = count - 1; index >= 0; index -= 1) {
        const bucketEnd = new Date(end);
        bucketEnd.setDate(bucketEnd.getDate() - index * 7);
        const bucketStart = new Date(bucketEnd);
        bucketStart.setDate(bucketStart.getDate() - 6);
        bucketStart.setHours(0, 0, 0, 0);
        buckets.push({ start: bucketStart, end: bucketEnd, key: bucketStart.toISOString().slice(0, 10) });
    }
    return buckets;
}

/** Weekly sparkline buckets clipped to a period window (at least two points when possible). */
export function sparklineBucketsForPeriod(period: FuelSnapshotPeriod, now: Date, weekDef: WeekDefinition, maxPoints = 8): { start: Date; end: Date; key: string }[] {
    const bounds = fuelPeriodBounds(period, now, weekDef);
    let buckets = weekBucketsEndingAt(bounds.end, maxPoints).filter((bucket) => bucket.end.getTime() >= bounds.start.getTime() && bucket.start.getTime() <= bounds.end.getTime());
    if (buckets.length >= 2) {
        return buckets;
    }
    buckets = weekBucketsEndingAt(bounds.end, Math.max(2, maxPoints));
    return buckets;
}

export function anchorInstantMs(load: DispatchLoad): number {
    return loadAnchorInstant(load)?.getTime() ?? 0;
}