import AuthCover, { AuthFooterLink } from '@/components/auth/auth-cover';
import SignupForm from '@/components/auth/signup-form';
import { getTranslation } from '@/i18n';
import { Metadata } from 'next';
import React from 'react';

export function generateMetadata(): Metadata {
    const { t } = getTranslation();
    return { title: t('sign_up') };
}

const SignupPage = () => {
    return (
        <AuthCover
            titleKey="sign_up"
            subtitleKey="sign_up_subtitle"
            illustration="/assets/images/auth/register.svg"
            illustrationAlt=""
            watermark="panel"
            variant="sign-up"
            copyrightKey="auth_independent_footer"
            footer={<AuthFooterLink prefixKey="have_account" linkKey="sign_in" href="/auth/login" />}
        >
            <SignupForm />
        </AuthCover>
    );
};

export default SignupPage;