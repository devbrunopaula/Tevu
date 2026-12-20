export type CostProfileMode = 'solo' | 'fleet';

export type CostProfileRecord = {
    mode: CostProfileMode;
    estimatedAnnualMiles: number;
    insuranceMonthly: number;
    permitsAnnual: number;
    truckTrailerPaymentMonthly: number;
    eldSoftwareMonthly: number;
    fuelPricePerGallon: number;
    fuelMpg: number;
    maintenancePerMile: number;
    tiresPerMile: number;
    driverPayPerMile: number;
    targetMarginPercent: number;
    soloAllOtherPerMile: number;
};

export type CostProfileMetrics = {
    fixedPerMile: number;
    fuelPerMile: number;
    variablePerMile: number;
    breakEvenPerMile: number;
    targetRatePerMile: number;
    strongMinPerMile: number;
    averageMinPerMile: number;
    averageMaxPerMile: number;
    weakMaxPerMile: number;
};