import type { CostProfileMetrics, CostProfileRecord } from '@/lib/cost-profile/types';

function roundMoney(value: number): number {
    return Math.round(value * 100) / 100;
}

function roundMoneyPerMile(value: number): number {
    return Math.round(value * 100) / 100;
}

export function calculateMonthlyGallons(monthlyMiles: number, mpg: number): number {
    if (!Number.isFinite(monthlyMiles) || !Number.isFinite(mpg) || monthlyMiles <= 0 || mpg <= 0) {
        return 0;
    }
    return monthlyMiles / mpg;
}

export function calculateFuelMonthlyDollars(gallons: number, pricePerGallon: number): number {
    if (!Number.isFinite(gallons) || !Number.isFinite(pricePerGallon) || gallons <= 0 || pricePerGallon <= 0) {
        return 0;
    }
    return roundMoney(gallons * pricePerGallon);
}

export function calculateMonthlyFixedDollars(
    profile: Pick<
        CostProfileRecord,
        | 'truckTrailerPaymentMonthly'
        | 'insuranceMonthly'
        | 'licensePlatesMonthly'
        | 'permitsPrepassMonthly'
        | 'subscriptionsMonthly'
        | 'parkingStorageMonthly'
        | 'accountingOfficeMonthly'
        | 'miscellaneousFixedMonthly'
    >,
): number {
    return (
        profile.truckTrailerPaymentMonthly +
        profile.insuranceMonthly +
        profile.licensePlatesMonthly +
        profile.permitsPrepassMonthly +
        profile.subscriptionsMonthly +
        profile.parkingStorageMonthly +
        profile.accountingOfficeMonthly +
        profile.miscellaneousFixedMonthly
    );
}

export function calculateNonFuelVariableDollars(
    profile: Pick<
        CostProfileRecord,
        | 'maintenanceRepairsMonthly'
        | 'tiresMonthly'
        | 'defOilMonthly'
        | 'tollsScalesMonthly'
        | 'foodLodgingMonthly'
        | 'truckWashSuppliesMonthly'
        | 'freightRelatedMonthly'
        | 'miscellaneousVariableMonthly'
    >,
): number {
    return (
        profile.maintenanceRepairsMonthly +
        profile.tiresMonthly +
        profile.defOilMonthly +
        profile.tollsScalesMonthly +
        profile.foodLodgingMonthly +
        profile.truckWashSuppliesMonthly +
        profile.freightRelatedMonthly +
        profile.miscellaneousVariableMonthly
    );
}

export function calculateMonthlyVariableDollars(
    profile: Pick<
        CostProfileRecord,
        | 'fuelMonthly'
        | 'maintenanceRepairsMonthly'
        | 'tiresMonthly'
        | 'defOilMonthly'
        | 'tollsScalesMonthly'
        | 'foodLodgingMonthly'
        | 'truckWashSuppliesMonthly'
        | 'freightRelatedMonthly'
        | 'miscellaneousVariableMonthly'
        | 'foodMonthly'
        | 'freightCostsMonthly'
        | 'maintenanceTiresMonthly'
        | 'miscVariableMonthly'
    >,
): number {
    const itemized = calculateNonFuelVariableDollars(profile);
    const nonFuel = itemized > 0 ? itemized : profile.foodMonthly + profile.freightCostsMonthly + profile.maintenanceTiresMonthly + profile.miscVariableMonthly;
    return profile.fuelMonthly + nonFuel;
}

export function calculateAnnualFixedDollars(
    profile: Pick<CostProfileRecord, 'insuranceMonthly' | 'permitsAnnual' | 'truckTrailerPaymentMonthly' | 'eldSoftwareMonthly'>,
): number {
    return profile.insuranceMonthly * 12 + profile.permitsAnnual + profile.truckTrailerPaymentMonthly * 12 + profile.eldSoftwareMonthly * 12;
}

