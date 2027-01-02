import type { FuelSnapshotPeriod, NationalDieselWeek } from '@/lib/fuel/types';

export function nationalWeeksInBounds(weeks: readonly NationalDieselWeek[], bounds: { start: Date; end: Date }): NationalDieselWeek[] {
    const startMs = bounds.start.getTime();
    const endMs = bounds.end.getTime();
    return weeks.filter((week) => {
        const at = new Date(`${week.periodEnd}T12:00:00`).getTime();
        return at >= startMs && at <= endMs;
    });
}

export function averageNationalDollarsPerGallon(weeks: readonly NationalDieselWeek[]): number | null {
    if (weeks.length === 0) {
        return null;
    }
    const sum = weeks.reduce((total, week) => total + week.dollarsPerGallon, 0);
    return Math.round((sum / weeks.length) * 100) / 100;
}

export function nationalPeriodDeltaCents(currentAvg: number | null, priorAvg: number | null): number {
    if (currentAvg == null || priorAvg == null || !Number.isFinite(currentAvg) || !Number.isFinite(priorAvg)) {
        return 0;
    }
    return Math.round((currentAvg - priorAvg) * 100);
}

export function nationalComparisonSuffix(period: FuelSnapshotPeriod): string {
    switch (period) {
        case 'week':
            return 'last wk';
        case 'month':
            return 'last mo';
        case 'last_month':
            return 'prior mo';
        case '30_days':
            return 'prior 30d';
        case 'ytd':
            return 'last yr';
        case 'last_year':
            return 'prior yr';
        case 'last_12_months':
            return 'prior 12 mo';
        default: {
            const exhaustive: never = period;
            return exhaustive;
        }
    }
}