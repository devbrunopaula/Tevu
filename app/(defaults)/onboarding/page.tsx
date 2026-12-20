import RoleBadge from '@/components/auth/role-badge';
import PlaceholderPage from '@/components/placeholder-page';
import { confirmEmailRedirect, isEmailVerified } from '@/lib/auth/verified-email';
import { requireAccess } from '@/lib/auth/session';
import { createClient } from '@/lib/supabase/server';
import { redirect } from 'next/navigation';
import { Metadata } from 'next';
import React from 'react';

export const metadata: Metadata = {
    title: 'Getting started',
};

const OnboardingPage = async () => {
    const supabase = createClient();
    const { data: authData } = await supabase.auth.getUser();
    if (authData.user && !isEmailVerified(authData.user)) {
        redirect(confirmEmailRedirect(authData.user.email));
    }

    const access = await requireAccess('/onboarding');

    return (
        <PlaceholderPage
            eyebrow="Account"
            title="No BCO workspace yet"
            description="This account is signed in, and it does not have an active tenant membership. A tenant owner adds drivers and dispatchers to a workspace."
        >
            <div className="panel max-w-3xl">
                <p className="text-sm font-semibold text-black dark:text-white-light">{access.account.name}</p>
                <p className="mt-1 text-sm text-white-dark">{access.account.email}</p>
                <div className="mt-3">
                    <RoleBadge label={access.account.roleLabel} />
                </div>
                <p className="mt-4 text-white-dark">There is no tenant to show yet. Use Sign out in the header if this is the wrong account.</p>
            </div>
        </PlaceholderPage>
    );
};

export default OnboardingPage;
