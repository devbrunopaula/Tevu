import { z } from 'zod';
import { calculateCostProfileMetrics, calculateFixedCostPerMile, calculateFuelMonthlyDollars, calculateMonthlyGallons, calculateNonFuelVariablePerMile } from '@/lib/cost-profile/calculations';
import { COST_PROFILE_DEFAULTS } from '@/lib/cost-profile/defaults';
import type { CostProfileMode, CostProfileRecord } from '@/lib/cost-profile/types';

const nonNegative = z.number().finite().min(0);
const positive = z.number().finite().positive();

const monthlyFieldSchema = z.object({
    mode: z.literal('fleet').optional(),
    monthlyMiles: positive.max(1_000_000),
    truckTrailerPaymentMonthly: nonNegative.max(1_000_000),
    insuranceMonthly: nonNegative.max(1_000_000),
    licensePlatesMonthly: nonNegative.max(1_000_000),
    permitsPrepassMonthly: nonNegative.max(1_000_000),
    subscriptionsMonthly: nonNegative.max(1_000_000),
    parkingStorageMonthly: nonNegative.max(1_000_000),
    accountingOfficeMonthly: nonNegative.max(1_000_000),
    miscellaneousFixedMonthly: nonNegative.max(1_000_000),
    fuelPricePerGallon: positive.max(100),
    fuelMpg: positive.max(100),
    monthlyGallons: nonNegative.max(1_000_000),
    fuelPriceLocked: z.boolean(),
    fuelMpgLocked: z.boolean(),
    monthlyGallonsLocked: z.boolean(),
    fuelMonthly: nonNegative.max(1_000_000).optional(),
    maintenanceRepairsMonthly: nonNegative.max(1_000_000),
    tiresMonthly: nonNegative.max(1_000_000),
    defOilMonthly: nonNegative.max(1_000_000),
    tollsScalesMonthly: nonNegative.max(1_000_000),
    foodLodgingMonthly: nonNegative.max(1_000_000),
    truckWashSuppliesMonthly: nonNegative.max(1_000_000),
    freightRelatedMonthly: nonNegative.max(1_000_000),
    miscellaneousVariableMonthly: nonNegative.max(1_000_000),
    targetMarginPercent: z.number().finite().min(0).max(60),
});

export const costProfilePatchSchema = monthlyFieldSchema;

export type CostProfilePatchInput = z.infer<typeof costProfilePatchSchema>;

export const COST_PROFILE_SELECT_COLUMNS =
    'tenant_id, mode, monthly_miles, estimated_annual_miles, truck_trailer_payment_monthly, insurance_monthly, license_plates_monthly, permits_prepass_monthly, subscriptions_monthly, parking_storage_monthly, accounting_office_monthly, miscellaneous_fixed_monthly, permits_annual, eld_software_monthly, fuel_monthly, fuel_price_per_gallon, fuel_mpg, monthly_gallons, fuel_price_locked, fuel_mpg_locked, monthly_gallons_locked, maintenance_repairs_monthly, tires_monthly, def_oil_monthly, tolls_scales_monthly, food_lodging_monthly, truck_wash_supplies_monthly, freight_related_monthly, miscellaneous_variable_monthly, food_monthly, freight_costs_monthly, maintenance_tires_monthly, misc_variable_monthly, maintenance_per_mile, tires_per_mile, driver_pay_per_mile, target_margin_percent, solo_all_other_per_mile, break_even_per_mile, target_rate_per_mile, updated_at';

export function parseCostProfilePatch(body: unknown): { data: CostProfilePatchInput | null; error: string | null } {
    const parsed = costProfilePatchSchema.safeParse(body);
    if (!parsed.success) {
        const issue = parsed.error.issues[0];
        return { data: null, error: issue?.message ?? 'Invalid cost profile.' };
    }
    return { data: parsed.data, error: null };
}

