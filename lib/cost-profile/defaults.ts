import type { CostProfileMode, CostProfileRecord } from '@/lib/cost-profile/types';

export const COST_PROFILE_DEFAULTS: CostProfileRecord = {
    mode: 'solo',
    estimatedAnnualMiles: 110_000,
    insuranceMonthly: 1_150,
    permitsAnnual: 2_800,
    truckTrailerPaymentMonthly: 2_850,
    eldSoftwareMonthly: 320,
    fuelPricePerGallon: 3.85,
    fuelMpg: 6.8,
    maintenancePerMile: 0.22,
    tiresPerMile: 0.08,
    driverPayPerMile: 0.45,
    targetMarginPercent: 30,
    soloAllOtherPerMile: 1.29,
};

export function normalizeCostProfileMode(value: string | null | undefined): CostProfileMode {
    return value === 'fleet' ? 'fleet' : 'solo';
}