import type { CostProfileMetrics, CostProfileRecord } from '@/lib/cost-profile/types';

function roundMoneyPerMile(value: number): number {
    return Math.round(value * 100) / 100;
}

export function calculateAnnualFixedDollars(profile: Pick<CostProfileRecord, 'insuranceMonthly' | 'permitsAnnual' | 'truckTrailerPaymentMonthly' | 'eldSoftwareMonthly'>): number {
    return profile.insuranceMonthly * 12 + profile.permitsAnnual + profile.truckTrailerPaymentMonthly * 12 + profile.eldSoftwareMonthly * 12;
}

export function calculateFixedCostPerMile(profile: Pick<CostProfileRecord, 'estimatedAnnualMiles' | 'insuranceMonthly' | 'permitsAnnual' | 'truckTrailerPaymentMonthly' | 'eldSoftwareMonthly'>): number {
    const miles = profile.estimatedAnnualMiles;
    if (miles <= 0) {
        return 0;
    }
    return roundMoneyPerMile(calculateAnnualFixedDollars(profile) / miles);
}

export function calculateFuelCostPerMile(profile: Pick<CostProfileRecord, 'fuelPricePerGallon' | 'fuelMpg'>): number {
    if (profile.fuelMpg <= 0) {
        return 0;
    }
    return roundMoneyPerMile(profile.fuelPricePerGallon / profile.fuelMpg);
}

export function calculateNonFuelVariablePerMile(profile: Pick<CostProfileRecord, 'maintenancePerMile' | 'tiresPerMile' | 'driverPayPerMile'>): number {
    return roundMoneyPerMile(profile.maintenancePerMile + profile.tiresPerMile + profile.driverPayPerMile);
}

export function deriveFixedPerMileFromSolo(profile: Pick<CostProfileRecord, 'soloAllOtherPerMile' | 'maintenancePerMile' | 'tiresPerMile' | 'driverPayPerMile'>): number {
    return roundMoneyPerMile(profile.soloAllOtherPerMile - calculateNonFuelVariablePerMile(profile));
}

export function calculateCostProfileMetrics(profile: CostProfileRecord): CostProfileMetrics {
    const annualFixedPerMile = calculateFixedCostPerMile(profile);
    const fuelPerMile = calculateFuelCostPerMile(profile);
    const nonFuelVariable = calculateNonFuelVariablePerMile(profile);
    const variablePerMile = roundMoneyPerMile(fuelPerMile + nonFuelVariable);

    let fixedPerMile: number;
    let breakEvenPerMile: number;

    if (profile.mode === 'solo') {
        fixedPerMile = deriveFixedPerMileFromSolo(profile);
        breakEvenPerMile = roundMoneyPerMile(fuelPerMile + profile.soloAllOtherPerMile);
    } else {
        fixedPerMile = deriveFixedPerMileFromSolo(profile);
        breakEvenPerMile = roundMoneyPerMile(fixedPerMile + variablePerMile);
    }

    const margin = profile.targetMarginPercent / 100;
    const targetRatePerMile = margin >= 1 ? breakEvenPerMile : roundMoneyPerMile(breakEvenPerMile / (1 - margin));

    const averageMaxPerMile = roundMoneyPerMile(targetRatePerMile - 0.01);

    return {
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