function withDerivedFuel(profile: CostProfileRecord): CostProfileRecord {
    const monthlyGallons =
        profile.monthlyGallonsLocked || profile.monthlyGallons <= 0
            ? calculateMonthlyGallons(profile.monthlyMiles, profile.fuelMpg) || profile.monthlyGallons
            : profile.monthlyGallons;
    const fuelMonthly = calculateFuelMonthlyDollars(monthlyGallons, profile.fuelPricePerGallon);
    return { ...profile, monthlyGallons, fuelMonthly };
}

export function mergeCostProfilePatch(current: CostProfileRecord, patch: CostProfilePatchInput): CostProfileRecord {
    const next: CostProfileRecord = {
        ...current,
        mode: 'fleet',
        monthlyMiles: patch.monthlyMiles,
        estimatedAnnualMiles: Math.round(patch.monthlyMiles * 12),
        truckTrailerPaymentMonthly: patch.truckTrailerPaymentMonthly,
        insuranceMonthly: patch.insuranceMonthly,
        licensePlatesMonthly: patch.licensePlatesMonthly,
        permitsPrepassMonthly: patch.permitsPrepassMonthly,
        subscriptionsMonthly: patch.subscriptionsMonthly,
        parkingStorageMonthly: patch.parkingStorageMonthly,
        accountingOfficeMonthly: patch.accountingOfficeMonthly,
        miscellaneousFixedMonthly: patch.miscellaneousFixedMonthly,
        permitsAnnual: Math.round(patch.licensePlatesMonthly * 12 * 100) / 100,
        eldSoftwareMonthly: patch.subscriptionsMonthly,
        fuelPricePerGallon: patch.fuelPricePerGallon,
        fuelMpg: patch.fuelMpg,
        monthlyGallons: patch.monthlyGallons,
        fuelPriceLocked: patch.fuelPriceLocked,
        fuelMpgLocked: patch.fuelMpgLocked,
        monthlyGallonsLocked: patch.monthlyGallonsLocked,
        fuelMonthly: patch.fuelMonthly ?? current.fuelMonthly,
        maintenanceRepairsMonthly: patch.maintenanceRepairsMonthly,
        tiresMonthly: patch.tiresMonthly,
        defOilMonthly: patch.defOilMonthly,
        tollsScalesMonthly: patch.tollsScalesMonthly,
        foodLodgingMonthly: patch.foodLodgingMonthly,
        truckWashSuppliesMonthly: patch.truckWashSuppliesMonthly,
        freightRelatedMonthly: patch.freightRelatedMonthly,
        miscellaneousVariableMonthly: patch.miscellaneousVariableMonthly,
        foodMonthly: patch.foodLodgingMonthly,
        freightCostsMonthly: patch.freightRelatedMonthly,
        maintenanceTiresMonthly: patch.maintenanceRepairsMonthly + patch.tiresMonthly,
        miscVariableMonthly: patch.defOilMonthly + patch.tollsScalesMonthly + patch.truckWashSuppliesMonthly + patch.miscellaneousVariableMonthly,
        targetMarginPercent: patch.targetMarginPercent,
    };
    const fueled = withDerivedFuel(next);
    const metrics = calculateCostProfileMetrics(fueled);
    return syncSoloAllOtherFromFleet({
        ...fueled,
        maintenancePerMile: fueled.monthlyMiles > 0 ? Math.round((fueled.maintenanceRepairsMonthly / fueled.monthlyMiles) * 100) / 100 : fueled.maintenancePerMile,
        tiresPerMile: fueled.monthlyMiles > 0 ? Math.round((fueled.tiresMonthly / fueled.monthlyMiles) * 100) / 100 : fueled.tiresPerMile,
        breakEvenPerMile: metrics.breakEvenPerMile,
        targetRatePerMile: metrics.targetRatePerMile,
    });
}

export function syncSoloAllOtherFromFleet(profile: CostProfileRecord): CostProfileRecord {
    const fixed = calculateFixedCostPerMile(profile);
    const nonFuel = calculateNonFuelVariablePerMile(profile);
    return { ...profile, soloAllOtherPerMile: Math.round((fixed + nonFuel) * 100) / 100 };
}

