import { weekDefinitionFromRow, type WeekDefinition } from '@/lib/account/week-definition';
import { isUsStateName } from '@/lib/geo/us-states';

export const PRESET_EQUIPMENT_TYPES = ['Dry Van', 'Flatbed', 'Step Deck', 'Reefer', 'RGN'] as const;

export const EQUIPMENT_CHIP_TYPES = [...PRESET_EQUIPMENT_TYPES, 'Other'] as const;

/** @deprecated Use PRESET_EQUIPMENT_TYPES / EQUIPMENT_CHIP_TYPES */
export const EQUIPMENT_TYPES = EQUIPMENT_CHIP_TYPES;

export type PresetEquipmentType = (typeof PRESET_EQUIPMENT_TYPES)[number];
export type EquipmentChipType = (typeof EQUIPMENT_CHIP_TYPES)[number];

export type TrailerMode = 'company_pool' | 'own';

export type TruckShareSetup = {
    companyAddress: string | null;
    city: string | null;
    baseState: string | null;
    zipCode: string | null;
    companyPhone: string | null;
    companyEmail: string | null;
    logoPath: string | null;
    mcNumber: string | null;
    usdotNumber: string | null;
    truckUnitNumber: string | null;
    trailerMode: TrailerMode | null;
    trailerNumber: string | null;
    equipmentType: string | null;
    revenueSharePercent: number | null;
    setupCompletedAt: string | null;
    dismissedNudgeAt: string | null;
    weekStartDay: WeekDefinition['weekStartDay'];
    weekCutoffTime: string;
};

export const BANNED_ONBOARDING_UI_STRINGS = ['Landstar', 'BCO', 'tenant', 'multi-tenant', 'RLS', 'Postgres'] as const;

export function truckShareSetupComplete(setup: TruckShareSetup | null | undefined): boolean {
    if (!setup?.setupCompletedAt) {
        return false;
    }
    return Boolean(setup.equipmentType?.trim() && setup.revenueSharePercent != null && setup.revenueSharePercent >= 0 && setup.revenueSharePercent <= 100);
}

/** First-visit Quick Setup modal: incomplete and never dismissed or finished. */
export function shouldShowFirstVisitSetupModal(setup: TruckShareSetup | null | undefined): boolean {
    if (setup?.setupCompletedAt) {
        return false;
    }
    if (setup?.dismissedNudgeAt) {
        return false;
    }
    return true;
}

/** @deprecated Inline nudge removed; use shouldShowFirstVisitSetupModal */
export function shouldShowTruckShareNudge(input: {
    status: string | null;
    setup: TruckShareSetup | null;
}): boolean {
    if (input.status !== 'trialing') {
        return false;
    }
    return shouldShowFirstVisitSetupModal(input.setup);
}

export function paidConversionBlockedWithoutTruckShare(input: {
    convertingToPaid: boolean;
    setup: TruckShareSetup | null;
}): boolean {
    return input.convertingToPaid && !truckShareSetupComplete(input.setup);
}

export function isPresetEquipmentType(value: string): value is PresetEquipmentType {
    return (PRESET_EQUIPMENT_TYPES as readonly string[]).includes(value);
}

export function equipmentChipFromStored(equipmentType: string | null | undefined): { chip: EquipmentChipType; customOther: string } {
    const trimmed = equipmentType?.trim() ?? '';
    if (!trimmed) {
        return { chip: 'Dry Van', customOther: '' };
    }
    if (isPresetEquipmentType(trimmed)) {
        return { chip: trimmed, customOther: '' };
    }
    return { chip: 'Other', customOther: trimmed };
}

export function equipmentTypeForSave(chip: string, customOther: string): string | null {
    if (chip === 'Other') {
        const value = customOther.trim();
        return value || null;
    }
    if (isPresetEquipmentType(chip)) {
        return chip;
    }
    return null;
}

export function validateEquipmentTypeValue(value: string | null | undefined): string | null {
    const trimmed = value?.trim() ?? '';
    if (!trimmed) {
        return 'Choose an equipment type.';
    }
    if (trimmed.length > 80) {
        return 'Equipment type is too long.';
    }
    if (isPresetEquipmentType(trimmed)) {
        return null;
    }
    if (trimmed === 'Other') {
        return 'Enter a custom equipment type.';
    }
    return null;
}

