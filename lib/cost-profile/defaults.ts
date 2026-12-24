import type { CostProfileMode, CostProfileRecord } from '@/lib/cost-profile/types';

export const COST_PROFILE_DEFAULTS: CostProfileRecord = {
    mode: 'fleet',
    monthlyMiles: 10_000,
    estimatedAnnualMiles: 120_000,
    truckTrailerPaymentMonthly: 2_850,
    insuranceMonthly: 1_150,
    licensePlatesMonthly: 154,
    permitsPrepassMonthly: 25,
    permitsAnnual: 1_848,
    eldSoftwareMonthly: 25,
    fuelMonthly: 2_908,
    foodMonthly: 350,
    freightCostsMonthly: 2_000,
    maintenanceTiresMonthly: 628,
    miscVariableMonthly: 200,
    fuelPricePerGallon: 3.85,
    fuelMpg: 6.8,
    maintenancePerMile: 0.22,
    tiresPerMile: 0.08,
    driverPayPerMile: 0.45,
    targetMarginPercent: 30,
    soloAllOtherPerMile: 1.29,
};

export function normalizeCostProfileMode(value: string | null | undefined): CostProfileMode {
    return value === 'solo' ? 'solo' : 'fleet';
}