function readNumber(row: Record<string, unknown>, key: string, fallback: number): number {
    const value = row[key];
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (typeof value === 'string' && value.trim() !== '') {
        const parsed = Number(value);
        if (Number.isFinite(parsed)) return parsed;
    }
    return fallback;
}

function readOptionalNumber(row: Record<string, unknown>, key: string): number | null {
    const value = row[key];
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (typeof value === 'string' && value.trim() !== '') {
        const parsed = Number(value);
        if (Number.isFinite(parsed)) return parsed;
    }
    return null;
}

function readBoolean(row: Record<string, unknown>, key: string, fallback: boolean): boolean {
    const value = row[key];
    if (typeof value === 'boolean') return value;
    if (value === 'true' || value === 't' || value === 1 || value === '1') return true;
    if (value === 'false' || value === 'f' || value === 0 || value === '0') return false;
    return fallback;
}

function firstNumber(row: Record<string, unknown>, keys: string[], fallback: number): number {
    for (const key of keys) {
        const value = readOptionalNumber(row, key);
        if (value !== null) return value;
    }
    return fallback;
}

export function mapCostProfileRow(row: Record<string, unknown> | null): CostProfileRecord {
    if (!row) {
        return { ...COST_PROFILE_DEFAULTS };
    }
    const mode: CostProfileMode = 'fleet';
    const foodLodgingMonthly = firstNumber(row, ['food_lodging_monthly', 'food_monthly'], COST_PROFILE_DEFAULTS.foodLodgingMonthly);
    const freightRelatedMonthly = firstNumber(row, ['freight_related_monthly', 'freight_costs_monthly'], COST_PROFILE_DEFAULTS.freightRelatedMonthly);
    const maintenanceRepairsMonthly = firstNumber(row, ['maintenance_repairs_monthly', 'maintenance_tires_monthly'], COST_PROFILE_DEFAULTS.maintenanceRepairsMonthly);
    const miscellaneousVariableMonthly = firstNumber(row, ['miscellaneous_variable_monthly', 'misc_variable_monthly'], COST_PROFILE_DEFAULTS.miscellaneousVariableMonthly);
    const mapped: CostProfileRecord = {
        mode,
        monthlyMiles: readNumber(row, 'monthly_miles', COST_PROFILE_DEFAULTS.monthlyMiles),
        estimatedAnnualMiles: readNumber(row, 'estimated_annual_miles', COST_PROFILE_DEFAULTS.estimatedAnnualMiles),
        truckTrailerPaymentMonthly: readNumber(row, 'truck_trailer_payment_monthly', COST_PROFILE_DEFAULTS.truckTrailerPaymentMonthly),
        insuranceMonthly: readNumber(row, 'insurance_monthly', COST_PROFILE_DEFAULTS.insuranceMonthly),
        licensePlatesMonthly: readNumber(row, 'license_plates_monthly', COST_PROFILE_DEFAULTS.licensePlatesMonthly),
        permitsPrepassMonthly: readNumber(row, 'permits_prepass_monthly', COST_PROFILE_DEFAULTS.permitsPrepassMonthly),
        subscriptionsMonthly: (() => {
            const subscriptions = readOptionalNumber(row, 'subscriptions_monthly');
            if (subscriptions !== null && subscriptions > 0) {
                return subscriptions;
            }
            return readNumber(row, 'eld_software_monthly', subscriptions ?? COST_PROFILE_DEFAULTS.subscriptionsMonthly);
        })(),
        parkingStorageMonthly: readNumber(row, 'parking_storage_monthly', 0),
        accountingOfficeMonthly: readNumber(row, 'accounting_office_monthly', 0),
        miscellaneousFixedMonthly: readNumber(row, 'miscellaneous_fixed_monthly', 0),
        permitsAnnual: readNumber(row, 'permits_annual', COST_PROFILE_DEFAULTS.permitsAnnual),
        eldSoftwareMonthly: readNumber(row, 'eld_software_monthly', COST_PROFILE_DEFAULTS.eldSoftwareMonthly),
        fuelMonthly: readNumber(row, 'fuel_monthly', COST_PROFILE_DEFAULTS.fuelMonthly),
        fuelPricePerGallon: readNumber(row, 'fuel_price_per_gallon', COST_PROFILE_DEFAULTS.fuelPricePerGallon),
        fuelMpg: readNumber(row, 'fuel_mpg', COST_PROFILE_DEFAULTS.fuelMpg),
        monthlyGallons: readNumber(row, 'monthly_gallons', COST_PROFILE_DEFAULTS.monthlyGallons),
        fuelPriceLocked: readBoolean(row, 'fuel_price_locked', true),
        fuelMpgLocked: readBoolean(row, 'fuel_mpg_locked', true),
        monthlyGallonsLocked: readBoolean(row, 'monthly_gallons_locked', true),
        maintenanceRepairsMonthly,
        tiresMonthly: readNumber(row, 'tires_monthly', 0),
        defOilMonthly: readNumber(row, 'def_oil_monthly', 0),
        tollsScalesMonthly: readNumber(row, 'tolls_scales_monthly', 0),
        foodLodgingMonthly,
        truckWashSuppliesMonthly: readNumber(row, 'truck_wash_supplies_monthly', 0),
        freightRelatedMonthly,
        miscellaneousVariableMonthly,
        foodMonthly: readNumber(row, 'food_monthly', foodLodgingMonthly),
        freightCostsMonthly: readNumber(row, 'freight_costs_monthly', freightRelatedMonthly),
        maintenanceTiresMonthly: readNumber(row, 'maintenance_tires_monthly', maintenanceRepairsMonthly),
        miscVariableMonthly: readNumber(row, 'misc_variable_monthly', miscellaneousVariableMonthly),
        maintenancePerMile: readNumber(row, 'maintenance_per_mile', COST_PROFILE_DEFAULTS.maintenancePerMile),
        tiresPerMile: readNumber(row, 'tires_per_mile', COST_PROFILE_DEFAULTS.tiresPerMile),
        driverPayPerMile: readNumber(row, 'driver_pay_per_mile', COST_PROFILE_DEFAULTS.driverPayPerMile),
        targetMarginPercent: readNumber(row, 'target_margin_percent', COST_PROFILE_DEFAULTS.targetMarginPercent),
        soloAllOtherPerMile: readNumber(row, 'solo_all_other_per_mile', COST_PROFILE_DEFAULTS.soloAllOtherPerMile),
        breakEvenPerMile: readNumber(row, 'break_even_per_mile', COST_PROFILE_DEFAULTS.breakEvenPerMile),
        targetRatePerMile: readNumber(row, 'target_rate_per_mile', COST_PROFILE_DEFAULTS.targetRatePerMile),
        updatedAt: typeof row.updated_at === 'string' ? row.updated_at : null,
    };
    return mapped;
}

