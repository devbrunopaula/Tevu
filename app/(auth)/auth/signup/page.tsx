import SignupForm from '@/components/auth/signup-form';
import TevuBrandShell, { TevuBrandCard } from '@/components/onboarding/tevu-brand-shell';
import { AuthFooterLink } from '@/components/auth/auth-cover';
import { getTranslation } from '@/i18n';
import { Metadata } from 'next';
import React from 'react';

export function generateMetadata(): Metadata {
    const { t } = getTranslation();
    return { title: t('sign_up') };
}

const SignupPage = () => {
    const { t } = getTranslation();
    return (
        <TevuBrandShell fitViewport>
            <TevuBrandCard className="max-w-[440px] !p-4 sm:!p-5 md:!p-5">
                <div className="mb-4 md:mb-5">
                    <h1 className="text-3xl font-extrabold uppercase text-primary md:text-4xl">{t('sign_up')}</h1>
                    <p className="text-base font-bold text-white-dark">{t('sign_up_subtitle')}</p>
                </div>
                <SignupForm />
                <div className="mt-4 text-center dark:text-white md:mt-5">
                    <AuthFooterLink prefixKey="have_account" linkKey="sign_in" href="/auth/login" />
                </div>
            </TevuBrandCard>
        </TevuBrandShell>
    );
};

export default SignupPage;