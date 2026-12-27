import { calculateFuelMonthlyDollars, calculateMonthlyGallons } from '@/lib/cost-profile/calculations';
import { COST_PROFILE_DEFAULTS } from '@/lib/cost-profile/defaults';
import type { CostProfileAutoSources, CostProfileRecord, FuelLockField } from '@/lib/cost-profile/types';

export function resolvedFuelPrice(profile: CostProfileRecord, auto: CostProfileAutoSources): number {
    if (profile.fuelPriceLocked && auto.dieselPricePerGallon && auto.dieselPricePerGallon > 0) {
        return auto.dieselPricePerGallon;
    }
    return profile.fuelPricePerGallon > 0 ? profile.fuelPricePerGallon : COST_PROFILE_DEFAULTS.fuelPricePerGallon;
}

export function resolvedFuelMpg(profile: CostProfileRecord, auto: CostProfileAutoSources): number {
    if (profile.fuelMpgLocked && auto.mpg && auto.mpg > 0) {
        return auto.mpg;
    }
    return profile.fuelMpg > 0 ? profile.fuelMpg : COST_PROFILE_DEFAULTS.fuelMpg;
}

export function resolvedMonthlyGallons(profile: CostProfileRecord, auto: CostProfileAutoSources): number {
    if (profile.monthlyGallonsLocked) {
        const mpg = resolvedFuelMpg(profile, auto);
        const fromMiles = calculateMonthlyGallons(profile.monthlyMiles, mpg);
        if (fromMiles > 0) {
            return fromMiles;
        }
        if (auto.monthlyGallons && auto.monthlyGallons > 0) {
            return auto.monthlyGallons;
        }
    }
    return profile.monthlyGallons > 0 ? profile.monthlyGallons : calculateMonthlyGallons(profile.monthlyMiles, profile.fuelMpg);
}

export function applyFuelAutoSources(profile: CostProfileRecord, auto: CostProfileAutoSources): CostProfileRecord {
    const fuelPricePerGallon = resolvedFuelPrice(profile, auto);
    const fuelMpg = resolvedFuelMpg(profile, auto);
    const monthlyGallons = resolvedMonthlyGallons({ ...profile, fuelMpg }, auto);
    const fuelMonthly = calculateFuelMonthlyDollars(monthlyGallons, fuelPricePerGallon);
    return {
        ...profile,
        fuelPricePerGallon,
        fuelMpg,
        monthlyGallons,
        fuelMonthly,
    };
}

export function toggleFuelLock(profile: CostProfileRecord, field: FuelLockField, auto: CostProfileAutoSources): CostProfileRecord {
    const next: CostProfileRecord = {
        ...profile,
        fuelPriceLocked: field === 'price' ? !profile.fuelPriceLocked : profile.fuelPriceLocked,
        fuelMpgLocked: field === 'mpg' ? !profile.fuelMpgLocked : profile.fuelMpgLocked,
        monthlyGallonsLocked: field === 'gallons' ? !profile.monthlyGallonsLocked : profile.monthlyGallonsLocked,
    };
    const locking =
        (field === 'price' && next.fuelPriceLocked) || (field === 'mpg' && next.fuelMpgLocked) || (field === 'gallons' && next.monthlyGallonsLocked);
    if (!locking) {
        return next;
    }
    return applyFuelAutoSources(next, auto);
}

export function withLiveFuelMath(profile: CostProfileRecord, auto: CostProfileAutoSources): CostProfileRecord {
    return applyFuelAutoSources(profile, auto);
}
