import { nationalComparisonSuffix } from '@/lib/fuel/national-aggregate';
import type { FuelPurchaseRecord, FuelSnapshotPeriod } from '@/lib/fuel/types';

export function sumDieselGallons(purchases: readonly FuelPurchaseRecord[]): number {
    let total = 0;
    for (const row of purchases) {
        if (row.fuelType === 'diesel') {
            total += row.gallons;
        }
    }
    return Math.round(total * 10) / 10;
}

export function sumDieselSpendCents(purchases: readonly FuelPurchaseRecord[]): number {
    let total = 0;
    for (const row of purchases) {
        if (row.fuelType === 'diesel') {
            total += row.totalCents;
        }
    }
    return total;
}

export function sumDefSpendCents(purchases: readonly FuelPurchaseRecord[]): number {
    let total = 0;
    for (const row of purchases) {
        if (row.fuelType === 'def') {
            total += row.totalCents;
        }
    }
    return total;
}

export function sumDefGallons(purchases: readonly FuelPurchaseRecord[]): number {
    let total = 0;
    for (const row of purchases) {
        if (row.fuelType === 'def') {
            total += row.gallons;
        }
    }
    return Math.round(total * 10) / 10;
}

/** Diesel + DEF spend for dashboard fuel-cost KPIs (excludes gasoline). */
export function sumDieselAndDefSpendCents(purchases: readonly FuelPurchaseRecord[]): number {
    let total = 0;
    for (const row of purchases) {
        if (row.fuelType === 'diesel' || row.fuelType === 'def') {
            total += row.totalCents;
        }
    }
    return total;
}

export function sumFuelSpendCents(purchases: readonly FuelPurchaseRecord[]): number {
    let total = 0;
    for (const row of purchases) {
        total += row.totalCents;
    }
    return total;
}

/** Weighted average $/gal from diesel purchases. */
export function weightedAvgPricePerGallon(purchases: readonly FuelPurchaseRecord[]): number | null {
    const diesel = purchases.filter((row) => row.fuelType === 'diesel');
    const gallons = sumDieselGallons(diesel);
    if (gallons <= 0) {
        return null;
    }
    const spendCents = sumDieselSpendCents(diesel);
    return Math.round((spendCents / 100 / gallons) * 100) / 100;
}

export function companyMpg(milesDriven: number, dieselGallons: number): number | null {
    if (!Number.isFinite(milesDriven) || !Number.isFinite(dieselGallons) || milesDriven <= 0 || dieselGallons <= 0) {
        return null;
    }
    return Math.round((milesDriven / dieselGallons) * 10) / 10;
}

export function fuelCostSharePercent(fuelSpendCents: number, grossRevenueCents: number): number {
    if (!Number.isFinite(grossRevenueCents) || grossRevenueCents <= 0) {
        return 0;
    }
    const pct = (fuelSpendCents / grossRevenueCents) * 100;
    if (!Number.isFinite(pct) || pct <= 0) {
        return 0;
    }
    return Math.round(pct * 10) / 10;
}

export type VsNationalBadge = {
    tone: 'below' | 'above' | 'neutral';
    label: string;
};

/** Cents below/above the U.S. weekly diesel average for the company weighted price. */
export function formatVsNationalBadge(companyAvgPerGallon: number | null, nationalAvgPerGallon: number, hasDieselPurchases: boolean): VsNationalBadge {
    if (!hasDieselPurchases || companyAvgPerGallon == null || !Number.isFinite(nationalAvgPerGallon)) {
        return { tone: 'neutral', label: 'At national avg' };
    }
    const deltaCents = Math.round((nationalAvgPerGallon - companyAvgPerGallon) * 100);
    if (deltaCents === 0) {
        return { tone: 'neutral', label: 'At national avg' };
    }
    if (deltaCents > 0) {
        return { tone: 'below', label: `-${deltaCents}¢ below avg` };
    }
    return { tone: 'above', label: `+${Math.abs(deltaCents)}¢ above avg` };
}

export function formatNationalPeriodChangeLabel(
    cents: number,
    period: FuelSnapshotPeriod,
): { label: string; tone: 'success' | 'danger' | 'muted' } {
    const suffix = nationalComparisonSuffix(period);
    if (cents === 0) {
        return { label: `Flat vs ${suffix}`, tone: 'muted' };
    }
    if (cents < 0) {
        return { label: `${cents}¢ vs ${suffix}`, tone: 'success' };
    }
    return { label: `+${cents}¢ vs ${suffix}`, tone: 'danger' };
}

/** @deprecated use nationalPeriodDeltaCents from national-aggregate */
export function nationalWeekOverWeekCents(weeklyNational: readonly number[]): number {
    if (weeklyNational.length < 2) {
        return 0;
    }
    const latest = weeklyNational[weeklyNational.length - 1];
    const prior = weeklyNational[weeklyNational.length - 2];
    if (!Number.isFinite(latest) || !Number.isFinite(prior)) {
        return 0;
    }
    return Math.round((latest - prior) * 100);
}

/** @deprecated use formatNationalPeriodChangeLabel */
export function formatNationalWeekChangeLabel(cents: number): { label: string; tone: 'success' | 'danger' | 'muted' } {
    return formatNationalPeriodChangeLabel(cents, 'week');
}