import AuthCover, { AuthFooterLink } from '@/components/auth/auth-cover';
import SignupForm from '@/components/auth/signup-form';
import { getTranslation } from '@/i18n';
import { Metadata } from 'next';
import React from 'react';

export function generateMetadata(): Metadata {
    const { t } = getTranslation();
    return { title: t('sign_up') };
}

function isFixEmailParam(value: string | string[] | undefined) {
    const raw = typeof value === 'string' ? value : '';
    return raw === '1' || raw === 'true';
}

const SignupPage = ({ searchParams }: { searchParams?: { fixEmail?: string | string[] } }) => {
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
            <SignupForm initialFixEmail={isFixEmailParam(searchParams?.fixEmail)} />
        </AuthCover>
    );
};

export default SignupPage;