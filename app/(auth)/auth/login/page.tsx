import AuthCover, { AuthFooterLink } from '@/components/auth/auth-cover';
import LoginForm from '@/components/auth/login-form';
import { getTranslation } from '@/i18n';
import { Metadata } from 'next';
import React from 'react';

export function generateMetadata(): Metadata {
    const { t } = getTranslation();
    return { title: t('sign_in') };
}

function singleParam(value: string | string[] | undefined) {
    return typeof value === 'string' ? value : null;
}

const LoginPage = ({ searchParams }: { searchParams: { next?: string | string[]; error?: string | string[] } }) => {
    return (
        <AuthCover
            titleKey="sign_in"
            subtitleKey="sign_in_subtitle"
            illustration="/assets/images/auth/login.svg"
            illustrationAlt=""
            watermark="panel"
            footer={<AuthFooterLink prefixKey="no_account" linkKey="sign_up" href="/auth/signup" />}
        >
            <LoginForm nextPath={singleParam(searchParams.next)} callbackError={singleParam(searchParams.error)} />
        </AuthCover>
    );
};

export default LoginPage;
