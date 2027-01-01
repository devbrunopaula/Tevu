import { delayMs } from '@/lib/auth/signup-progress';
import type { TruckShareSetup } from '@/lib/onboarding/truck-share';
import { validateCompanyStep, validateTruckStep, equipmentChipFromStored } from '@/lib/onboarding/truck-share';

export const SETUP_WIZARD_STEP_QUERY = 'step';
export const SETUP_WIZARD_STEP_COUNT = 3;
export const SETUP_SAVE_MIN_DISPLAY_MS = 350;

export type SetupWizardStep = 1 | 2 | 3;

export function isSetupWizardStep(value: number): value is SetupWizardStep {
    return value === 1 || value === 2 || value === 3;
}

export function clampSetupWizardStep(value: unknown, maxReachable: SetupWizardStep): SetupWizardStep {
    const n = typeof value === 'number' ? value : typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : 1;
    if (!Number.isFinite(n) || n < 1) {
        return 1;
    }
    const capped = Math.min(n, maxReachable, SETUP_WIZARD_STEP_COUNT);
    return isSetupWizardStep(capped) ? capped : 1;
}

export function parseSetupWizardStepFromSearch(search: string, maxReachable: SetupWizardStep): SetupWizardStep {
    const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
    return clampSetupWizardStep(params.get(SETUP_WIZARD_STEP_QUERY), maxReachable);
}

export function setupWizardStepHeadingId(step: SetupWizardStep): string {
    return `setup-wizard-step-${step}-heading`;
}

/** Furthest step the user may open from saved tenant setup (refresh-safe). */
export function inferMaxReachableSetupStep(setup: TruckShareSetup): SetupWizardStep {
    if (setup.setupCompletedAt) {
        return 3;
    }
    const equipment = equipmentChipFromStored(setup.equipmentType);
    const companyErrors = validateCompanyStep({
        companyAddress: setup.companyAddress ?? '',
        city: setup.city ?? '',
        baseState: setup.baseState ?? '',
        zipCode: setup.zipCode ?? '',
    });
    const truckErrors = validateTruckStep({
        truckUnitNumber: setup.truckUnitNumber ?? '',
        revenueSharePercent: setup.revenueSharePercent != null ? String(setup.revenueSharePercent) : '',
        equipmentChip: equipment.chip,
        customEquipment: equipment.customOther,
        trailerMode: setup.trailerMode ?? 'company_pool',
        trailerNumber: setup.trailerNumber ?? '',
    });
    if (Object.keys(truckErrors).length === 0 && setup.truckUnitNumber) {
        return 3;
    }
    if (Object.keys(companyErrors).length === 0 && setup.companyAddress) {
        return 2;
    }
    return 1;
}

export async function withSetupSaveMinimumDisplay(startedAtMs: number): Promise<void> {
    const elapsed = Date.now() - startedAtMs;
    const remaining = SETUP_SAVE_MIN_DISPLAY_MS - elapsed;
    await delayMs(remaining > 0 ? remaining : 0);
}

export type SetupWizardHistoryState = {
    setupWizardStep?: SetupWizardStep;
};