export function costProfileToRow(profile: CostProfileRecord): Record<string, unknown> {
    return {
        mode: 'fleet',
        monthly_miles: profile.monthlyMiles,
        estimated_annual_miles: profile.estimatedAnnualMiles,
        truck_trailer_payment_monthly: profile.truckTrailerPaymentMonthly,
        insurance_monthly: profile.insuranceMonthly,
        license_plates_monthly: profile.licensePlatesMonthly,
        permits_prepass_monthly: profile.permitsPrepassMonthly,
        subscriptions_monthly: profile.subscriptionsMonthly,
        parking_storage_monthly: profile.parkingStorageMonthly,
        accounting_office_monthly: profile.accountingOfficeMonthly,
        miscellaneous_fixed_monthly: profile.miscellaneousFixedMonthly,
        permits_annual: profile.permitsAnnual,
        eld_software_monthly: profile.eldSoftwareMonthly,
        fuel_monthly: profile.fuelMonthly,
        fuel_price_per_gallon: profile.fuelPricePerGallon,
        fuel_mpg: profile.fuelMpg,
        monthly_gallons: profile.monthlyGallons,
        fuel_price_locked: profile.fuelPriceLocked,
        fuel_mpg_locked: profile.fuelMpgLocked,
        monthly_gallons_locked: profile.monthlyGallonsLocked,
        maintenance_repairs_monthly: profile.maintenanceRepairsMonthly,
        tires_monthly: profile.tiresMonthly,
        def_oil_monthly: profile.defOilMonthly,
        tolls_scales_monthly: profile.tollsScalesMonthly,
        food_lodging_monthly: profile.foodLodgingMonthly,
        truck_wash_supplies_monthly: profile.truckWashSuppliesMonthly,
        freight_related_monthly: profile.freightRelatedMonthly,
        miscellaneous_variable_monthly: profile.miscellaneousVariableMonthly,
        food_monthly: profile.foodLodgingMonthly,
        freight_costs_monthly: profile.freightRelatedMonthly,
        maintenance_tires_monthly: profile.maintenanceRepairsMonthly + profile.tiresMonthly,
        misc_variable_monthly: profile.defOilMonthly + profile.tollsScalesMonthly + profile.truckWashSuppliesMonthly + profile.miscellaneousVariableMonthly,
        maintenance_per_mile: profile.maintenancePerMile,
        tires_per_mile: profile.tiresPerMile,
        driver_pay_per_mile: profile.driverPayPerMile,
        target_margin_percent: profile.targetMarginPercent,
        solo_all_other_per_mile: profile.soloAllOtherPerMile,
        break_even_per_mile: profile.breakEvenPerMile,
        target_rate_per_mile: profile.targetRatePerMile,
    };
}

