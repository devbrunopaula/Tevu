import AuthCover, { AuthFooterLink } from '@/components/auth/auth-cover';
import ForgotPasswordForm from '@/components/auth/forgot-password-form';
import { getTranslation } from '@/i18n';
import { Metadata } from 'next';
import React from 'react';

export function generateMetadata(): Metadata {
    const { t } = getTranslation();
    return { title: t('forgot_password_title') };
}

const ForgotPasswordPage = () => {
    return (
        <AuthCover
            titleKey="forgot_password_title"
            subtitleKey="forgot_password_subtitle"
            illustration="/assets/images/auth/reset-password.svg"
            illustrationAlt=""
            watermark="panel"
            footer={<AuthFooterLink linkKey="back_to_sign_in" href="/auth/login" />}
        >
            <ForgotPasswordForm />
        </AuthCover>
    );
};

export default ForgotPasswordPage;
