import LaunchOnboardingPanel from '@/components/onboarding/launch-onboarding-panel';
import TevuBrandShell, { TevuBrandCard } from '@/components/onboarding/tevu-brand-shell';
import { firstIncompleteOnboardingPath, setupStepsComplete, workspaceDraftComplete } from '@/lib/onboarding/draft';
import { loadOnboardingDraftForUser } from '@/lib/onboarding/draft-server';
import { membershipLaunchCompleted } from '@/lib/onboarding/launch-status';
import { requireAccess } from '@/lib/auth/session';
import { createClient } from '@/lib/supabase/server';
import { Metadata } from 'next';
import { redirect } from 'next/navigation';
import React from 'react';

export const metadata: Metadata = {
    title: 'Launch',
};

const OnboardingLaunchPage = async () => {
    const access = await requireAccess('/onboarding/launch');
    const supabase = createClient();

    if (access.tenant) {
        const launchDone = await membershipLaunchCompleted(supabase, access.user.id, access.tenant.id);
        if (launchDone) {
            redirect('/');
        }
        return (
            <TevuBrandShell showLanguage={false}>
                <TevuBrandCard className="max-w-[640px]">
                    <LaunchOnboardingPanel workspaceSlug={access.tenant.slug} tenantId={access.tenant.id} />
                </TevuBrandCard>
            </TevuBrandShell>
        );
    }

    const draft = await loadOnboardingDraftForUser(supabase, access.user.id);
    if (!draft || !workspaceDraftComplete(draft.answers)) {
        redirect('/onboarding');
    }
    if (!setupStepsComplete(draft.answers)) {
        redirect(firstIncompleteOnboardingPath(draft.answers, draft.currentStep));
    }

    const slug = draft.answers.workspace?.slug ?? 'workspace';

    return (
        <TevuBrandShell showLanguage={false}>
            <TevuBrandCard className="max-w-[640px]">
                <LaunchOnboardingPanel workspaceSlug={slug} tenantId={null} />
            </TevuBrandCard>
        </TevuBrandShell>
    );
};

export default OnboardingLaunchPage;