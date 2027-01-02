import { OnboardingDraftSetupHost } from '@/components/onboarding/onboarding-draft-setup-host';
import { draftAnswersToTruckShareSetup, loadOnboardingDraftForUser } from '@/lib/onboarding/draft-server';
import { firstIncompleteOnboardingPath, setupStepsComplete, workspaceDraftComplete } from '@/lib/onboarding/draft';
import { requireAccess } from '@/lib/auth/session';
import { createClient } from '@/lib/supabase/server';
import { redirect } from 'next/navigation';

export const metadata = {
    title: 'Quick Setup',
};

const OnboardingSetupPage = async () => {
    await requireAccess('/onboarding/setup');
    const supabase = createClient();
    const access = await requireAccess('/onboarding/setup');
    if (access.tenant) {
        redirect('/');
    }

    const {
        data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
        redirect('/auth/signup');
    }

    const draft = await loadOnboardingDraftForUser(supabase, user.id);
    if (!draft || !workspaceDraftComplete(draft.answers)) {
        redirect('/onboarding');
    }

    if (setupStepsComplete(draft.answers) && draft.currentStep === 'launch') {
        redirect('/onboarding/launch');
    }

    const initialSetup = draftAnswersToTruckShareSetup(draft.answers);

    return <OnboardingDraftSetupHost initialSetup={initialSetup} />;
};

export default OnboardingSetupPage;