import { z } from 'zod';
import { calculateFixedCostPerMile, calculateNonFuelVariablePerMile } from '@/lib/cost-profile/calculations';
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
    fuelMonthly: nonNegative.max(1_000_000),
    foodMonthly: nonNegative.max(1_000_000),
    freightCostsMonthly: nonNegative.max(1_000_000),
    maintenanceTiresMonthly: nonNegative.max(1_000_000),
    miscVariableMonthly: nonNegative.max(1_000_000),
    targetMarginPercent: z.number().finite().min(0).max(60),
});

export const costProfilePatchSchema = monthlyFieldSchema;

export type CostProfilePatchInput = z.infer<typeof costProfilePatchSchema>;

export function parseCostProfilePatch(body: unknown): { data: CostProfilePatchInput | null; error: string | null } {
    const parsed = costProfilePatchSchema.safeParse(body);
    if (!parsed.success) {
        const issue = parsed.error.issues[0];
        return { data: null, error: issue?.message ?? 'Invalid cost profile.' };
    }
    return { data: parsed.data, error: null };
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
        permitsAnnual: Math.round(patch.licensePlatesMonthly * 12 * 100) / 100,
        eldSoftwareMonthly: patch.permitsPrepassMonthly,
        fuelMonthly: patch.fuelMonthly,
        foodMonthly: patch.foodMonthly,
        freightCostsMonthly: patch.freightCostsMonthly,
        maintenanceTiresMonthly: patch.maintenanceTiresMonthly,
        miscVariableMonthly: patch.miscVariableMonthly,
        targetMarginPercent: patch.targetMarginPercent,
    };
    return syncSoloAllOtherFromFleet(next);
}

export function syncSoloAllOtherFromFleet(profile: CostProfileRecord): CostProfileRecord {
    const fixed = calculateFixedCostPerMile(profile);
    const nonFuel = calculateNonFuelVariablePerMile(profile);
    return { ...profile, soloAllOtherPerMile: Math.round((fixed + nonFuel) * 100) / 100 };
}

export function mapCostProfileRow(row: Record<string, unknown> | null): CostProfileRecord {
    if (!row) {
        return { ...COST_PROFILE_DEFAULTS };
    }
    const num = (key: string, fallback: number) => {
        const value = row[key];
        if (typeof value === 'number' && Number.isFinite(value)) return value;
        if (typeof value === 'string' && value.trim() !== '') {
            const parsed = Number(value);
            if (Number.isFinite(parsed)) return parsed;
        }
        return fallback;
    };
    const mode: CostProfileMode = 'fleet';
    return {
        mode,
        monthlyMiles: num('monthly_miles', COST_PROFILE_DEFAULTS.monthlyMiles),
        estimatedAnnualMiles: num('estimated_annual_miles', COST_PROFILE_DEFAULTS.estimatedAnnualMiles),
        truckTrailerPaymentMonthly: num('truck_trailer_payment_monthly', COST_PROFILE_DEFAULTS.truckTrailerPaymentMonthly),
        insuranceMonthly: num('insurance_monthly', COST_PROFILE_DEFAULTS.insuranceMonthly),
        licensePlatesMonthly: num('license_plates_monthly', COST_PROFILE_DEFAULTS.licensePlatesMonthly),
        permitsPrepassMonthly: num('permits_prepass_monthly', COST_PROFILE_DEFAULTS.permitsPrepassMonthly),
        permitsAnnual: num('permits_annual', COST_PROFILE_DEFAULTS.permitsAnnual),
        eldSoftwareMonthly: num('eld_software_monthly', COST_PROFILE_DEFAULTS.eldSoftwareMonthly),
        fuelMonthly: num('fuel_monthly', COST_PROFILE_DEFAULTS.fuelMonthly),
        foodMonthly: num('food_monthly', COST_PROFILE_DEFAULTS.foodMonthly),
        freightCostsMonthly: num('freight_costs_monthly', COST_PROFILE_DEFAULTS.freightCostsMonthly),
        maintenanceTiresMonthly: num('maintenance_tires_monthly', COST_PROFILE_DEFAULTS.maintenanceTiresMonthly),
        miscVariableMonthly: num('misc_variable_monthly', COST_PROFILE_DEFAULTS.miscVariableMonthly),
        fuelPricePerGallon: num('fuel_price_per_gallon', COST_PROFILE_DEFAULTS.fuelPricePerGallon),
        fuelMpg: num('fuel_mpg', COST_PROFILE_DEFAULTS.fuelMpg),
        maintenancePerMile: num('maintenance_per_mile', COST_PROFILE_DEFAULTS.maintenancePerMile),
        tiresPerMile: num('tires_per_mile', COST_PROFILE_DEFAULTS.tiresPerMile),
        driverPayPerMile: num('driver_pay_per_mile', COST_PROFILE_DEFAULTS.driverPayPerMile),
        targetMarginPercent: num('target_margin_percent', COST_PROFILE_DEFAULTS.targetMarginPercent),
        soloAllOtherPerMile: num('solo_all_other_per_mile', COST_PROFILE_DEFAULTS.soloAllOtherPerMile),
    };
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
        permits_annual: profile.permitsAnnual,
        eld_software_monthly: profile.eldSoftwareMonthly,
        fuel_monthly: profile.fuelMonthly,
        food_monthly: profile.foodMonthly,
        freight_costs_monthly: profile.freightCostsMonthly,
        maintenance_tires_monthly: profile.maintenanceTiresMonthly,
        misc_variable_monthly: profile.miscVariableMonthly,
        fuel_price_per_gallon: profile.fuelPricePerGallon,
        fuel_mpg: profile.fuelMpg,
        maintenance_per_mile: profile.maintenancePerMile,
        tires_per_mile: profile.tiresPerMile,
        driver_pay_per_mile: profile.driverPayPerMile,
        target_margin_percent: profile.targetMarginPercent,
        solo_all_other_per_mile: profile.soloAllOtherPerMile,
    };
}
