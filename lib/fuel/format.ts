import { formatCents } from '@/lib/ratecon-parser';
import { formatVsNationalBadge } from '@/lib/fuel/calculations';
import type { FuelSnapshotSlice } from '@/lib/fuel/types';

export function formatGallonsLabel(gallons: number): string {
    const rounded = Math.round(gallons);
    return `${rounded} gal`;
}

export function formatAvgPriceLabel(avg: number | null): string {
    if (avg == null || !Number.isFinite(avg)) {
        return '—';
    }
    return `$${avg.toFixed(2)}/gal`;
}

export function formatMpgLabel(mpg: number | null): string {
    if (mpg == null || !Number.isFinite(mpg)) {
        return '—';
    }
    return mpg.toFixed(1);
}

export function formatNationalPriceLabel(avg: number): string {
    return `$${avg.toFixed(2)}/gal`;
}

export function fuelCostShareHeadline(slice: FuelSnapshotSlice): string {
    const spend = formatCents(slice.fuelSpendCents);
    return `${slice.fuelCostSharePct}% of gross (${spend})`;
}

export function vsNationalBadgeForSlice(slice: FuelSnapshotSlice) {
    return formatVsNationalBadge(slice.avgPricePerGallon, slice.nationalAvgPerGallon, slice.gallons > 0);
}