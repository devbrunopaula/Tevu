export type CostProfileMode = 'solo' | 'fleet';

export type CostProfileRecord = {
    mode: CostProfileMode;
    monthlyMiles: number;
    estimatedAnnualMiles: number;
    truckTrailerPaymentMonthly: number;
    insuranceMonthly: number;
    licensePlatesMonthly: number;
    permitsPrepassMonthly: number;
    subscriptionsMonthly: number;
    parkingStorageMonthly: number;
    accountingOfficeMonthly: number;
    miscellaneousFixedMonthly: number;
    permitsAnnual: number;
    eldSoftwareMonthly: number;
    fuelMonthly: number;
    fuelPricePerGallon: number;
    fuelMpg: number;
    monthlyGallons: number;
    fuelPriceLocked: boolean;
    fuelMpgLocked: boolean;
    monthlyGallonsLocked: boolean;
    maintenanceRepairsMonthly: number;
    tiresMonthly: number;
    defOilMonthly: number;
    tollsScalesMonthly: number;
    foodLodgingMonthly: number;
    truckWashSuppliesMonthly: number;
    freightRelatedMonthly: number;
    miscellaneousVariableMonthly: number;
    foodMonthly: number;
    freightCostsMonthly: number;
    maintenanceTiresMonthly: number;
    miscVariableMonthly: number;
    maintenancePerMile: number;
    tiresPerMile: number;
    driverPayPerMile: number;
    targetMarginPercent: number;
    soloAllOtherPerMile: number;
    breakEvenPerMile: number;
    targetRatePerMile: number;
    updatedAt: string | null;
};

export type CostProfileMetrics = {
    totalFixedMonthly: number;
    totalVariableMonthly: number;
    nonFuelVariableMonthly: number;
    fuelMonthly: number;
    monthlyTotal: number;
    annualTotal: number;
    fixedPerMile: number;
    fuelPerMile: number;
    variablePerMile: number;
    nonFuelVariablePerMile: number;
    breakEvenPerMile: number;
    targetRatePerMile: number;
    profitSpreadPerMile: number;
    strongMinPerMile: number;
    averageMinPerMile: number;
    averageMaxPerMile: number;
    weakMaxPerMile: number;
};

export type CostProfileAutoSources = {
    dieselPricePerGallon: number | null;
    mpg: number | null;
    monthlyGallons: number | null;
};

export type FuelLockField = 'price' | 'mpg' | 'gallons';
