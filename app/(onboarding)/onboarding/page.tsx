import EmailConfirmedToast from '@/components/onboarding/email-confirmed-toast';
import WorkspaceOnboardingForm from '@/components/onboarding/workspace-onboarding-form';
import TevuBrandShell, { TevuBrandCard } from '@/components/onboarding/tevu-brand-shell';
import { confirmEmailRedirect, isEmailVerified } from '@/lib/auth/verified-email';
import { requireAccess } from '@/lib/auth/session';
import { createClient } from '@/lib/supabase/server';
import { Metadata } from 'next';
import { redirect } from 'next/navigation';
import React, { Suspense } from 'react';

export const metadata: Metadata = {
    title: 'Create your workspace',
};

const OnboardingPage = async () => {
    const supabase = createClient();
    const { data: authData } = await supabase.auth.getUser();
    if (authData.user && !isEmailVerified(authData.user)) {
        redirect(confirmEmailRedirect(authData.user.email));
    }

    await requireAccess('/onboarding');

    return (
        <TevuBrandShell showLanguage={false}>
            <Suspense fallback={null}>
                <EmailConfirmedToast />
            </Suspense>
            <TevuBrandCard className="max-w-[960px] overflow-visible max-sm:px-4 md:max-w-[960px]">
                <WorkspaceOnboardingForm />
            </TevuBrandCard>
        </TevuBrandShell>
    );
};

export default OnboardingPage;