export function toPublicCostProfile(profile: CostProfileRecord) {
    const metrics = calculateCostProfileMetrics(profile);
    return {
        monthly_miles: profile.monthlyMiles,
        target_margin_percent: profile.targetMarginPercent,
        fuel: {
            diesel_price_per_gallon: profile.fuelPricePerGallon,
            diesel_price_locked: profile.fuelPriceLocked,
            mpg: profile.fuelMpg,
            mpg_locked: profile.fuelMpgLocked,
            monthly_gallons: Math.round(profile.monthlyGallons),
            monthly_gallons_locked: profile.monthlyGallonsLocked,
            monthly_cost: profile.fuelMonthly,
            cost_per_mile: metrics.fuelPerMile,
        },
        fixed_monthly: {
            truck_trailer_payment: profile.truckTrailerPaymentMonthly,
            insurance: profile.insuranceMonthly,
            license_plates: profile.licensePlatesMonthly,
            permits_prepass: profile.permitsPrepassMonthly,
            subscriptions: profile.subscriptionsMonthly,
            parking_storage: profile.parkingStorageMonthly,
            accounting_office: profile.accountingOfficeMonthly,
            miscellaneous: profile.miscellaneousFixedMonthly,
            total: metrics.totalFixedMonthly,
            cost_per_mile: metrics.fixedPerMile,
        },
        variable_monthly: {
            maintenance_repairs: profile.maintenanceRepairsMonthly,
            tires: profile.tiresMonthly,
            def_oil: profile.defOilMonthly,
            tolls_scales: profile.tollsScalesMonthly,
            food_lodging: profile.foodLodgingMonthly,
            truck_wash_supplies: profile.truckWashSuppliesMonthly,
            freight_related: profile.freightRelatedMonthly,
            miscellaneous: profile.miscellaneousVariableMonthly,
            total: metrics.nonFuelVariableMonthly,
            cost_per_mile: metrics.nonFuelVariablePerMile,
        },
        break_even_per_mile: metrics.breakEvenPerMile,
        target_rate_per_mile: metrics.targetRatePerMile,
        profit_spread_per_mile: metrics.profitSpreadPerMile,
        monthly_total: metrics.monthlyTotal,
        annual_total: metrics.annualTotal,
        profit_map_tiers: {
            strong_min_per_mile: metrics.strongMinPerMile,
            average_min_per_mile: metrics.averageMinPerMile,
            average_max_per_mile: metrics.averageMaxPerMile,
            weak_max_per_mile: metrics.weakMaxPerMile,
        },
        updated_at: profile.updatedAt,
    };
}
