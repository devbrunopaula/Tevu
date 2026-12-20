import { z } from 'zod';
import { calculateFixedCostPerMile, calculateNonFuelVariablePerMile } from '@/lib/cost-profile/calculations';
import { COST_PROFILE_DEFAULTS } from '@/lib/cost-profile/defaults';
import type { CostProfileMode, CostProfileRecord } from '@/lib/cost-profile/types';

const nonNegative = z.number().finite().min(0);
const positive = z.number().finite().positive();

const baseFieldSchema = z.object({
    fuelPricePerGallon: positive.max(20),
    fuelMpg: positive.max(50),
    targetMarginPercent: z.number().finite().min(0).max(60),
});

const fleetFieldSchema = baseFieldSchema.extend({
    mode: z.literal('fleet'),
    estimatedAnnualMiles: positive.max(5_000_000),
    insuranceMonthly: nonNegative.max(1_000_000),
    permitsAnnual: nonNegative.max(1_000_000),
    truckTrailerPaymentMonthly: nonNegative.max(1_000_000),
    eldSoftwareMonthly: nonNegative.max(1_000_000),
    maintenancePerMile: nonNegative.max(100),
    tiresPerMile: nonNegative.max(100),
    driverPayPerMile: nonNegative.max(100),
    soloAllOtherPerMile: nonNegative.max(100).optional(),
});

const soloFieldSchema = baseFieldSchema.extend({
    mode: z.literal('solo'),
    soloAllOtherPerMile: nonNegative.max(100),
});

export const costProfilePatchSchema = z.discriminatedUnion('mode', [fleetFieldSchema, soloFieldSchema]);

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
  const next: CostProfileRecord = { ...current, mode: patch.mode, fuelPricePerGallon: patch.fuelPricePerGallon, fuelMpg: patch.fuelMpg, targetMarginPercent: patch.targetMarginPercent };
    if (patch.mode === 'solo') {
        next.soloAllOtherPerMile = patch.soloAllOtherPerMile;
        return next;
    }
    next.estimatedAnnualMiles = patch.estimatedAnnualMiles;
    next.insuranceMonthly = patch.insuranceMonthly;
    next.permitsAnnual = patch.permitsAnnual;
    next.truckTrailerPaymentMonthly = patch.truckTrailerPaymentMonthly;
    next.eldSoftwareMonthly = patch.eldSoftwareMonthly;
    next.maintenancePerMile = patch.maintenancePerMile;
    next.tiresPerMile = patch.tiresPerMile;
    next.driverPayPerMile = patch.driverPayPerMile;
    if (patch.soloAllOtherPerMile !== undefined) {
        next.soloAllOtherPerMile = patch.soloAllOtherPerMile;
    }
    return next;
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
        return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
    };
    const modeRaw = row.mode;
    const mode: CostProfileMode = modeRaw === 'fleet' ? 'fleet' : 'solo';
    return {
        mode,
        estimatedAnnualMiles: num('estimated_annual_miles', COST_PROFILE_DEFAULTS.estimatedAnnualMiles),
        insuranceMonthly: num('insurance_monthly', COST_PROFILE_DEFAULTS.insuranceMonthly),
        permitsAnnual: num('permits_annual', COST_PROFILE_DEFAULTS.permitsAnnual),
        truckTrailerPaymentMonthly: num('truck_trailer_payment_monthly', COST_PROFILE_DEFAULTS.truckTrailerPaymentMonthly),
        eldSoftwareMonthly: num('eld_software_monthly', COST_PROFILE_DEFAULTS.eldSoftwareMonthly),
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
        mode: profile.mode,
        estimated_annual_miles: profile.estimatedAnnualMiles,
        insurance_monthly: profile.insuranceMonthly,
        permits_annual: profile.permitsAnnual,
        truck_trailer_payment_monthly: profile.truckTrailerPaymentMonthly,
        eld_software_monthly: profile.eldSoftwareMonthly,
        fuel_price_per_gallon: profile.fuelPricePerGallon,
        fuel_mpg: profile.fuelMpg,
        maintenance_per_mile: profile.maintenancePerMile,
        tires_per_mile: profile.tiresPerMile,
        driver_pay_per_mile: profile.driverPayPerMile,
        target_margin_percent: profile.targetMarginPercent,
        solo_all_other_per_mile: profile.soloAllOtherPerMile,
    };
}