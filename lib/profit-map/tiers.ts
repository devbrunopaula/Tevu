import { calculateCostProfileMetrics } from '@/lib/cost-profile/calculations';
import { COST_PROFILE_DEFAULTS } from '@/lib/cost-profile/defaults';
import type { CostProfileRecord } from '@/lib/cost-profile/types';
import type { ProfitMapTiers, ProfitMapTone } from '@/lib/profit-map/types';

/** Existing dashboard Profit Map bands, used when a company has not saved a cost profile. */
export const DEFAULT_PROFIT_MAP_TIERS: ProfitMapTiers = {
    strongMinPerMile: 3.25,
    averageMinPerMile: 2.5,
    averageMaxPerMile: 3.24,
    weakMaxPerMile: 2.49,
    breakEvenPerMile: 2.5,
    source: 'defaults',
};

export function tiersFromCostProfile(profile: CostProfileRecord | null, saved: boolean): ProfitMapTiers {
    if (!saved || !profile) {
        return { ...DEFAULT_PROFIT_MAP_TIERS };
    }
    const metrics = calculateCostProfileMetrics(profile);
    return {
        strongMinPerMile: metrics.strongMinPerMile,
        averageMinPerMile: metrics.averageMinPerMile,
        averageMaxPerMile: metrics.averageMaxPerMile,
        weakMaxPerMile: metrics.weakMaxPerMile,
        breakEvenPerMile: metrics.breakEvenPerMile,
        source: 'cost_profile',
    };
}

export function defaultCostProfile(): CostProfileRecord {
    return { ...COST_PROFILE_DEFAULTS };
}

export function toneForRpm(avgRpm: number | null, loadCount: number, tiers: ProfitMapTiers): ProfitMapTone {
    if (loadCount <= 0 || avgRpm == null || !Number.isFinite(avgRpm)) {
        return 'empty';
    }
    if (avgRpm >= tiers.strongMinPerMile) {
        return 'strong';
    }
    if (avgRpm >= tiers.averageMinPerMile) {
        return 'average';
    }
    return 'weak';
}

export function toneFill(tone: ProfitMapTone, dark: boolean): string {
    if (tone === 'strong') return '#00AB55';
    if (tone === 'average') return '#E2A03F';
    if (tone === 'weak') return '#E7515A';
    return dark ? '#253554' : '#E0E6ED';
}

export function marketStatusLabel(tone: ProfitMapTone): string {
    if (tone === 'strong') return 'Hot Market · Strong Profit';
    if (tone === 'average') return 'Average Margin';
    if (tone === 'weak') return 'Needs Attention';
    return 'No Loads';
}

export function formatTierLegend(tiers: ProfitMapTiers): { strong: string; average: string; weak: string } {
    const strong = `Strong ($${tiers.strongMinPerMile.toFixed(2)}+/mi)`;
    const average = `Average ($${tiers.averageMinPerMile.toFixed(2)}–$${tiers.averageMaxPerMile.toFixed(2)})`;
    const weak = `Weak (<$${tiers.averageMinPerMile.toFixed(2)})`;
    return { strong, average, weak };
}
