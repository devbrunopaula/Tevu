import {
    companyMpg,
    fuelCostSharePercent,
    sumDieselGallons,
    sumDieselSpendCents,
    weightedAvgPricePerGallon,
} from '@/lib/fuel/calculations';
import { averageNationalDollarsPerGallon, nationalPeriodDeltaCents, nationalWeeksInBounds } from '@/lib/fuel/national-aggregate';
import {
    filterPurchasesInBounds,
    fuelPeriodBounds,
    fuelPeriodPriorBounds,
    sparklineBucketsForPeriod,
    sumLoadedMilesInBounds,
} from '@/lib/fuel/periods';
import type { FuelMpgSnapshot, FuelPurchaseRecord, FuelSnapshotPeriod, FuelSnapshotSlice, NationalDieselBenchmark } from '@/lib/fuel/types';
import { DEFAULT_WEEK_DEFINITION, type WeekDefinition } from '@/lib/account/week-definition';
import { sumTotalGrossCents } from '@/lib/fleet-overview/metrics';
import { filterLoadsInInstantRange, type DispatchLoad } from '@/lib/loads/dispatch';

const PERIODS: FuelSnapshotPeriod[] = ['week', 'month', 'last_month', '30_days', 'ytd'];

function nationalPriceForWeek(weeks: readonly { periodEnd: string; dollarsPerGallon: number }[], bucketEnd: Date): number | null {
    const key = bucketEnd.toISOString().slice(0, 10);
    const exact = weeks.find((week) => week.periodEnd === key);
    if (exact) {
        return exact.dollarsPerGallon;
    }
    const bucketMs = bucketEnd.getTime();
    let best: { periodEnd: string; dollarsPerGallon: number } | null = null;
    let bestDelta = Infinity;
    for (const week of weeks) {
        const delta = Math.abs(new Date(`${week.periodEnd}T12:00:00`).getTime() - bucketMs);
        if (delta < bestDelta) {
            bestDelta = delta;
            best = week;
        }
    }
    return best?.dollarsPerGallon ?? null;
}

function buildSparklines(
    purchases: readonly FuelPurchaseRecord[],
    benchmark: NationalDieselBenchmark,
    period: FuelSnapshotPeriod,
    now: Date,
    weekDef: WeekDefinition,
): { sparklineNational: number[]; sparklineCompany: Array<number | null> } {
    const buckets = sparklineBucketsForPeriod(period, now, weekDef);
    const sparklineNational: number[] = [];
    const sparklineCompany: Array<number | null> = [];
    for (const bucket of buckets) {
        const national = nationalPriceForWeek(benchmark.weeks, bucket.end);
        sparklineNational.push(national ?? sparklineNational[sparklineNational.length - 1] ?? 0);
        sparklineCompany.push(weightedAvgPricePerGallon(filterPurchasesInBounds(purchases, bucket)));
    }
    return { sparklineNational, sparklineCompany };
}

function buildSlice(
    loads: readonly DispatchLoad[],
    purchases: readonly FuelPurchaseRecord[],
    benchmark: NationalDieselBenchmark,
    period: FuelSnapshotPeriod,
    now: Date,
    weekDef: WeekDefinition,
): FuelSnapshotSlice {
    const bounds = fuelPeriodBounds(period, now, weekDef);
    const priorBounds = fuelPeriodPriorBounds(period, now, weekDef);
    const periodPurchases = filterPurchasesInBounds(purchases, bounds);
    const periodLoads = filterLoadsInInstantRange(loads, bounds);

    const gallons = sumDieselGallons(periodPurchases);
    const fuelSpendCents = sumDieselSpendCents(periodPurchases);
    const avgPricePerGallon = weightedAvgPricePerGallon(periodPurchases);
    const miles = sumLoadedMilesInBounds(loads, bounds);
    const mpg = companyMpg(miles, gallons);
    const grossRevenueCents = sumTotalGrossCents(periodLoads) ?? 0;

    const currentNationalWeeks = nationalWeeksInBounds(benchmark.weeks, bounds);
    const priorNationalWeeks = nationalWeeksInBounds(benchmark.weeks, priorBounds);
    const nationalAvgPerGallon =
        averageNationalDollarsPerGallon(currentNationalWeeks) ??
        benchmark.weeks[benchmark.weeks.length - 1]?.dollarsPerGallon ??
        0;
    const priorNationalAvg = averageNationalDollarsPerGallon(priorNationalWeeks);
    const nationalPeriodDelta = nationalPeriodDeltaCents(nationalAvgPerGallon, priorNationalAvg);

    const { sparklineNational, sparklineCompany } = buildSparklines(purchases, benchmark, period, now, weekDef);

    const vsNationalCents =
        avgPricePerGallon != null && gallons > 0 ? Math.round((avgPricePerGallon - nationalAvgPerGallon) * 100) : null;
    const nationalTrend: FuelSnapshotSlice['nationalTrend'] =
        nationalPeriodDelta > 0 ? 'up' : nationalPeriodDelta < 0 ? 'down' : 'flat';

    return {
        gallons,
        avgPricePerGallon,
        mpg,
        fuelSpendCents,
        grossRevenueCents,
        fuelCostSharePct: fuelCostSharePercent(fuelSpendCents, grossRevenueCents),
        nationalAvgPerGallon,
        vsNationalCents,
        nationalPeriodDeltaCents: nationalPeriodDelta,
        nationalTrend,
        sparklineNational,
        sparklineCompany,
    };
}

export function buildFuelMpgSnapshot(input: {
    loads: readonly DispatchLoad[];
    purchases: readonly FuelPurchaseRecord[];
    benchmark: NationalDieselBenchmark;
    now?: Date;
    weekDefinition?: WeekDefinition;
}): FuelMpgSnapshot {
    const now = input.now ?? new Date();
    const weekDef = input.weekDefinition ?? DEFAULT_WEEK_DEFINITION;
    const byPeriod = {} as Record<FuelSnapshotPeriod, FuelSnapshotSlice>;
    for (const period of PERIODS) {
        byPeriod[period] = buildSlice(input.loads, input.purchases, input.benchmark, period, now, weekDef);
    }
    return { byPeriod };
}

export function emptyFuelMpgSnapshot(benchmark: NationalDieselBenchmark, now = new Date(), weekDefinition?: WeekDefinition): FuelMpgSnapshot {
    return buildFuelMpgSnapshot({ loads: [], purchases: [], benchmark, now, weekDefinition });
}