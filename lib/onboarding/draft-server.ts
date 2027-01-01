import { DEFAULT_WEEK_DEFINITION } from '@/lib/account/week-definition';
import { equipmentChipFromStored, type TruckShareSetup } from '@/lib/onboarding/truck-share';
import type { OnboardingDraftAnswers, OnboardingDraftStep } from '@/lib/onboarding/draft';
import type { SupabaseClient } from '@supabase/supabase-js';

export function draftAnswersToTruckShareSetup(answers: OnboardingDraftAnswers): TruckShareSetup {
    const equipment = equipmentChipFromStored(answers.truck?.equipmentType ?? null);
    return {
        companyAddress: answers.company?.companyAddress ?? null,
        city: answers.company?.city ?? null,
        baseState: answers.company?.baseState ?? null,
        zipCode: answers.company?.zipCode ?? null,
        companyPhone: null,
        companyEmail: null,
        logoPath: null,
        mcNumber: answers.company?.mcNumber ?? null,
        usdotNumber: answers.company?.usdotNumber ?? null,
        truckUnitNumber: answers.truck?.truckUnitNumber ?? null,
        trailerMode: answers.truck?.trailerMode ?? 'company_pool',
        trailerNumber: answers.truck?.trailerNumber ?? null,
        equipmentType: answers.truck?.equipmentType ?? (equipment.chip === 'Other' ? equipment.customOther : equipment.chip),
        revenueSharePercent: answers.truck?.revenueSharePercent ?? null,
        weekStartDay: DEFAULT_WEEK_DEFINITION.weekStartDay,
        setupCompletedAt: null,
        dismissedNudgeAt: null,
    };
}

export async function loadOnboardingDraftForUser(
    supabase: SupabaseClient,
    userId: string,
): Promise<{ answers: OnboardingDraftAnswers; currentStep: OnboardingDraftStep } | null> {
    const { data, error } = await supabase
        .from('onboarding_drafts')
        .select('answers, current_step')
        .eq('user_id', userId)
        .maybeSingle();
    if (error || !data) {
        return null;
    }
    return {
        answers: (data.answers ?? {}) as OnboardingDraftAnswers,
        currentStep: data.current_step as OnboardingDraftStep,
    };
}