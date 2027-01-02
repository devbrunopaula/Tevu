import type { SubscriptionPlanTier } from '@/lib/billing/subscription';
import {
    equipmentChipFromStored,
    equipmentTypeForSave,
    validateCompanyStep,
    validateTruckStep,
    type TrailerMode,
} from '@/lib/onboarding/truck-share';

export type OnboardingDraftStep = 'workspace' | 'setup' | 'launch';

export type OnboardingWorkspaceDraft = {
    name: string;
    slug: string;
    planTier: SubscriptionPlanTier;
};

export type OnboardingCompanyDraft = {
    companyAddress: string;
    city: string;
    baseState: string;
    zipCode: string;
    mcNumber?: string;
    usdotNumber?: string;
};

export type OnboardingTruckDraft = {
    truckUnitNumber: string;
    revenueSharePercent: number;
    trailerMode: TrailerMode;
    trailerNumber?: string;
    equipmentChip: string;
    customEquipment?: string;
    equipmentType: string;
};

export type OnboardingDraftAnswers = {
    workspace?: OnboardingWorkspaceDraft;
    company?: OnboardingCompanyDraft;
    truck?: OnboardingTruckDraft;
    setupWizardStep?: 1 | 2 | 3;
};

export type OnboardingDraftRow = {
    user_id: string;
    answers: OnboardingDraftAnswers;
    current_step: OnboardingDraftStep;
    created_at: string;
    updated_at: string;
    expires_at: string;
};

export function mergeOnboardingDraftAnswers(
    current: OnboardingDraftAnswers,
    patch: Partial<OnboardingDraftAnswers>,
): OnboardingDraftAnswers {
    return {
        ...current,
        ...patch,
        workspace: patch.workspace ? { ...current.workspace, ...patch.workspace } as OnboardingWorkspaceDraft : current.workspace,
        company: patch.company ? { ...current.company, ...patch.company } as OnboardingCompanyDraft : current.company,
        truck: patch.truck ? { ...current.truck, ...patch.truck } as OnboardingTruckDraft : current.truck,
    };
}

export function workspaceDraftComplete(answers: OnboardingDraftAnswers): boolean {
    const w = answers.workspace;
    return Boolean(w?.name?.trim() && w?.slug?.trim() && w?.planTier);
}

export function setupWizardStepFromDraft(answers: OnboardingDraftAnswers): 1 | 2 | 3 {
    const n = answers.setupWizardStep;
    return n === 2 || n === 3 ? n : 1;
}

export function companyDraftFromAnswers(answers: OnboardingDraftAnswers) {
    return {
        companyAddress: answers.company?.companyAddress ?? '',
        city: answers.company?.city ?? '',
        baseState: answers.company?.baseState ?? '',
        zipCode: answers.company?.zipCode ?? '',
    };
}

export function truckDraftFromAnswers(answers: OnboardingDraftAnswers) {
    const equipment = equipmentChipFromStored(answers.truck?.equipmentType ?? null);
    return {
        truckUnitNumber: answers.truck?.truckUnitNumber ?? '',
        revenueSharePercent: answers.truck?.revenueSharePercent != null ? String(answers.truck.revenueSharePercent) : '',
        equipmentChip: answers.truck?.equipmentChip ?? equipment.chip,
        customEquipment: answers.truck?.customEquipment ?? equipment.customOther,
        trailerMode: (answers.truck?.trailerMode ?? 'company_pool') as TrailerMode,
        trailerNumber: answers.truck?.trailerNumber ?? '',
    };
}

export function setupStepsComplete(answers: OnboardingDraftAnswers): boolean {
    const companyErrors = validateCompanyStep(companyDraftFromAnswers(answers));
    if (Object.keys(companyErrors).length > 0) {
        return false;
    }
    const truckErrors = validateTruckStep(truckDraftFromAnswers(answers));
    return Object.keys(truckErrors).length === 0;
}

export function firstIncompleteOnboardingPath(answers: OnboardingDraftAnswers, currentStep?: OnboardingDraftStep): string {
    if (!workspaceDraftComplete(answers)) {
        return '/onboarding';
    }
    if (!setupStepsComplete(answers)) {
        const step = setupWizardStepFromDraft(answers);
        return `/onboarding/setup?step=${step}`;
    }
    if (currentStep === 'launch') {
        return '/onboarding/launch';
    }
    return '/onboarding/launch';
}

export function buildTruckDraftForSave(input: {
    truckUnitNumber: string;
    revenueSharePercent: number | string;
    trailerMode: TrailerMode;
    trailerNumber?: string;
    equipmentChip: string;
    customEquipment?: string;
}): OnboardingTruckDraft {
    return {
        truckUnitNumber: input.truckUnitNumber,
        revenueSharePercent: Number(input.revenueSharePercent),
        trailerMode: input.trailerMode,
        trailerNumber: input.trailerMode === 'own' ? input.trailerNumber : '',
        equipmentChip: input.equipmentChip,
        customEquipment: input.equipmentChip === 'Other' ? input.customEquipment : '',
        equipmentType: equipmentTypeForSave(input.equipmentChip, input.customEquipment ?? '') ?? '',
    };
}