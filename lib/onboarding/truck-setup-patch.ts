import { normalizeCompanyPhoneStorage, validateCompanyEmail, validateCompanyPhone } from '@/lib/account/company-settings';
import { normalizeWeekCutoffTimeInput, validateWeekCutoffTime, validateWeekStartDay } from '@/lib/account/week-definition';
import { isUsStateName } from '@/lib/geo/us-states';
import {
    equipmentTypeForSave,
    validateEquipmentTypeValue,
    validateRevenueShare,
    validateTrailerMode,
    validateTruckStep,
    validateZipCode,
    type TrailerMode,
} from '@/lib/onboarding/truck-share';

export type TruckSetupPatchBody = {
    companyName?: string;
    companyAddress?: string;
    city?: string;
    baseState?: string;
    zipCode?: string;
    companyPhone?: string;
    companyEmail?: string;
    mcNumber?: string;
    usdotNumber?: string;
    truckUnitNumber?: string;
    trailerMode?: string;
    trailerNumber?: string;
    equipmentType?: string;
    equipmentChip?: string;
    customEquipment?: string;
    revenueSharePercent?: number;
    complete?: boolean;
    dismissNudge?: boolean;
    weekStartDay?: string;
    weekCutoffTime?: string;
};

function blankToNull(value: string | undefined): string | null {
    const trimmed = value?.trim() ?? '';
    return trimmed ? trimmed : null;
}

export function buildTruckSetupPatch(body: TruckSetupPatchBody): { patch: Record<string, unknown>; error: string | null } {
    const patch: Record<string, unknown> = {};

    if (body.companyAddress !== undefined) {
        patch.company_address = blankToNull(body.companyAddress);
    }
    if (body.city !== undefined) {
        patch.city = blankToNull(body.city);
    }
    if (body.baseState !== undefined) {
        const state = body.baseState.trim();
        if (state && !isUsStateName(state)) {
            return { patch: {}, error: 'Choose a valid US state.' };
        }
        patch.base_state = state ? state : null;
    }
    if (body.zipCode !== undefined) {
        const zip = body.zipCode.trim();
        if (zip) {
            const zipError = validateZipCode(zip);
            if (zipError) {
                return { patch: {}, error: zipError };
            }
        }
        patch.zip_code = zip || null;
    }
    if (body.companyPhone !== undefined) {
        const phoneError = validateCompanyPhone(body.companyPhone);
        if (phoneError) {
            return { patch: {}, error: phoneError };
        }
        patch.company_phone = normalizeCompanyPhoneStorage(body.companyPhone);
    }
    if (body.companyEmail !== undefined) {
        const emailError = validateCompanyEmail(body.companyEmail);
        if (emailError) {
            return { patch: {}, error: emailError };
        }
        const trimmed = body.companyEmail.trim();
        patch.company_email = trimmed ? trimmed : null;
    }
    if (body.mcNumber !== undefined) {
        patch.mc_number = blankToNull(body.mcNumber);
    }
    if (body.usdotNumber !== undefined) {
        patch.usdot_number = blankToNull(body.usdotNumber);
    }
    if (body.truckUnitNumber !== undefined) {
        patch.truck_unit_number = blankToNull(body.truckUnitNumber);
    }
    if (body.trailerMode !== undefined) {
        if (!validateTrailerMode(body.trailerMode)) {
            return { patch: {}, error: 'Choose a trailer option.' };
        }
        patch.trailer_mode = body.trailerMode;
        if (body.trailerMode === 'company_pool') {
            patch.trailer_number = null;
        }
    }
    if (body.trailerNumber !== undefined) {
        patch.trailer_number = blankToNull(body.trailerNumber);
    }

    let equipmentResolved: string | null | undefined;
    if (body.equipmentChip !== undefined) {
        equipmentResolved = equipmentTypeForSave(body.equipmentChip, body.customEquipment ?? '');
    } else if (body.equipmentType !== undefined) {
        equipmentResolved = blankToNull(body.equipmentType);
    }
    if (equipmentResolved !== undefined) {
        const equipmentError = validateEquipmentTypeValue(equipmentResolved);
        if (equipmentError) {
            return { patch: {}, error: equipmentError };
        }
        patch.equipment_type = equipmentResolved;
    }

    if (typeof body.revenueSharePercent === 'number') {
        const shareError = validateRevenueShare(body.revenueSharePercent);
        if (shareError) {
            return { patch: {}, error: shareError };
        }
        patch.revenue_share_percent = body.revenueSharePercent;
    }

    if (body.weekStartDay !== undefined) {
        const dayError = validateWeekStartDay(body.weekStartDay);
        if (dayError) {
            return { patch: {}, error: dayError };
        }
        patch.week_start_day = body.weekStartDay;
    }
    if (body.weekCutoffTime !== undefined) {
        const normalized = normalizeWeekCutoffTimeInput(body.weekCutoffTime);
        const timeError = validateWeekCutoffTime(normalized);
        if (timeError) {
            return { patch: {}, error: timeError };
        }
        patch.week_cutoff_time = normalized;
    }

    if (body.dismissNudge) {
        patch.dismissed_nudge_at = new Date().toISOString();
    }
    if (body.complete) {
        patch.setup_completed_at = new Date().toISOString();
    }

    const mode = (patch.trailer_mode as TrailerMode | undefined) ?? (validateTrailerMode(body.trailerMode) ? body.trailerMode : undefined);
    if (mode === 'own' && body.trailerNumber !== undefined && !blankToNull(body.trailerNumber)) {
        return { patch: {}, error: 'Enter your trailer number.' };
    }
    if (mode === 'company_pool' && body.trailerMode === 'company_pool') {
        patch.trailer_number = null;
    }

    return { patch, error: null };
}

export function validateTruckSetupCompleteBody(body: TruckSetupPatchBody): string | null {
    if (!body.complete) {
        return null;
    }
    const validationErrors = validateTruckStep({
        truckUnitNumber: body.truckUnitNumber ?? '',
        revenueSharePercent: body.revenueSharePercent != null ? String(body.revenueSharePercent) : '',
        equipmentChip: body.equipmentChip ?? 'Dry Van',
        customEquipment: body.customEquipment ?? '',
        trailerMode: validateTrailerMode(body.trailerMode) ? body.trailerMode : 'company_pool',
        trailerNumber: body.trailerNumber ?? '',
    });
    if (Object.keys(validationErrors).length > 0) {
        return 'Finish truck and share details before completing setup.';
    }
    return null;
}