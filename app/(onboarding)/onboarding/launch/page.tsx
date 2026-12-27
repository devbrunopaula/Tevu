import LaunchOnboardingPanel from '@/components/onboarding/launch-onboarding-panel';
import TevuBrandShell, { TevuBrandCard } from '@/components/onboarding/tevu-brand-shell';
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
    const launchDone = await membershipLaunchCompleted(supabase, access.user.id, access.tenant?.id ?? null);
    if (launchDone) {
        redirect('/');
    }
    if (!access.tenant) {
        redirect('/onboarding');
    }

    return (
        <TevuBrandShell showLanguage={false}>
            <TevuBrandCard className="max-w-[640px]">
                <LaunchOnboardingPanel workspaceSlug={access.tenant.slug} tenantId={access.tenant.id} />
            </TevuBrandCard>
        </TevuBrandShell>
    );
};

export default OnboardingLaunchPage;