export function calculateFixedCostPerMile(
    profile: Pick<
        CostProfileRecord,
        | 'monthlyMiles'
        | 'truckTrailerPaymentMonthly'
        | 'insuranceMonthly'
        | 'licensePlatesMonthly'
        | 'permitsPrepassMonthly'
        | 'subscriptionsMonthly'
        | 'parkingStorageMonthly'
        | 'accountingOfficeMonthly'
        | 'miscellaneousFixedMonthly'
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
    profile: Pick<
        CostProfileRecord,
        | 'monthlyMiles'
        | 'maintenanceRepairsMonthly'
        | 'tiresMonthly'
        | 'defOilMonthly'
        | 'tollsScalesMonthly'
        | 'foodLodgingMonthly'
        | 'truckWashSuppliesMonthly'
        | 'freightRelatedMonthly'
        | 'miscellaneousVariableMonthly'
        | 'foodMonthly'
        | 'freightCostsMonthly'
        | 'maintenanceTiresMonthly'
        | 'miscVariableMonthly'
    >,
): number {
    if (profile.monthlyMiles <= 0) return 0;
    const itemized = calculateNonFuelVariableDollars(profile);
    const nonFuel = itemized > 0 ? itemized : profile.foodMonthly + profile.freightCostsMonthly + profile.maintenanceTiresMonthly + profile.miscVariableMonthly;
    return roundMoneyPerMile(nonFuel / profile.monthlyMiles);
}

export function contributionPerMile(amount: number, monthlyMiles: number): number {
    if (!Number.isFinite(amount) || !Number.isFinite(monthlyMiles) || monthlyMiles <= 0) {
        return 0;
    }
    return roundMoneyPerMile(amount / monthlyMiles);
}

export function calculateCostProfileMetrics(profile: CostProfileRecord): CostProfileMetrics {
    const totalFixedMonthly = roundMoney(calculateMonthlyFixedDollars(profile));
    const nonFuelVariableMonthly = roundMoney(calculateNonFuelVariableDollars(profile));
    const fuelMonthly = roundMoney(profile.fuelMonthly);
    const totalVariableMonthly = roundMoney(fuelMonthly + nonFuelVariableMonthly);
    const monthlyTotal = roundMoney(totalFixedMonthly + totalVariableMonthly);
    const annualTotal = Math.round(monthlyTotal) * 12;
    const miles = profile.monthlyMiles > 0 ? profile.monthlyMiles : 0;

    const fixedPerMile = miles > 0 ? roundMoneyPerMile(totalFixedMonthly / miles) : 0;
    const fuelPerMile = miles > 0 ? roundMoneyPerMile(fuelMonthly / miles) : 0;
    const nonFuelVariablePerMile = miles > 0 ? roundMoneyPerMile(nonFuelVariableMonthly / miles) : 0;
    const variablePerMile = nonFuelVariablePerMile;
    const breakEvenPerMile = roundMoneyPerMile(fixedPerMile + fuelPerMile + nonFuelVariablePerMile);

    const margin = profile.targetMarginPercent / 100;
    const targetRatePerMile = margin >= 1 ? breakEvenPerMile : roundMoneyPerMile(breakEvenPerMile / (1 - margin));
    const averageMaxPerMile = roundMoneyPerMile(targetRatePerMile - 0.01);
    const profitSpreadPerMile = roundMoneyPerMile(targetRatePerMile - breakEvenPerMile);

    return {
        totalFixedMonthly,
        totalVariableMonthly,
        nonFuelVariableMonthly,
        fuelMonthly,
        monthlyTotal,
        annualTotal,
        fixedPerMile,
        fuelPerMile,
        variablePerMile,
        nonFuelVariablePerMile,
        breakEvenPerMile,
        targetRatePerMile,
        profitSpreadPerMile,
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

export function formatMonthlyDollars(value: number): string {
    return `$${Math.round(value).toLocaleString('en-US')}/mo`;
}

export function formatSpreadPerMile(value: number): string {
    const sign = value >= 0 ? '+' : '-';
    return `${sign}$${Math.abs(value).toFixed(2)}/mi`;
}
