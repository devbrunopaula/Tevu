import { exitBaseline } from '@/lib/freight-intel/baselines';
import { formatMoney, formatRpm, parseCityState, roundMoney, roundRpm } from '@/lib/freight-intel/format';
import { calculateHos, formatHosSummary } from '@/lib/freight-intel/hos';
import type { CalculatorInput, CalculatorResult, CostRates, LoadVerdict } from '@/lib/freight-intel/types';

export type { CostRates };

export const CALCULATOR_SAMPLE_PASS: CalculatorInput = {
    pickup: 'Pooler, GA',
    dropoff: 'Topeka, KS',
    offer: 2290,
    loadedMiles: 1098,
    deadheadMiles: 339,
    tripDays: 3.5,
};

export const CALCULATOR_SAMPLE_GOOD: CalculatorInput = {
    pickup: 'Savannah, GA',
    dropoff: 'Nashville, TN',
    offer: 1950,
    loadedMiles: 465,
    deadheadMiles: 35,
    tripDays: 1.5,
};

export const DEFAULT_IFTA_PER_MILE = 0.0334;

export function ratesFromCostProfile(input: {
    breakEvenPerMile: number;
    fuelPricePerGallon: number;
    fuelMpg: number;
    targetRatePerMile: number;
}): CostRates {
    const mpg = input.fuelMpg > 0 ? input.fuelMpg : 6.5;
    const dieselPrice = input.fuelPricePerGallon > 0 ? input.fuelPricePerGallon : 3.65;
    const fuelPerMile = dieselPrice / mpg;
    const cpm = input.breakEvenPerMile > 0 ? input.breakEvenPerMile : 1.85;
    return {
        cpm,
        fuelPerMile,
        iftaPerMile: DEFAULT_IFTA_PER_MILE,
        mpg,
        dieselPrice,
        targetRatePerMile: input.targetRatePerMile > 0 ? input.targetRatePerMile : cpm * 1.25,
    };
}

export function exitAdjustedEconomics(result: Pick<CalculatorResult, 'offer' | 'netProfit' | 'cpm' | 'totalMiles' | 'destExitDeadhead'>): {
    netAfterExitDh: number;
    effectiveRpmAfterExit: number;
    marginAfterExit: number;
} {
    const exitMiles = Math.max(0, result.destExitDeadhead);
    const netAfterExitDh = result.netProfit - exitMiles * result.cpm;
    const milesAfterExit = result.totalMiles + exitMiles;
    return {
        netAfterExitDh,
        effectiveRpmAfterExit: milesAfterExit > 0 ? result.offer / milesAfterExit : 0,
        marginAfterExit: result.offer > 0 ? (netAfterExitDh / result.offer) * 100 : 0,
    };
}

export function verdictFor(
    result: Pick<CalculatorResult, 'netProfit' | 'trueRpm' | 'cpm' | 'marginPercent' | 'offer' | 'totalMiles' | 'destExitDeadhead'>,
): LoadVerdict {
    if (result.netProfit <= 0 || result.trueRpm + 1e-9 < result.cpm) {
        return 'pass';
    }
    if (result.marginPercent < 12 || result.trueRpm < result.cpm * 1.15) {
        return 'borderline';
    }
    const exit = exitAdjustedEconomics(result);
    if (result.destExitDeadhead > 0 && (exit.netAfterExitDh <= 0 || exit.marginAfterExit < 12 || exit.effectiveRpmAfterExit + 1e-9 < result.cpm * 1.15)) {
        return 'borderline';
    }
    return 'good';
}

function badgeFor(verdict: LoadVerdict): string {
    if (verdict === 'good') return 'GOOD LOAD — BOOK IT';
    if (verdict === 'borderline') return 'BORDERLINE — CHECK CAREFULLY';
    return 'PASS — NOT WORTH BOOKING';
}

function hosWhy(result: Pick<CalculatorResult, 'hos' | 'tripDays' | 'totalMiles'>): string {
    if (result.totalMiles <= 0) return '';
    if (!result.hos.feasibleSolo) {
        return ` Solo HOS needs at least ${result.hos.minDaysSolo.toFixed(1)} days at 650 mi/shift (${formatHosSummary(result.hos)}).`;
    }
    return ` Solo HOS is OK for ${result.tripDays} days (${formatHosSummary(result.hos)}).`;
}

