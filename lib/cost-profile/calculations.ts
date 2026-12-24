import type { CostProfileMetrics, CostProfileRecord } from '@/lib/cost-profile/types';

function roundMoneyPerMile(value: number): number {
    return Math.round(value * 100) / 100;
}

export function calculateMonthlyFixedDollars(
    profile: Pick<
        CostProfileRecord,
        'truckTrailerPaymentMonthly' | 'insuranceMonthly' | 'licensePlatesMonthly' | 'permitsPrepassMonthly'
    >,
): number {
    return (
        profile.truckTrailerPaymentMonthly +
        profile.insuranceMonthly +
        profile.licensePlatesMonthly +
        profile.permitsPrepassMonthly
    );
}

export function calculateMonthlyVariableDollars(
    profile: Pick<
        CostProfileRecord,
        'fuelMonthly' | 'foodMonthly' | 'freightCostsMonthly' | 'maintenanceTiresMonthly' | 'miscVariableMonthly'
    >,
): number {
    return (
        profile.fuelMonthly +
        profile.foodMonthly +
        profile.freightCostsMonthly +
        profile.maintenanceTiresMonthly +
        profile.miscVariableMonthly
    );
}

export function calculateAnnualFixedDollars(
    profile: Pick<CostProfileRecord, 'insuranceMonthly' | 'permitsAnnual' | 'truckTrailerPaymentMonthly' | 'eldSoftwareMonthly'>,
): number {
    return profile.insuranceMonthly * 12 + profile.permitsAnnual + profile.truckTrailerPaymentMonthly * 12 + profile.eldSoftwareMonthly * 12;
}

export function calculateFixedCostPerMile(
    profile: Pick<
        CostProfileRecord,
        'monthlyMiles' | 'truckTrailerPaymentMonthly' | 'insuranceMonthly' | 'licensePlatesMonthly' | 'permitsPrepassMonthly'
    >,
): number {
    const miles = profile.monthlyMiles;
    if (miles <= 0) return 0;
    return roundMoneyPerMile(calculateMonthlyFixedDollars(profile) / miles);
}

export function calculateFuelCostPerMile(profile: Pick<CostProfileRecord, 'fuelMonthly' | 'monthlyMiles'>): number {
    if (profile.monthlyMiles <= 0) return 0;
    return roundMoneyPerMile(profile.fuelMonthly / profile.monthlyMiles);
}

export function calculateNonFuelVariablePerMile(
    profile: Pick<CostProfileRecord, 'monthlyMiles' | 'foodMonthly' | 'freightCostsMonthly' | 'maintenanceTiresMonthly' | 'miscVariableMonthly'>,
): number {
    if (profile.monthlyMiles <= 0) return 0;
    const nonFuel = profile.foodMonthly + profile.freightCostsMonthly + profile.maintenanceTiresMonthly + profile.miscVariableMonthly;
    return roundMoneyPerMile(nonFuel / profile.monthlyMiles);
}

export function calculateCostProfileMetrics(profile: CostProfileRecord): CostProfileMetrics {
    const totalFixedMonthly = Math.round(calculateMonthlyFixedDollars(profile) * 100) / 100;
    const totalVariableMonthly = Math.round(calculateMonthlyVariableDollars(profile) * 100) / 100;
    const miles = profile.monthlyMiles > 0 ? profile.monthlyMiles : 0;

    const fixedPerMile = miles > 0 ? roundMoneyPerMile(totalFixedMonthly / miles) : 0;
    const fuelPerMile = miles > 0 ? roundMoneyPerMile(profile.fuelMonthly / miles) : 0;
    const variablePerMile = miles > 0 ? roundMoneyPerMile(totalVariableMonthly / miles) : 0;
    const breakEvenPerMile = roundMoneyPerMile(fixedPerMile + variablePerMile);

    const margin = profile.targetMarginPercent / 100;
    const targetRatePerMile = margin >= 1 ? breakEvenPerMile : roundMoneyPerMile(breakEvenPerMile / (1 - margin));
    const averageMaxPerMile = roundMoneyPerMile(targetRatePerMile - 0.01);

    return {
        totalFixedMonthly,
        totalVariableMonthly,
        fixedPerMile,
        fuelPerMile,
        variablePerMile,
        breakEvenPerMile,
        targetRatePerMile,
        strongMinPerMile: targetRatePerMile,
        averageMinPerMile: breakEvenPerMile,
        averageMaxPerMile,
        weakMaxPerMile: roundMoneyPerMile(breakEvenPerMile - 0.01),
    };
}

export function formatMoneyPerMile(value: number): string {
    return `$${value.toFixed(2)}/mi`;
}

export function formatRateTier(value: number): string {
    return `$${value.toFixed(2)}`;
}
