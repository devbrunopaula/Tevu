export type CostProfileMode = 'solo' | 'fleet';

export type CostProfileRecord = {
    mode: CostProfileMode;
    monthlyMiles: number;
    estimatedAnnualMiles: number;
    truckTrailerPaymentMonthly: number;
    insuranceMonthly: number;
    licensePlatesMonthly: number;
    permitsPrepassMonthly: number;
    permitsAnnual: number;
    eldSoftwareMonthly: number;
    fuelMonthly: number;
    foodMonthly: number;
    freightCostsMonthly: number;
    maintenanceTiresMonthly: number;
    miscVariableMonthly: number;
    fuelPricePerGallon: number;
    fuelMpg: number;
    maintenancePerMile: number;
    tiresPerMile: number;
    driverPayPerMile: number;
    targetMarginPercent: number;
    soloAllOtherPerMile: number;
};

export type CostProfileMetrics = {
    totalFixedMonthly: number;
    totalVariableMonthly: number;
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