function whyFor(result: Omit<CalculatorResult, 'whyTitle' | 'whyBody' | 'badge' | 'verdict'> & { verdict: LoadVerdict }): { title: string; body: string } {
    const dest = result.dropoffState ?? 'this';
    const risk = result.destExitPercent >= 30 ? 'a ' + Math.round(result.destExitPercent) + '% bail-out' : 'low risk';
    const hos = hosWhy(result);
    if (result.verdict === 'good') {
        return {
            title: 'Why this is a good load',
            body: `The ${formatMoney(result.offer)} offer clears cost by ${formatMoney(result.netProfit)}. True RPM ${formatRpm(result.trueRpm)} beats the board, and the ${result.dropoff.split(',')[0] ?? dest} exit is ${risk}.${hos}`,
        };
    }
    if (result.verdict === 'borderline') {
        const exit = exitAdjustedEconomics(result);
        const exitAteMargin =
            result.marginPercent >= 12 &&
            result.trueRpm >= result.cpm * 1.15 &&
            result.destExitDeadhead > 0 &&
            (exit.netAfterExitDh <= 0 || exit.marginAfterExit < 12 || exit.effectiveRpmAfterExit < result.cpm * 1.15);
        return {
            title: 'Why this is borderline',
            body: exitAteMargin
                ? `The ${formatMoney(result.offer)} offer clears cost by ${formatMoney(result.netProfit)}, but ~${Math.round(result.destExitDeadhead)} mi of exit deadhead leaves ${formatMoney(exit.netAfterExitDh)} and ${formatRpm(exit.effectiveRpmAfterExit)}. The ${dest} exit is a ${Math.round(result.destExitPercent)}% bail-out.${hos}`
                : `The ${formatMoney(result.offer)} offer only clears cost by ${formatMoney(result.netProfit)}. True RPM ${formatRpm(result.trueRpm)} is close to your ${formatRpm(result.cpm)} cost, and the ${dest} exit is a ${Math.round(result.destExitPercent)}% bail-out.${hos}`,
        };
    }
    const gap = Math.abs(result.netProfit);
    return {
        title: 'Why this is a pass',
        body: `The ${formatMoney(result.offer)} offer is ${formatMoney(gap)} under cost. True RPM ${formatRpm(result.trueRpm)} trails the ${formatRpm(result.boardRpm)} board, and the ${dest === 'KS' ? 'Kansas' : dest} exit is a ${Math.round(result.destExitPercent)}% bail-out.${hos}`,
    };
}

export type CalculateLoadLocationHints = {
    pickupState?: string | null;
    dropoffState?: string | null;
};

export function calculateLoad(
    input: CalculatorInput,
    rates: CostRates,
    exit?: { bailOut: number; exitDh: number },
    locationHints?: CalculateLoadLocationHints,
    remainingDriveHours?: number | null,
): CalculatorResult {
    const loadedMiles = Math.max(0, input.loadedMiles);
    const deadheadMiles = Math.max(0, input.deadheadMiles);
    const tripDays = input.tripDays > 0 ? input.tripDays : 1;
    const offer = Math.max(0, input.offer);
    const totalMiles = loadedMiles + deadheadMiles;
    const boardRpm = loadedMiles > 0 ? roundRpm(offer / loadedMiles) : 0;
    const trueRpm = totalMiles > 0 ? roundRpm(offer / totalMiles) : 0;
    const fuelCost = roundMoney(totalMiles * rates.fuelPerMile);
    const iftaCost = roundMoney(totalMiles * rates.iftaPerMile);
    const totalCost = roundMoney(totalMiles * rates.cpm);
    const truckCost = Math.max(0, totalCost - fuelCost - iftaCost);
    const netProfit = offer - totalCost;
    const profitPerDay = tripDays > 0 ? netProfit / tripDays : netProfit;
    const marginPercent = offer > 0 ? (netProfit / offer) * 100 : 0;
    const drop = parseCityState(input.dropoff);
    const pickup = parseCityState(input.pickup);
    const dropoffState = locationHints?.dropoffState ?? drop.state;
    const pickupState = locationHints?.pickupState ?? pickup.state;
    const baseline = exit ?? exitBaseline(dropoffState);
    const destExitPercent = baseline.bailOut;
    const destExitDeadhead = baseline.exitDh;
    const destExitLabel = destExitPercent >= 30 ? 'Bail-Out' : destExitPercent >= 18 ? 'Watch' : 'Low Risk';
    const hos = calculateHos(totalMiles, tripDays, remainingDriveHours);

    const partial = {
        pickup: input.pickup,
        dropoff: input.dropoff,
        pickupState,
        dropoffState,
        offer,
        loadedMiles,
        deadheadMiles,
        tripDays,
        totalMiles,
        boardRpm,
        trueRpm,
        fuelCost,
        truckCost,
        iftaCost,
        totalCost,
        netProfit,
        profitPerDay,
        marginPercent,
        cpm: rates.cpm,
        destExitPercent,
        destExitDeadhead,
        destExitLabel,
        hos,
    };
    const verdict = verdictFor(partial);
    const why = whyFor({ ...partial, verdict });
    return {
        ...partial,
        verdict,
        badge: badgeFor(verdict),
        whyTitle: why.title,
        whyBody: why.body,
    };
}

export function parseCalculatorNumber(value: string): number {
    const cleaned = value.replace(/[^0-9.]/g, '');
    const parsed = Number(cleaned);
    return Number.isFinite(parsed) ? parsed : 0;
}
