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
        <TevuBrandShell>
            <TevuBrandCard className="max-w-[440px]">
                <div className="mb-8">
                    <h1 className="text-3xl font-extrabold uppercase text-primary md:text-4xl">{t('sign_up')}</h1>
                    <p className="text-base font-bold text-white-dark">{t('sign_up_subtitle')}</p>
                </div>
                <SignupForm />
                <div className="mt-8 text-center dark:text-white">
                    <AuthFooterLink prefixKey="have_account" linkKey="sign_in" href="/auth/login" />
                </div>
            </TevuBrandCard>
        </TevuBrandShell>
    );
};

export default SignupPage;