export function validateTrailerMode(value: string | null | undefined): value is TrailerMode {
    return value === 'company_pool' || value === 'own';
}

export function validateZipCode(value: string): string | null {
    const trimmed = value.trim();
    if (!trimmed) {
        return 'Enter a ZIP code.';
    }
    if (!/^\d{5}(-\d{4})?$/.test(trimmed)) {
        return 'Enter a valid ZIP code.';
    }
    return null;
}

export function validateRevenueShare(value: number): string | null {
    if (!Number.isFinite(value)) {
        return 'Enter a revenue share between 0 and 100.';
    }
    if (value < 0 || value > 100) {
        return 'Enter a revenue share between 0 and 100.';
    }
    return null;
}

export function validateCompanyStep(input: {
    companyAddress: string;
    city: string;
    baseState: string;
    zipCode: string;
}): Record<string, string> {
    const errors: Record<string, string> = {};
    if (!input.companyAddress.trim()) {
        errors.companyAddress = 'Enter your company address.';
    }
    if (!input.city.trim()) {
        errors.city = 'Enter your city.';
    }
    if (!input.baseState.trim()) {
        errors.baseState = 'Choose your state.';
    } else if (!isUsStateName(input.baseState.trim())) {
        errors.baseState = 'Choose a valid US state.';
    }
    const zipError = validateZipCode(input.zipCode);
    if (zipError) {
        errors.zipCode = zipError;
    }
    return errors;
}

export function validateTruckStep(input: {
    truckUnitNumber: string;
    revenueSharePercent: string;
    equipmentChip: string;
    customEquipment: string;
    trailerMode: TrailerMode;
    trailerNumber: string;
}): Record<string, string> {
    const errors: Record<string, string> = {};
    if (!input.truckUnitNumber.trim()) {
        errors.truckUnitNumber = 'Enter your truck or unit number.';
    }
    const share = Number(input.revenueSharePercent);
    const shareError = validateRevenueShare(share);
    if (shareError) {
        errors.revenueSharePercent = shareError;
    }
    const equipment = equipmentTypeForSave(input.equipmentChip, input.customEquipment);
    const equipmentError = validateEquipmentTypeValue(equipment);
    if (equipmentError) {
        errors.equipmentType = equipmentError;
    }
    if (input.trailerMode === 'own' && !input.trailerNumber.trim()) {
        errors.trailerNumber = 'Enter your trailer number.';
    }
    return errors;
}

export function mapTruckSetupRow(row: Record<string, unknown> | null): TruckShareSetup {
    const trailerModeRaw = typeof row?.trailer_mode === 'string' ? row.trailer_mode : null;
    const trailerMode = validateTrailerMode(trailerModeRaw) ? trailerModeRaw : 'company_pool';
    return {
        companyAddress: textOrNull(row?.company_address),
        city: textOrNull(row?.city),
        baseState: textOrNull(row?.base_state),
        zipCode: textOrNull(row?.zip_code),
        companyPhone: textOrNull(row?.company_phone),
        companyEmail: textOrNull(row?.company_email),
        logoPath: textOrNull(row?.logo_path),
        mcNumber: textOrNull(row?.mc_number),
        usdotNumber: textOrNull(row?.usdot_number),
        truckUnitNumber: textOrNull(row?.truck_unit_number),
        trailerMode,
        trailerNumber: textOrNull(row?.trailer_number),
        equipmentType: textOrNull(row?.equipment_type),
        revenueSharePercent: typeof row?.revenue_share_percent === 'number' ? row.revenue_share_percent : row?.revenue_share_percent != null ? Number(row.revenue_share_percent) : null,
        setupCompletedAt: textOrNull(row?.setup_completed_at),
        dismissedNudgeAt: textOrNull(row?.dismissed_nudge_at),
        ...weekDefinitionFromRow(row),
    };
}

function textOrNull(value: unknown): string | null {
    if (typeof value !== 'string') {
        return null;
    }
    const trimmed = value.trim();
    return trimmed ? trimmed : null;
}